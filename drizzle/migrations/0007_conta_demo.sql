
alter table public.lojas drop constraint lojas_status_check;
alter table public.lojas add constraint lojas_status_check check (status = any (array['ativa','inativa','demo']));
alter table public.usuarios_papeis drop constraint usuarios_papeis_papel_check;
alter table public.usuarios_papeis add constraint usuarios_papeis_papel_check check (papel = any (array['owner','colaborador','demo']));

insert into public.lojas (id, nome, marketplace, status) overriding system value values (999, 'Loja Demo', 'shopee', 'demo')
on conflict (id) do update set status = 'demo', nome = 'Loja Demo';

create or replace function public.eh_demo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.usuarios_papeis where user_id = auth.uid() and papel = 'demo');
$$;
create or replace function public.eh_usuario_demo(_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.usuarios_papeis where user_id = _uid and papel = 'demo');
$$;
revoke execute on function public.eh_demo() from public, anon;
grant execute on function public.eh_demo() to authenticated, service_role;
revoke execute on function public.eh_usuario_demo(uuid) from public, anon;
grant execute on function public.eh_usuario_demo(uuid) to authenticated, service_role;

do $$
declare r record; def text; novo text;
begin
  for r in
    select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and (p.prosrc ~* '\(p_loja_id is null or (\w+\.)?loja_id = p_loja_id\)'
           or p.prosrc ~* 'WHERE p_loja_id IS NULL OR id = p_loja_id')
  loop
    def := pg_get_functiondef(r.oid);
    novo := regexp_replace(def,
      '\(p_loja_id is null or ((\w+\.)?)loja_id = p_loja_id\)',
      '(((p_loja_id is null and \1loja_id <> 999) or \1loja_id = p_loja_id) and (\1loja_id = 999 or not (select public.eh_demo())))',
      'gi');
    novo := regexp_replace(novo,
      'WHERE p_loja_id IS NULL OR id = p_loja_id',
      'WHERE ((p_loja_id IS NULL AND id <> 999) OR id = p_loja_id) AND (id = 999 OR NOT public.eh_demo())',
      'gi');
    if r.proname not in ('registrar_custo','aplicar_ads','aplicar_carteira','aplicar_escrow','aplicar_produtos','dre_fechar_mes','pedidos_escrow_pendentes') then
      novo := regexp_replace(novo, 'if not public\.eh_owner\(\) then', 'if not (public.eh_owner() or public.eh_demo()) then', 'gi');
      novo := regexp_replace(novo, 'if not public\.eh_owner_ou_service_role\(\) then', 'if not (public.eh_owner_ou_service_role() or public.eh_demo()) then', 'gi');
    end if;
    execute novo;
  end loop;
end $$;

do $$
declare r record; def text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname='public' and p.prokind='f'
      and pg_get_function_identity_arguments(p.oid) ilike '%p_loja_id%'
      and p.proname in ('analise_margem_sku','carteira_resumo','dashboard_curva_abc','dashboard_kpis_parcial','dashboard_kpis_periodo','dashboard_serie_horaria','dashboard_serie_periodo','dashboard_top_produtos_periodo','pedidos_detalhe','pedidos_detalhe_totais','pedidos_em_transito','produtos_com_ads','dre_mensal_contabil','ads_resumo')
  loop
    def := pg_get_functiondef(r.oid);
    def := regexp_replace(def, 'if not public\.eh_owner\(\) then', 'if not (public.eh_owner() or public.eh_demo()) then', 'gi');
    def := regexp_replace(def, 'if not public\.eh_owner_ou_service_role\(\) then', 'if not (public.eh_owner_ou_service_role() or public.eh_demo()) then', 'gi');
    execute def;
  end loop;
end $$;

drop policy if exists "owner read lojas" on public.lojas;
create policy "owner read lojas" on public.lojas for select using (has_role(auth.uid(),'admin') and eh_owner() and id <> 999);
create policy "demo le loja demo" on public.lojas for select to authenticated using (eh_demo() and id = 999);

do $$
declare t text; pol text;
begin
  for t, pol in select * from (values
    ('pedidos','owner read pedidos'),('pedido_itens','owner admins read pedido_itens'),
    ('produtos','owner admins read produtos'),('produto_custos','owner read produto_custos'),
    ('ads_campanhas','owner read ads_campanhas'),('carteira_transacoes','owner read carteira_transacoes'),
    ('avaliacoes','owner read avaliacoes'),('despesas_fixas','owner read despesas_fixas'),
    ('despesas_variaveis','owner read despesas_variaveis')) v(a,b)
  loop
    execute format('drop policy if exists %I on public.%I', pol, t);
    execute format('create policy %I on public.%I for select using ((select has_role(auth.uid(), ''admin''::app_role)) and (select eh_owner()) and loja_id <> 999)', pol, t);
    execute format('create policy %I on public.%I for select to authenticated using ((select eh_demo()) and loja_id = 999)', 'demo le ' || t, t);
  end loop;
end $$;
drop policy if exists "owner le gasto horario" on public.ads_gasto_horario;
create policy "owner le gasto horario" on public.ads_gasto_horario for select using (eh_owner() and loja_id <> 999);
create policy "demo le gasto horario" on public.ads_gasto_horario for select to authenticated using ((select eh_demo()) and loja_id = 999);

drop policy if exists "owner manage ia_conversas" on public.ia_conversas;
create policy "owner manage ia_conversas" on public.ia_conversas for all
  using (eh_owner() and not eh_usuario_demo(user_id)) with check (eh_owner());
create policy "demo manage ia_conversas" on public.ia_conversas for all to authenticated
  using (eh_demo() and user_id = auth.uid()) with check (eh_demo() and user_id = auth.uid());
create policy "demo manage ia_mensagens" on public.ia_mensagens for all to authenticated
  using (eh_demo() and exists (select 1 from public.ia_conversas c where c.id = conversa_id and c.user_id = auth.uid()))
  with check (eh_demo() and exists (select 1 from public.ia_conversas c where c.id = conversa_id and c.user_id = auth.uid()));
create policy "demo grava uso ia" on public.ia_uso for insert to authenticated with check (eh_demo());
