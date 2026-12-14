-- ============================================================
-- Marca se a importação única do histórico de chat já rodou, pra
-- disparar automaticamente (sem o dono precisar clicar em nada) só na
-- primeira vez que a aba Automático é aberta depois do deploy.
-- ============================================================

alter table public.ia_config add column if not exists historico_importado_em timestamptz;
