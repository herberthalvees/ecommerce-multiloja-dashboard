-- ============================================================
-- Agente de IA pro Chat Shopee: responde o comprador automaticamente
-- quando tem confiança alta, usando uma base de conhecimento que
-- aprende sozinha com as respostas manuais do vendedor.
-- ============================================================

create table public.chat_conhecimento (
  id uuid primary key default gen_random_uuid(),
  loja_id bigint references public.lojas(id),
  pergunta text not null,
  resposta text not null,
  categoria text,
  origem text not null default 'aprendida' check (origem in ('manual', 'aprendida')),
  ativo boolean not null default true,
  vezes_usada integer not null default 0,
  busca tsvector generated always as (to_tsvector('portuguese', coalesce(pergunta, ''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chat_conhecimento_busca_idx on public.chat_conhecimento using gin (busca);
create index chat_conhecimento_loja_idx on public.chat_conhecimento (loja_id);

grant select, insert, update, delete on public.chat_conhecimento to authenticated;
grant all on public.chat_conhecimento to service_role;
alter table public.chat_conhecimento enable row level security;
create policy "owner gerencia chat_conhecimento" on public.chat_conhecimento
  for all to authenticated using (public.eh_owner()) with check (public.eh_owner());

create trigger set_chat_conhecimento_updated_at before update on public.chat_conhecimento
  for each row execute function public.set_updated_at();

create or replace function public.incrementar_conhecimento_uso(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.chat_conhecimento set vezes_usada = vezes_usada + 1 where id = p_id;
$$;
revoke all on function public.incrementar_conhecimento_uso(uuid) from public, anon, authenticated;
grant execute on function public.incrementar_conhecimento_uso(uuid) to service_role;

-- Termos que a Shopee pune (contato externo, incentivo a avaliação,
-- pagamento fora da plataforma) ou que a loja simplesmente não quer
-- usar (ex.: "cancelar" -> "desistir"). `substituir_por` nulo = termo
-- bloqueante (a IA não manda sozinha se aparecer); preenchido = troca
-- automática, sem precisar escalar pra humano.
create table public.chat_termos_proibidos (
  id uuid primary key default gen_random_uuid(),
  termo text not null unique,
  substituir_por text,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.chat_termos_proibidos to authenticated;
grant all on public.chat_termos_proibidos to service_role;
alter table public.chat_termos_proibidos enable row level security;
create policy "owner gerencia chat_termos_proibidos" on public.chat_termos_proibidos
  for all to authenticated using (public.eh_owner()) with check (public.eh_owner());

insert into public.chat_termos_proibidos (termo, substituir_por) values
  ('cancelar', 'desistir'),
  ('cancelamento', 'desistência'),
  ('cancele', 'desista'),
  ('cancelado', 'desistido');

insert into public.chat_termos_proibidos (termo) values
  ('whatsapp'), ('whats'), ('zap'), ('telegram'), ('instagram'), ('facebook'),
  ('fora da shopee'), ('fora da plataforma'), ('fora do app'), ('fora do site'),
  ('pix'), ('transferência bancária'), ('depósito'), ('boleto'),
  ('reembolso garantido'), ('estrelas em troca'), ('avalie e ganhe'), ('avalia e ganha');

-- Log de cada mensagem que a IA tentou responder — auditoria e também
-- a "memória de curto prazo" que fecha o loop de aprendizado: quando
-- a IA não sabe (enviada_automaticamente = false, resposta nula) e o
-- vendedor manda a resposta manual depois, essa pergunta vira uma
-- linha nova em chat_conhecimento.
create table public.chat_ia_respostas (
  id uuid primary key default gen_random_uuid(),
  loja_id bigint references public.lojas(id),
  conversation_id text,
  to_id text not null,
  pergunta text not null,
  resposta text,
  confianca text not null check (confianca in ('alta', 'baixa')),
  enviada_automaticamente boolean not null default false,
  conhecimento_usado_id uuid references public.chat_conhecimento(id),
  aprendida boolean not null default false,
  created_at timestamptz not null default now()
);
create index chat_ia_respostas_pendentes_idx on public.chat_ia_respostas (to_id, loja_id)
  where enviada_automaticamente = false and not aprendida;

grant select, insert, update on public.chat_ia_respostas to authenticated;
grant all on public.chat_ia_respostas to service_role;
alter table public.chat_ia_respostas enable row level security;
create policy "owner le chat_ia_respostas" on public.chat_ia_respostas
  for select to authenticated using (public.eh_owner());
