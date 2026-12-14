CREATE OR REPLACE FUNCTION public.estoque_historico_vendas(
  p_loja_id bigint DEFAULT NULL,
  p_limite integer DEFAULT 100,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  estoque_item_id uuid,
  criado_em timestamptz,
  sku text,
  produto text,
  variacao text,
  imagem_url text,
  order_sn text,
  quantidade numeric,
  direcao text,
  origem text,
  loja_id bigint,
  loja_nome text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.id,
    m.estoque_item_id,
    m.created_at,
    COALESCE(NULLIF(p.sku, ''), NULLIF(e.sku_referencia, ''), NULLIF(e.nome, ''), 'SKU não identificado'),
    COALESCE(p.produto, e.nome),
    p.variacao,
    COALESCE(p.imagem_url, e.imagem_url),
    m.order_sn,
    m.quantidade,
    CASE WHEN m.quantidade < 0 THEN 'saida' ELSE 'entrada' END,
    m.origem,
    m.loja_id,
    l.nome
  FROM public.estoque_movimentos m
  JOIN public.estoque_itens e ON e.id = m.estoque_item_id
  LEFT JOIN public.produtos p
    ON p.item_id = m.item_id
    AND p.model_id = m.model_id
    AND p.marketplace = m.marketplace
    AND p.loja_id = m.loja_id
  LEFT JOIN public.lojas l ON l.id = m.loja_id
  WHERE public.has_role(auth.uid(), 'admin'::public.app_role)
    AND public.eh_owner()
    AND m.origem IN ('venda', 'cancelamento')
    AND COALESCE(m.loja_id, 0) <> 999
    AND (p_loja_id IS NULL OR m.loja_id = p_loja_id)
  ORDER BY m.created_at DESC, m.id DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limite, 100), 100))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.estoque_historico_vendas(bigint, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estoque_historico_vendas(bigint, integer, integer) TO authenticated, service_role;