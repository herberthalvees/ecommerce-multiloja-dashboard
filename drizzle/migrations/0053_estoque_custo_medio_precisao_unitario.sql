CREATE OR REPLACE FUNCTION public.estoque_calcular_custo_medio(
  p_saldo_atual numeric,
  p_custo_atual numeric,
  p_quantidade_entrada numeric,
  p_custo_entrada numeric
)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT CASE
    WHEN p_saldo_atual IS NULL OR p_saldo_atual <= 0 OR p_custo_atual IS NULL
      THEN p_custo_entrada
    ELSE
      (p_saldo_atual * p_custo_atual + p_quantidade_entrada * p_custo_entrada)
      / (p_saldo_atual + p_quantidade_entrada)
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.estoque_calcular_custo_medio(numeric, numeric, numeric, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.estoque_calcular_custo_medio(numeric, numeric, numeric, numeric) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.estoque_entrada_com_custo(
  p_estoque_item_id uuid, p_quantidade numeric, p_custo_unitario numeric, p_observacao text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_saldo numeric; v_custo numeric; v_novo numeric; v_saldo_novo numeric; v_mov uuid; r record;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) OR NOT public.eh_owner() THEN
    RAISE EXCEPTION 'não autorizado';
  END IF;
  IF p_quantidade IS NULL OR p_quantidade <= 0 THEN RAISE EXCEPTION 'quantidade inválida'; END IF;
  IF p_custo_unitario IS NULL OR p_custo_unitario < 0 THEN RAISE EXCEPTION 'valor pago por unidade inválido'; END IF;

  SELECT saldo, custo_medio INTO v_saldo, v_custo FROM estoque_itens WHERE id = p_estoque_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'item de estoque não encontrado'; END IF;

  -- Sem custo médio guardado: usa o custo atual cadastrado nas variações ligadas (por unidade física).
  IF v_custo IS NULL THEN
    SELECT coalesce(avg(pc.custo_unitario / v.fator) FILTER (WHERE v.fator = 1), avg(pc.custo_unitario / v.fator))
      INTO v_custo
      FROM estoque_vinculos v
      JOIN produto_custos pc ON pc.item_id = v.item_id AND pc.model_id = v.model_id AND pc.vigencia_fim IS NULL
     WHERE v.estoque_item_id = p_estoque_item_id AND v.ativo AND v.fator > 0;
  END IF;

  -- O valor da entrada é sempre o preço de uma unidade; o custo não é arredondado antes de ser guardado.
  v_novo := public.estoque_calcular_custo_medio(v_saldo, v_custo, p_quantidade, p_custo_unitario);
  v_saldo_novo := public.estoque_movimentar(p_estoque_item_id, p_quantidade, 'entrada', p_observacao);

  SELECT id INTO v_mov FROM estoque_movimentos
   WHERE estoque_item_id = p_estoque_item_id AND tipo = 'entrada' AND origem = 'manual'
   ORDER BY created_at DESC LIMIT 1;
  UPDATE estoque_movimentos SET custo_unitario = p_custo_unitario, custo_medio_apos = v_novo WHERE id = v_mov;
  UPDATE estoque_itens SET custo_medio = v_novo, updated_at = now() WHERE id = p_estoque_item_id;

  -- Atualiza o custo das variações que dependem só deste item (kits mistos ficam como estão).
  FOR r IN
    SELECT DISTINCT v.item_id, v.model_id, v.fator, pr.loja_id
      FROM estoque_vinculos v
      JOIN produtos pr ON pr.item_id = v.item_id AND pr.model_id = v.model_id
     WHERE v.estoque_item_id = p_estoque_item_id AND v.ativo AND v.fator > 0
       AND pr.loja_id <> 999
       AND NOT EXISTS (SELECT 1 FROM estoque_vinculos o
                        WHERE o.item_id = v.item_id AND o.model_id = v.model_id AND o.ativo
                          AND o.estoque_item_id <> p_estoque_item_id)
  LOOP
    PERFORM public.registrar_custo(r.item_id, r.model_id, v_novo * r.fator, NULL,
      'Custo médio ponderado (entrada de estoque)', r.loja_id);
  END LOOP;

  RETURN jsonb_build_object('saldo', v_saldo_novo, 'custo_medio', v_novo, 'valor_total', round(v_saldo_novo * v_novo, 2));
END $$;

REVOKE EXECUTE ON FUNCTION public.estoque_entrada_com_custo(uuid, numeric, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.estoque_entrada_com_custo(uuid, numeric, numeric, text) TO authenticated, service_role;