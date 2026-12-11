ALTER TABLE public.estoque_movimentos ADD COLUMN IF NOT EXISTS custo_total numeric;

CREATE OR REPLACE FUNCTION public.estoque_movimentar(p_estoque_item_id uuid, p_quantidade numeric, p_tipo text DEFAULT 'entrada'::text, p_observacao text DEFAULT NULL::text)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_saldo numeric; v_atual numeric; v_custo numeric; v_delta numeric;
BEGIN
  IF NOT (has_role(auth.uid(), 'admin'::app_role)) THEN RAISE EXCEPTION 'não autorizado'; END IF;
  SELECT saldo, custo_medio INTO v_atual, v_custo FROM estoque_itens WHERE id = p_estoque_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'item de estoque não encontrado'; END IF;
  IF p_tipo = 'saldo' THEN
    IF p_quantidade < 0 THEN RAISE EXCEPTION 'estoque não pode ficar negativo'; END IF;
    v_delta := p_quantidade - v_atual;
  ELSIF p_tipo = 'entrada' THEN
    v_delta := abs(p_quantidade);
  ELSE
    v_delta := -abs(p_quantidade);
    IF v_atual + v_delta < 0 THEN RAISE EXCEPTION 'estoque insuficiente (saldo atual: %)', v_atual; END IF;
  END IF;
  UPDATE estoque_itens SET saldo = saldo + v_delta WHERE id = p_estoque_item_id RETURNING saldo INTO v_saldo;
  INSERT INTO estoque_movimentos (estoque_item_id, tipo, quantidade, saldo_apos, origem, observacao, custo_unitario, custo_total, custo_medio_apos)
  VALUES (p_estoque_item_id, CASE WHEN p_tipo = 'saldo' THEN 'ajuste' ELSE p_tipo END, v_delta, v_saldo, 'manual', p_observacao,
          CASE WHEN v_delta < 0 THEN v_custo END, CASE WHEN v_delta < 0 THEN abs(v_delta) * v_custo END, v_custo);
  RETURN v_saldo;
END; $function$;

CREATE OR REPLACE FUNCTION public.estoque_entrada_com_custo(p_estoque_item_id uuid, p_quantidade numeric, p_custo_unitario numeric, p_observacao text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_saldo numeric; v_custo numeric; v_novo numeric; v_saldo_novo numeric; v_mov uuid; r record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) OR NOT public.eh_owner() THEN RAISE EXCEPTION 'não autorizado'; END IF;
  IF p_quantidade IS NULL OR p_quantidade <= 0 THEN RAISE EXCEPTION 'quantidade inválida'; END IF;
  IF p_custo_unitario IS NULL OR p_custo_unitario < 0 THEN RAISE EXCEPTION 'valor pago por unidade inválido'; END IF;
  PERFORM 1 FROM estoque_itens WHERE id = p_estoque_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'item de estoque não encontrado'; END IF;
  SELECT c.saldo, c.custo_medio INTO v_saldo, v_custo FROM public.estoque_custo_atual(p_estoque_item_id) c;
  v_novo := public.estoque_calcular_custo_medio(v_saldo, v_custo, p_quantidade, p_custo_unitario);
  v_saldo_novo := public.estoque_movimentar(p_estoque_item_id, p_quantidade, 'entrada', p_observacao);
  SELECT id INTO v_mov FROM estoque_movimentos
   WHERE estoque_item_id = p_estoque_item_id AND tipo = 'entrada' AND origem = 'manual'
   ORDER BY created_at DESC LIMIT 1;
  UPDATE estoque_movimentos SET custo_unitario = p_custo_unitario, custo_total = p_quantidade * p_custo_unitario, custo_medio_apos = v_novo WHERE id = v_mov;
  UPDATE estoque_itens SET custo_medio = v_novo, updated_at = now() WHERE id = p_estoque_item_id;
  FOR r IN
    SELECT DISTINCT v.item_id, v.model_id, v.fator, pr.loja_id
      FROM estoque_vinculos v JOIN produtos pr ON pr.item_id = v.item_id AND pr.model_id = v.model_id
     WHERE v.estoque_item_id = p_estoque_item_id AND v.ativo AND v.fator > 0 AND pr.loja_id <> 999
       AND NOT EXISTS (SELECT 1 FROM estoque_vinculos o WHERE o.item_id = v.item_id AND o.model_id = v.model_id AND o.ativo AND o.estoque_item_id <> p_estoque_item_id)
  LOOP
    PERFORM public.registrar_custo(r.item_id, r.model_id, v_novo * r.fator, NULL, 'Custo médio ponderado (entrada de estoque)', r.loja_id);
  END LOOP;
  RETURN jsonb_build_object('saldo', v_saldo_novo, 'custo_medio', v_novo, 'valor_total', round(v_saldo_novo * v_novo, 2));
END $function$;

CREATE OR REPLACE FUNCTION public.estoque_baixar_venda()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; v_qtd numeric; v_total numeric; v_saldo numeric; v_custo numeric; v_data timestamptz; v_mov record; v_id uuid;
BEGIN
  IF NEW.loja_id = 999 OR COALESCE(NEW.status_pedido, '') IN ('CANCELLED', 'UNPAID', 'TO_RETURN') THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pedidos p WHERE p.loja_id = NEW.loja_id AND p.order_sn = NEW.order_sn
    AND p.status IN ('PROCESSED','SHIPPED','TO_CONFIRM_RECEIVE','COMPLETED')) THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.loja_id::text || ':' || COALESCE(NEW.marketplace, 'shopee') || ':' || NEW.order_sn, 0));
  v_data := COALESCE(NEW.data_criacao_pedido, now());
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
    SELECT custo_medio INTO v_custo FROM public.estoque_itens WHERE id = v.estoque_item_id FOR UPDATE;
    SELECT id, ABS(quantidade) AS q, custo_unitario AS cu INTO v_mov FROM public.estoque_movimentos m
     WHERE m.estoque_item_id = v.estoque_item_id AND m.origem = 'venda' AND m.marketplace = COALESCE(NEW.marketplace, 'shopee')
       AND m.loja_id = NEW.loja_id AND m.order_sn = NEW.order_sn AND m.item_id = NEW.item_id AND m.model_id = COALESCE(NEW.model_id, 0)
     FOR UPDATE;
    IF FOUND THEN
      IF v_mov.q < v_qtd THEN
        UPDATE public.estoque_itens SET saldo = saldo - (v_qtd - v_mov.q) WHERE id = v.estoque_item_id RETURNING saldo INTO v_saldo;
        -- Keeps the cost recorded at the original exit; only the added units use today's average.
        UPDATE public.estoque_movimentos SET quantidade = -v_qtd, saldo_apos = v_saldo,
          custo_total = CASE WHEN COALESCE(cu, v_custo) IS NULL THEN NULL
            ELSE COALESCE(custo_total, v_mov.q * COALESCE(cu, v_custo)) + (v_qtd - v_mov.q) * v_custo END,
          custo_unitario = COALESCE(cu, v_custo), custo_medio_apos = v_custo
        WHERE id = v_mov.id;
      END IF;
      CONTINUE;
    END IF;
    v_id := NULL;
    INSERT INTO public.estoque_movimentos (estoque_item_id, tipo, quantidade, origem, marketplace, loja_id, order_sn, item_id, model_id, custo_unitario, custo_total, custo_medio_apos)
    VALUES (v.estoque_item_id, 'saida', -v_qtd, 'venda', COALESCE(NEW.marketplace, 'shopee'), NEW.loja_id, NEW.order_sn, NEW.item_id, COALESCE(NEW.model_id, 0), v_custo, v_qtd * v_custo, v_custo)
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
DECLARE v record; v_saldo numeric; v_saldo_antes numeric; v_custo numeric; v_novo numeric; v_movimento uuid;
BEGIN
  IF NEW.loja_id = 999 OR COALESCE(NEW.status, '') <> 'CANCELLED' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.loja_id::text || ':' || COALESCE(NEW.marketplace, 'shopee') || ':' || NEW.order_sn, 0));
  FOR v IN
    SELECT m.estoque_item_id, m.marketplace, m.item_id, m.model_id, ABS(m.quantidade) AS qtd, m.custo_unitario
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
    SELECT saldo, custo_medio INTO v_saldo_antes, v_custo FROM public.estoque_itens WHERE id = v.estoque_item_id FOR UPDATE;
    -- Returned units come back at the cost recorded when they left.
    v_novo := CASE WHEN v.custo_unitario IS NULL THEN v_custo
                   ELSE public.estoque_calcular_custo_medio(v_saldo_antes, v_custo, v.qtd, v.custo_unitario) END;
    v_movimento := NULL;
    INSERT INTO public.estoque_movimentos (estoque_item_id, tipo, quantidade, origem, marketplace, loja_id, order_sn, item_id, model_id, observacao, custo_unitario, custo_total, custo_medio_apos)
    VALUES (v.estoque_item_id, 'entrada', v.qtd, 'cancelamento', v.marketplace, NEW.loja_id, NEW.order_sn, v.item_id, v.model_id, 'Devolucao por cancelamento do pedido',
            v.custo_unitario, v.qtd * v.custo_unitario, v_novo)
    ON CONFLICT DO NOTHING RETURNING id INTO v_movimento;
    IF v_movimento IS NOT NULL THEN
      UPDATE public.estoque_itens SET saldo = saldo + v.qtd, custo_medio = v_novo WHERE id = v.estoque_item_id RETURNING saldo INTO v_saldo;
      UPDATE public.estoque_movimentos SET saldo_apos = v_saldo WHERE id = v_movimento;
    END IF;
  END LOOP;
  RETURN NEW;
END; $function$;