CREATE OR REPLACE FUNCTION public.pv_contato_pedidos(_loja_id bigint, _to_id text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
WITH contato AS (
  SELECT comprador_username FROM public.pv_contatos
  WHERE loja_id = _loja_id AND to_id = _to_id AND public.eh_owner()
), historico AS (
  SELECT p.order_sn, p.data_criacao_pedido, p.status, p.valor_total,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'item_id', pi.item_id, 'model_id', pi.model_id,
      'produto', coalesce(pi.produto, pr.produto, 'Produto'),
      'sku', coalesce(pi.sku, pr.sku), 'variacao', pr.variacao,
      'quantidade', pi.quantidade, 'imagem_url', pr.imagem_url
    ) ORDER BY pi.id)
    FROM public.pedido_itens pi
    LEFT JOIN public.produtos pr ON pr.loja_id = pi.loja_id AND pr.item_id = pi.item_id AND pr.model_id = pi.model_id
    WHERE pi.loja_id = p.loja_id AND pi.order_sn = p.order_sn), '[]'::jsonb) AS produtos
  FROM public.pedidos p
  WHERE p.loja_id = _loja_id
    AND lower(p.comprador_username) IN (SELECT lower(comprador_username) FROM contato)
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'order_sn', order_sn, 'data', data_criacao_pedido, 'status', status,
  'valor_total', valor_total, 'produtos', produtos
) ORDER BY data_criacao_pedido DESC NULLS LAST, order_sn), '[]'::jsonb) FROM historico;
$$;
REVOKE ALL ON FUNCTION public.pv_contato_pedidos(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pv_contato_pedidos(bigint, text) TO authenticated, service_role;