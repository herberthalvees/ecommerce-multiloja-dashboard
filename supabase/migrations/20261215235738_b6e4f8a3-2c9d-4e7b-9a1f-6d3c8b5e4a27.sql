-- Deixa o dono escolher o modelo da Anthropic usado nas respostas automáticas
-- do chat direto pela tela (sem precisar de deploy pra trocar) — ex.: testar
-- um modelo mais barato (Haiku) e voltar pro Sonnet se a qualidade cair.
alter table public.ia_config add column if not exists modelo text not null default 'claude-sonnet-5';
