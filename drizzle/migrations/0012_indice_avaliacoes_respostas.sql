CREATE INDEX IF NOT EXISTS idx_avaliacoes_resposta_enviada ON public.avaliacoes (enviada_em DESC) INCLUDE (resposta_gerada) WHERE resposta_gerada IS NOT NULL;
ANALYZE public.avaliacoes;