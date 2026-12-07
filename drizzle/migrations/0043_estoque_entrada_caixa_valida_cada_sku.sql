CREATE OR REPLACE FUNCTION public.estoque_entrada_caixa(
  p_caixa_id uuid,
  p_numero_caixas numeric,
  p_quantidades jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome text;
  v_item record;
  v_itens integer := 0;
  v_unidades numeric := 0;
BEGIN
  IF NOT ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) AND (select public.eh_owner())) THEN
    RAISE EXCEPTION 'não autorizado';
  END IF;

  IF p_numero_caixas IS NULL OR p_numero_caixas <= 0 THEN
    RAISE EXCEPTION 'Informe um número de caixas maior que zero';
  END IF;
  IF jsonb_typeof(p_quantidades) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Quantidades revisadas inválidas';
  END IF;

  SELECT c.nome INTO v_nome
  FROM public.estoque_caixas c
  WHERE c.id = p_caixa_id AND c.ativo;
  IF v_nome IS NULL THEN
    RAISE EXCEPTION 'Caixa não encontrada ou inativa';
  END IF;

  FOR v_item IN
    SELECT ci.estoque_item_id,
      SUM(COALESCE((p_quantidades ->> ci.id::text)::numeric, ci.quantidade * p_numero_caixas)) AS quantidade,
      BOOL_OR(COALESCE((p_quantidades ->> ci.id::text)::numeric, ci.quantidade * p_numero_caixas) < 0) AS tem_negativa,
      STRING_AGG(ci.sku, ', ' ORDER BY ci.sku) AS skus
    FROM public.estoque_caixa_itens ci
    WHERE ci.caixa_id = p_caixa_id
    GROUP BY ci.estoque_item_id
  LOOP
    IF v_item.tem_negativa THEN
      RAISE EXCEPTION 'As quantidades da entrada não podem ser negativas';
    END IF;
    IF v_item.quantidade IS NULL OR v_item.quantidade < 0 THEN
      RAISE EXCEPTION 'As quantidades da entrada não podem ser negativas';
    END IF;
    IF v_item.quantidade > 0 THEN
      PERFORM public.estoque_movimentar(
        v_item.estoque_item_id,
        v_item.quantidade,
        'entrada',
        FORMAT('Entrada por caixa "%s" · %s caixa(s) · %s', v_nome, p_numero_caixas, v_item.skus)
      );
      v_itens := v_itens + 1;
      v_unidades := v_unidades + v_item.quantidade;
    END IF;
  END LOOP;

  IF v_itens = 0 THEN
    RAISE EXCEPTION 'Informe uma quantidade maior que zero para pelo menos um SKU';
  END IF;

  RETURN jsonb_build_object(
    'caixa_id', p_caixa_id,
    'numero_caixas', p_numero_caixas,
    'itens_atualizados', v_itens,
    'unidades', v_unidades
  );
END;
$$;

REVOKE ALL ON FUNCTION public.estoque_entrada_caixa(uuid, numeric, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estoque_entrada_caixa(uuid, numeric, jsonb) TO authenticated, service_role;