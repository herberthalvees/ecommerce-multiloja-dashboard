create or replace function public.dashboard_produtos_variacoes(p_de date, p_ate date, p_loja_id bigint default null)
returns table(loja_id bigint, item_id bigint, model_id bigint, produto text, variacao text, sku text, imagem_url text,
  pedidos bigint, unidades bigint, receita numeric, custo numeric, ads_investimento numeric, ads_receita numeric)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not (public.eh_owner() or public.eh_demo()) then raise exception 'acesso negado'; end if;
  return query
  with v as (
    select pi.loja_id, pi.item_id, pi.model_id, max(pi.produto) produto, max(pi.sku) sku,
      count(distinct pi.order_sn)::bigint pedidos, sum(pi.quantidade)::bigint unidades,
      coalesce(sum(pi.receita),0)::numeric receita, coalesce(sum(pi.custo_total),0)::numeric custo
    from public.pedido_itens_custeado pi
    where (pi.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and pi.status_pedido not in ('UNPAID','CANCELLED','TO_RETURN')
      and (((p_loja_id is null and (pi.loja_id <> 999 or public.eh_demo())) or pi.loja_id = p_loja_id)
           and (pi.loja_id = 999 or not public.eh_demo()))
    group by 1,2,3
  ), a as (
    select ap.loja_id, ap.item_id, sum(ap.investimento)::numeric inv, sum(ap.receita)::numeric rec
    from public.ads_campanhas ap
    where ap.campaign_id <> 0 and ap.item_id is not null
      and (ap.data at time zone 'UTC')::date between p_de and p_ate
      and ap.loja_id in (select distinct v.loja_id from v)
    group by 1,2
  )
  select v.loja_id, v.item_id, v.model_id, v.produto, pr.variacao, v.sku, pr.imagem_url,
    v.pedidos, v.unidades, v.receita, v.custo, coalesce(a.inv,0), coalesce(a.rec,0)
  from v
  left join lateral (select p.variacao, p.imagem_url from public.produtos p
     where p.loja_id = v.loja_id and p.item_id = v.item_id and p.model_id = v.model_id limit 1) pr on true
  left join a on a.loja_id = v.loja_id and a.item_id = v.item_id;
end; $$;
revoke all on function public.dashboard_produtos_variacoes(date,date,bigint) from public, anon;
grant execute on function public.dashboard_produtos_variacoes(date,date,bigint) to authenticated, service_role;