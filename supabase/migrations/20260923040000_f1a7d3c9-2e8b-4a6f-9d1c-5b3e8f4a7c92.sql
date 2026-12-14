-- ============================================================
-- Chave da API da Anthropic configurável pelo próprio site, sem
-- precisar mexer nos secrets do Lovable/Supabase. Fica numa tabela só
-- pra isso, sem nenhum acesso de `authenticated` — só service_role lê
-- o valor de verdade; o site só enxerga se tem ou não chave salva.
-- ============================================================

create table public.ia_config (
  id smallint primary key default 1,
  anthropic_api_key text,
  updated_at timestamptz not null default now(),
  constraint ia_config_singleton check (id = 1)
);

revoke all on public.ia_config from public, anon, authenticated;
grant all on public.ia_config to service_role;
alter table public.ia_config enable row level security;
-- Sem nenhuma policy pra authenticated/anon: RLS bloqueia tudo por
-- padrão, e as revokes acima já impedem até a tentativa de query.

create trigger set_ia_config_updated_at before update on public.ia_config
  for each row execute function public.set_updated_at();

insert into public.ia_config (id) values (1) on conflict (id) do nothing;
