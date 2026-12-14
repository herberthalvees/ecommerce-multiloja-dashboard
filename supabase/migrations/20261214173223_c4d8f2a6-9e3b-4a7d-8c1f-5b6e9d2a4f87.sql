-- Guarda quem mandou cada mensagem da loja (humano ou IA). Sem isso não dá
-- pra saber se um humano já está cuidando de uma conversa pra IA dar espaço
-- e não atropelar quem está atendendo manualmente.
alter table public.chat_envios add column if not exists origem text not null default 'humano';
