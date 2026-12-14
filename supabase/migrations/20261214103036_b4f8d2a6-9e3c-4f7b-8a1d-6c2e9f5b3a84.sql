-- ============================================================
-- Aproveita as respostas já validadas e usadas de verdade (cadastradas
-- em chat_auto_assuntos pelo antigo atendimento automático) na base de
-- conhecimento da nova IA (chat_conhecimento). São as "formas de
-- responder" que a loja já usa: prazo de envio, desistência antes/depois
-- do envio, endereço, não recebi o pedido, contato do entregador,
-- defeito, reclamação, devolução/reembolso, agradecimento etc.
-- Idempotente: só insere o que ainda não existe (por resposta igual).
-- ============================================================

insert into public.chat_conhecimento (loja_id, pergunta, resposta, categoria, origem, ativo)
select
  null,
  a.quando_usar,
  a.resposta,
  a.titulo,
  'manual',
  a.ativo
from public.chat_auto_assuntos a
where not exists (
  select 1 from public.chat_conhecimento c
  where c.loja_id is null and c.resposta = a.resposta
);
