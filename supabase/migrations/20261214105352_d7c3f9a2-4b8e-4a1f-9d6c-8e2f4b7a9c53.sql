-- ============================================================
-- 1) Liga/desliga a IA do chat sem precisar apagar a chave salva.
-- 2) Amarra conhecimento e pendências a um produto (SKU) específico —
--    quando a pergunta é sobre aquele anúncio exato (ex.: compatibilidade
--    de moto), a resposta aprendida fica atrelada a ele, não genérica.
-- ============================================================

alter table public.ia_config add column if not exists ativo boolean not null default true;

alter table public.chat_conhecimento add column if not exists item_id bigint;
alter table public.chat_ia_respostas add column if not exists item_id bigint;

create index if not exists chat_conhecimento_item_id_idx on public.chat_conhecimento (item_id) where item_id is not null;
