CREATE INDEX IF NOT EXISTS idx_pedidos_criacao_nulls_last ON public.pedidos (data_criacao_pedido DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_pedidos_loja_criacao_nulls_last ON public.pedidos (loja_id, data_criacao_pedido DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_pedidos_status_criacao_nulls_last ON public.pedidos (status, data_criacao_pedido DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_pedidos_em_transito ON public.pedidos (loja_id) INCLUDE (valor_total, marketplace) WHERE status IN ('SHIPPED','TO_CONFIRM_RECEIVE');
CREATE INDEX IF NOT EXISTS idx_pedido_itens_em_transito ON public.pedido_itens (loja_id) WHERE status_pedido IN ('SHIPPED','TO_CONFIRM_RECEIVE');
DROP INDEX IF EXISTS public.idx_pedidos_criacao;
DROP INDEX IF EXISTS public.idx_pedidos_status;
ANALYZE public.pedidos;
ANALYZE public.pedido_itens;