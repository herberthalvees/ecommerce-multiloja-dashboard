-- O agendador utiliza a mesma configuração privada do resumo diário.
-- Aplique depois de publicar a rota. Nenhuma oferta é ativada na instalação.
begin;
create table public.renovacao_ofertas (
  loja integer not null check (loja > 0 and loja <> 999),
  oferta text not null check (oferta ~ '^[1-9][0-9]{0,19}$'),
  shop text not null,
  anterior text,
  ativa boolean not null default false,
  versao uuid not null default gen_random_uuid(),
  estado text not null default 'desligada',
  mensagem text not null default '',
  atualizado timestamptz not null default now(),
  primary key (loja, oferta)
);
create table public.renovacao_reservas (
  loja integer not null,
  destino date not null,
  origem text not null,
  criado timestamptz not null default now(),
  primary key (loja, destino)
);
alter table public.renovacao_ofertas enable row level security;
alter table public.renovacao_reservas enable row level security;
revoke all on public.renovacao_ofertas, public.renovacao_reservas from public, anon, authenticated;
grant select, insert, update on public.renovacao_ofertas to service_role;
grant select, insert on public.renovacao_reservas to service_role;
do $$
begin
  if not exists (select 1 from public.resumo_cron_config where id=1 and base_url like 'https://%' and length(cron_secret)>0)
  then raise exception 'Configure a URL e o segredo do cron do painel antes de habilitar a rotina'; end if;
end $$;
-- pg_cron em UTC. As chamadas seguintes recuperam uma chamada perdida.
select cron.schedule('renovar-ofertas-shopee', '0,5,10 18 * * *', $job$
  select net.http_post(
    url := rtrim(base_url,'/') || '/api/public/shopee/renovar-ofertas',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || cron_secret),
    body := '{}'::jsonb, timeout_milliseconds := 110000
  ) from public.resumo_cron_config where id=1
    and exists (select 1 from public.renovacao_ofertas where ativa);
$job$);
commit;
