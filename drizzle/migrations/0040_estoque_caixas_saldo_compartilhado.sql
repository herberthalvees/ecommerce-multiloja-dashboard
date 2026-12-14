ALTER TABLE public.estoque_itens
  ADD COLUMN IF NOT EXISTS unidades_por_caixa numeric;

COMMENT ON COLUMN public.estoque_itens.unidades_por_caixa IS 'Quantidade de unidades físicas por caixa; usada para converter entradas em caixas para o saldo total em unidades.';

CREATE UNIQUE INDEX IF NOT EXISTS estoque_vinculos_ativo_unico
  ON public.estoque_vinculos (marketplace, item_id, model_id)
  WHERE ativo;

CREATE OR REPLACE FUNCTION public.estoque_listar_v2()
RETURNS TABLE(
  id uuid,
  nome text,
  descricao text,
  imagem_url text,
  unidade text,
  saldo numeric,
  estoque_minimo numeric,
  unidades_por_caixa numeric,
  ativo boolean,
  vinculos jsonb,
  vendidos_30d numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id, e.nome, e.descricao, e.imagem_url, e.unidade, e.saldo, e.estoque_minimo,
    e.unidades_por_caixa, e.ativo,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', v.id, 'marketplace', v.marketplace, 'item_id', v.item_id, 'model_id', v.model_id,
        'fator', v.fator, 'ativo', v.ativo,
        'produto', p.produto, 'variacao', p.variacao, 'sku', p.sku, 'imagem_url', p.imagem_url
      ) ORDER BY p.produto NULLS LAST, p.variacao NULLS LAST)
      FROM public.estoque_vinculos v
      LEFT JOIN public.produtos p
        ON p.item_id = v.item_id AND p.model_id = v.model_id AND p.marketplace = v.marketplace
      WHERE v.estoque_item_id = e.id
    ), '[]'::jsonb) AS vinculos,
    COALESCE((
      SELECT -SUM(m.quantidade) FROM public.estoque_movimentos m
      WHERE m.estoque_item_id = e.id AND m.origem = 'venda'
        AND m.created_at >= now() - interval '30 days'
    ), 0) AS vendidos_30d
  FROM public.estoque_itens e
  WHERE public.has_role(auth.uid(), 'admin'::public.app_role) AND public.eh_owner()
  ORDER BY e.ativo DESC, e.nome;
$$;

REVOKE ALL ON FUNCTION public.estoque_listar_v2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estoque_listar_v2() TO authenticated, service_role;

COMMENT ON FUNCTION public.estoque_listar() IS 'DEPRECATED: replaced by estoque_listar_v2, which includes units per box.';

CREATE OR REPLACE FUNCTION public.estoque_cadastrar_produto(
  p_marketplace text,
  p_item_id bigint,
  p_nome text,
  p_imagem_url text DEFAULT NULL,
  p_quantidade numeric DEFAULT 0,
  p_unidades_por_caixa numeric DEFAULT NULL,
  p_fatores jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_produto record;
  v_fator numeric;
  v_encontrados integer := 0;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::public.app_role) AND public.eh_owner()) THEN
    RAISE EXCEPTION 'não autorizado';
  END IF;

  IF p_quantidade < 0 THEN
    RAISE EXCEPTION 'A quantidade inicial não pode ser negativa';
  END IF;

  IF p_unidades_por_caixa IS NOT NULL AND p_unidades_por_caixa <= 0 THEN
    RAISE EXCEPTION 'A quantidade por caixa deve ser maior que zero';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.estoque_vinculos v
    WHERE v.ativo AND v.marketplace = p_marketplace AND v.item_id = p_item_id
  ) THEN
    RAISE EXCEPTION 'Uma ou mais variações deste produto já estão vinculadas a um estoque';
  END IF;

  INSERT INTO public.estoque_itens (
    nome, descricao, imagem_url, unidade, saldo, unidades_por_caixa
  ) VALUES (
    NULLIF(BTRIM(p_nome), ''),
    'Saldo total compartilhado entre as variações',
    p_imagem_url,
    'un',
    0,
    p_unidades_por_caixa
  ) RETURNING id INTO v_id;

  FOR v_produto IN
    SELECT DISTINCT ON (p.model_id) p.model_id, p.sku
    FROM public.produtos p
    WHERE p.marketplace = p_marketplace
      AND p.item_id = p_item_id
      AND p.loja_id <> 999
    ORDER BY p.model_id, p.loja_id
  LOOP
    v_encontrados := v_encontrados + 1;
    v_fator := COALESCE((p_fatores ->> v_produto.model_id::text)::numeric, 1);
    IF v_fator <= 0 THEN
      RAISE EXCEPTION 'O fator da variação deve ser maior que zero';
    END IF;

    INSERT INTO public.estoque_vinculos (
      estoque_item_id, marketplace, item_id, model_id, fator, ativo
    ) VALUES (
      v_id, p_marketplace, p_item_id, v_produto.model_id, v_fator, true
    );
  END LOOP;

  IF v_encontrados = 0 THEN
    RAISE EXCEPTION 'Produto ou variações não encontrados';
  END IF;

  IF p_quantidade <> 0 THEN
    PERFORM public.estoque_movimentar(
      v_id,
      p_quantidade,
      'entrada',
      'Saldo inicial compartilhado entre todas as variações'
    );
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.estoque_cadastrar_produto(text, bigint, text, text, numeric, numeric, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estoque_cadastrar_produto(text, bigint, text, text, numeric, numeric, jsonb) TO authenticated, service_role;
