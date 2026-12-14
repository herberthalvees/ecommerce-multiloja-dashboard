CREATE OR REPLACE FUNCTION public.estoque_baixar_venda()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; v_qtd numeric; v_total numeric; v_saldo numeric; v_data timestamptz; v_mov record; v_id uuid;
BEGIN
  IF NEW.loja_id = 999 OR COALESCE(NEW.status_pedido, '') IN ('CANCELLED', 'UNPAID', 'TO_RETURN') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.loja_id::text || ':' || COALESCE(NEW.marketplace, 'shopee') || ':' || NEW.order_sn, 0));
  v_data := COALESCE(NEW.data_criacao_pedido, now());
  -- Sum every line of the same variation in the order (duplicate lines must not be lost).
  SELECT COALESCE(SUM(pi.quantidade), 0) INTO v_total FROM public.pedido_itens pi
   WHERE pi.loja_id = NEW.loja_id AND pi.order_sn = NEW.order_sn AND pi.marketplace = NEW.marketplace
     AND pi.item_id = NEW.item_id AND pi.model_id = NEW.model_id;
  FOR v IN
    SELECT ev.estoque_item_id, ev.fator, GREATEST(ei.created_at, ev.created_at) AS corte
    FROM public.estoque_vinculos ev JOIN public.estoque_itens ei ON ei.id = ev.estoque_item_id
    WHERE ev.ativo AND ev.marketplace = COALESCE(NEW.marketplace, 'shopee')
      AND ev.item_id = NEW.item_id AND ev.model_id = COALESCE(NEW.model_id, 0)
    ORDER BY ev.estoque_item_id
  LOOP
    IF v_data < v.corte THEN CONTINUE; END IF;
    v_qtd := v_total * COALESCE(v.fator, 1);
    IF v_qtd <= 0 THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.estoque_movimentos m WHERE m.estoque_item_id = v.estoque_item_id
      AND m.origem IN ('venda','cancelamento') AND m.marketplace = COALESCE(NEW.marketplace, 'shopee')
      AND m.order_sn = NEW.order_sn AND m.item_id = NEW.item_id AND m.model_id = COALESCE(NEW.model_id, 0)
      AND (m.loja_id IS NULL OR (m.origem = 'cancelamento' AND m.loja_id = NEW.loja_id))) THEN CONTINUE; END IF;
    SELECT id, ABS(quantidade) AS q INTO v_mov FROM public.estoque_movimentos m
     WHERE m.estoque_item_id = v.estoque_item_id AND m.origem = 'venda' AND m.marketplace = COALESCE(NEW.marketplace, 'shopee')
       AND m.loja_id = NEW.loja_id AND m.order_sn = NEW.order_sn AND m.item_id = NEW.item_id AND m.model_id = COALESCE(NEW.model_id, 0)
     FOR UPDATE;
    IF FOUND THEN
      IF v_mov.q < v_qtd THEN
        UPDATE public.estoque_itens SET saldo = saldo - (v_qtd - v_mov.q) WHERE id = v.estoque_item_id RETURNING saldo INTO v_saldo;
        UPDATE public.estoque_movimentos SET quantidade = -v_qtd, saldo_apos = v_saldo WHERE id = v_mov.id;
      END IF;
      CONTINUE;
    END IF;
    v_id := NULL;
    INSERT INTO public.estoque_movimentos (estoque_item_id, tipo, quantidade, origem, marketplace, loja_id, order_sn, item_id, model_id)
    VALUES (v.estoque_item_id, 'saida', -v_qtd, 'venda', COALESCE(NEW.marketplace, 'shopee'), NEW.loja_id, NEW.order_sn, NEW.item_id, COALESCE(NEW.model_id, 0))
    ON CONFLICT DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NOT NULL THEN
      UPDATE public.estoque_itens SET saldo = saldo - v_qtd WHERE id = v.estoque_item_id RETURNING saldo INTO v_saldo;
      UPDATE public.estoque_movimentos SET saldo_apos = v_saldo WHERE id = v_id;
    END IF;
  END LOOP;
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.estoque_devolver_cancelamento()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; v_saldo numeric; v_movimento uuid;
BEGIN
  -- Only full cancellations restore automatically; returns may be partial and Shopee status has no per-item quantity.
  IF NEW.loja_id = 999 OR COALESCE(NEW.status, '') <> 'CANCELLED' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.loja_id::text || ':' || COALESCE(NEW.marketplace, 'shopee') || ':' || NEW.order_sn, 0));
  FOR v IN
    SELECT m.estoque_item_id, m.marketplace, m.item_id, m.model_id, ABS(m.quantidade) AS qtd
    FROM public.estoque_movimentos m WHERE m.origem = 'venda' AND m.order_sn = NEW.order_sn
      AND m.marketplace = COALESCE(NEW.marketplace, 'shopee')
      AND (m.loja_id = NEW.loja_id OR (m.loja_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM public.pedidos p WHERE p.order_sn = NEW.order_sn AND p.marketplace = m.marketplace AND p.loja_id <> NEW.loja_id
      ))) ORDER BY m.estoque_item_id, m.item_id, m.model_id
  LOOP
    IF EXISTS (SELECT 1 FROM public.estoque_movimentos m WHERE m.origem = 'cancelamento'
      AND m.estoque_item_id = v.estoque_item_id AND m.marketplace = v.marketplace
      AND m.order_sn = NEW.order_sn AND m.item_id = v.item_id AND m.model_id = v.model_id
      AND (m.loja_id = NEW.loja_id OR m.loja_id IS NULL)) THEN CONTINUE; END IF;
    v_movimento := NULL;
    INSERT INTO public.estoque_movimentos (estoque_item_id, tipo, quantidade, origem, marketplace, loja_id, order_sn, item_id, model_id, observacao)
    VALUES (v.estoque_item_id, 'entrada', v.qtd, 'cancelamento', v.marketplace, NEW.loja_id, NEW.order_sn, v.item_id, v.model_id, 'Devolucao por cancelamento do pedido')
    ON CONFLICT DO NOTHING RETURNING id INTO v_movimento;
    IF v_movimento IS NOT NULL THEN
      UPDATE public.estoque_itens SET saldo = saldo + v.qtd WHERE id = v.estoque_item_id RETURNING saldo INTO v_saldo;
      UPDATE public.estoque_movimentos SET saldo_apos = v_saldo WHERE id = v_movimento;
    END IF;
  END LOOP;
  RETURN NEW;
END; $function$;