DROP INDEX IF EXISTS public.estoque_vinculos_ativo_unico;
-- estoque_vinculos_unico already enforces uniqueness inside each physical item.
COMMENT ON INDEX public.estoque_vinculos_unico IS 'A variação pode compor vários estoques; não pode repetir dentro do mesmo estoque.';

ALTER TABLE public.estoque_movimentos ADD COLUMN IF NOT EXISTS loja_id bigint;
-- Preserve ambiguous legacy history instead of guessing its store.
WITH lojas_unicas AS (
  SELECT order_sn, marketplace, min(loja_id) AS loja_id
  FROM public.pedidos GROUP BY order_sn, marketplace HAVING count(DISTINCT loja_id) = 1
)
UPDATE public.estoque_movimentos m SET loja_id = p.loja_id
FROM lojas_unicas p WHERE m.loja_id IS NULL AND m.order_sn = p.order_sn AND m.marketplace = p.marketplace;
CREATE INDEX IF NOT EXISTS estoque_movimentos_pedido_loja ON public.estoque_movimentos (loja_id, marketplace, order_sn) WHERE origem = 'venda';
DROP INDEX IF EXISTS public.estoque_movimentos_venda_unica;
DROP INDEX IF EXISTS public.estoque_movimentos_cancelamento_unica;
CREATE UNIQUE INDEX estoque_movimentos_venda_unica ON public.estoque_movimentos (estoque_item_id, marketplace, COALESCE(loja_id, 0), order_sn, item_id, model_id) WHERE origem = 'venda';
CREATE UNIQUE INDEX estoque_movimentos_cancelamento_unica ON public.estoque_movimentos (estoque_item_id, marketplace, COALESCE(loja_id, 0), order_sn, item_id, model_id) WHERE origem = 'cancelamento';

CREATE OR REPLACE FUNCTION public.estoque_baixar_venda()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; v_qtd numeric; v_saldo numeric; v_data timestamptz; v_movimento uuid;
BEGIN
  IF NEW.loja_id = 999 OR COALESCE(NEW.status_pedido, '') IN ('CANCELLED', 'UNPAID', 'TO_RETURN') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.loja_id::text || ':' || COALESCE(NEW.marketplace, 'shopee') || ':' || NEW.order_sn, 0));
  v_data := COALESCE(NEW.data_criacao_pedido, now());
  FOR v IN
    SELECT ev.estoque_item_id, ev.fator, GREATEST(ei.created_at, ev.created_at) AS corte
    FROM public.estoque_vinculos ev JOIN public.estoque_itens ei ON ei.id = ev.estoque_item_id
    WHERE ev.ativo AND ev.marketplace = COALESCE(NEW.marketplace, 'shopee')
      AND ev.item_id = NEW.item_id AND ev.model_id = COALESCE(NEW.model_id, 0)
    ORDER BY ev.estoque_item_id
  LOOP
    IF v_data < v.corte THEN CONTINUE; END IF;
    v_qtd := COALESCE(NEW.quantidade, 0) * COALESCE(v.fator, 1);
    IF v_qtd = 0 THEN CONTINUE; END IF;
    -- A legacy debit with unknown store must never be applied again.
    IF EXISTS (SELECT 1 FROM public.estoque_movimentos m WHERE m.estoque_item_id = v.estoque_item_id
      AND m.origem = 'venda' AND m.marketplace = COALESCE(NEW.marketplace, 'shopee')
      AND m.order_sn = NEW.order_sn AND m.item_id = NEW.item_id AND m.model_id = COALESCE(NEW.model_id, 0)
      AND m.loja_id IS NULL) THEN CONTINUE; END IF;
    v_movimento := NULL;
    INSERT INTO public.estoque_movimentos (estoque_item_id, tipo, quantidade, origem, marketplace, loja_id, order_sn, item_id, model_id)
    VALUES (v.estoque_item_id, 'saida', -v_qtd, 'venda', COALESCE(NEW.marketplace, 'shopee'), NEW.loja_id, NEW.order_sn, NEW.item_id, COALESCE(NEW.model_id, 0))
    ON CONFLICT DO NOTHING RETURNING id INTO v_movimento;
    IF v_movimento IS NOT NULL THEN
      UPDATE public.estoque_itens SET saldo = saldo - v_qtd WHERE id = v.estoque_item_id RETURNING saldo INTO v_saldo;
      UPDATE public.estoque_movimentos SET saldo_apos = v_saldo WHERE id = v_movimento;
    END IF;
  END LOOP;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.estoque_devolver_cancelamento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record; v_saldo numeric; v_movimento uuid;
BEGIN
  IF NEW.loja_id = 999 OR COALESCE(NEW.status, '') NOT IN ('CANCELLED', 'TO_RETURN') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.loja_id::text || ':' || COALESCE(NEW.marketplace, 'shopee') || ':' || NEW.order_sn, 0));
  FOR v IN
    SELECT m.estoque_item_id, m.marketplace, m.item_id, m.model_id, m.loja_id, ABS(m.quantidade) AS qtd
    FROM public.estoque_movimentos m WHERE m.origem = 'venda' AND m.order_sn = NEW.order_sn
      AND m.marketplace = COALESCE(NEW.marketplace, 'shopee')
      AND (m.loja_id = NEW.loja_id OR (m.loja_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM public.pedidos p WHERE p.order_sn = NEW.order_sn AND p.marketplace = m.marketplace AND p.loja_id <> NEW.loja_id
      ))) ORDER BY m.estoque_item_id, m.item_id, m.model_id
  LOOP
    -- Legacy reimbursements remain authoritative, including after backfill.
    IF EXISTS (SELECT 1 FROM public.estoque_movimentos m WHERE m.origem = 'cancelamento'
      AND m.estoque_item_id = v.estoque_item_id AND m.marketplace = v.marketplace
      AND m.order_sn = NEW.order_sn AND m.item_id = v.item_id AND m.model_id = v.model_id
      AND (m.loja_id = NEW.loja_id OR m.loja_id IS NULL)) THEN CONTINUE; END IF;
    v_movimento := NULL;
    INSERT INTO public.estoque_movimentos (estoque_item_id, tipo, quantidade, origem, marketplace, loja_id, order_sn, item_id, model_id, observacao)
    VALUES (v.estoque_item_id, 'entrada', v.qtd, 'cancelamento', v.marketplace, NEW.loja_id, NEW.order_sn, v.item_id, v.model_id, 'Devolucao por cancelamento ou reembolso do pedido')
    ON CONFLICT DO NOTHING RETURNING id INTO v_movimento;
    IF v_movimento IS NOT NULL THEN
      UPDATE public.estoque_itens SET saldo = saldo + v.qtd WHERE id = v.estoque_item_id RETURNING saldo INTO v_saldo;
      UPDATE public.estoque_movimentos SET saldo_apos = v_saldo WHERE id = v_movimento;
    END IF;
  END LOOP;
  RETURN NEW;
END; $$;

-- Remove only the obsolete global-link guard; preserve the current registration rules.
DO $$
DECLARE definition text;
BEGIN
  SELECT pg_get_functiondef('public.estoque_cadastrar_produto(text,bigint,text,text,numeric,numeric,jsonb)'::regprocedure) INTO definition;
  definition := replace(definition, $guard$  IF EXISTS (
    SELECT 1 FROM public.estoque_vinculos v
    WHERE v.ativo AND v.marketplace = p_marketplace AND v.item_id = p_item_id
  ) THEN
    RAISE EXCEPTION 'Uma ou mais variações deste produto já estão vinculadas a um estoque';
  END IF;
$guard$, '');
  IF position('Uma ou mais variações deste produto já estão vinculadas a um estoque' in definition) > 0 THEN
    RAISE EXCEPTION 'Não foi possível remover a restrição global do cadastro';
  END IF;
  EXECUTE definition;
END; $$;