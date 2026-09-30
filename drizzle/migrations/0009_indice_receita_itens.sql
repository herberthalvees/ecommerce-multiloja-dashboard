CREATE INDEX IF NOT EXISTS idx_pedido_itens_order_loja_receita ON public.pedido_itens (order_sn, loja_id) INCLUDE (receita);
CREATE INDEX IF NOT EXISTS idx_pedidos_loja_criacao ON public.pedidos (loja_id, data_criacao_pedido DESC);
ANALYZE public.pedido_itens;
ANALYZE public.pedidos;