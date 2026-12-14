-- ============================================================
-- Marca o momento em que a IA do chat foi ligada pela primeira vez
-- (quando a chave da Anthropic é salva). O agente nunca responde uma
-- mensagem anterior a este instante, mesmo que o comprador peça ou que
-- algum reprocessamento aconteça: conversas antigas continuam 100%
-- manuais, só mensagens novas a partir daqui passam pela IA.
-- ============================================================

alter table public.ia_config add column if not exists ativo_desde timestamptz;
