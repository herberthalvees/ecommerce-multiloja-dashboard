-- ============================================================
-- Mesmo problema do Lucro na aba Pedidos (ver migration
-- 20261216150000) também estava nos cards do topo do Dashboard
-- (dashboard_kpis_periodo_impl / dashboard_kpis_parcial_impl) e na
-- tabela "Vendas por produto" (dashboard_produtos_variacoes): a
-- "taxa" usada para calcular o líquido/lucro era reconstruída
-- manualmente a partir de comissao+taxa_servico+taxa_transacao,
-- ignorando cupom/desconto e outros ajustes que a Shopee já embute
-- em pedidos.valor_liquido.
--
-- Agora, pra pedidos com escrow sincronizado, a "taxa" usada nesses
-- 3 relatórios passa a ser (valor_total − valor_liquido) — ou seja,
-- o líquido resultante bate exatamente com o valor_liquido real da
-- Shopee. Pedidos ainda sem escrow sincronizado mantêm a estimativa
-- anterior.
-- ============================================================

-- ---------- dashboard_kpis_periodo_impl ----------
create or replace function public.dashboard_kpis_periodo_impl(
  p_de date, p_ate date, p_marketplace text default null, p_loja_id bigint default null
)
returns table(
  pedidos_validos bigint, unidades bigint, faturamento numeric, ticket_medio numeric,
  pedidos_cancelados bigint, valor_cancelado numeric, pedidos_devolvidos bigint, valor_devolvido numeric,
  taxas numeric, taxas_pct numeric, custo_total numeric, custo_pct numeric, cobertura_custo numeric,
  imposto numeric, imposto_pct numeric, valor_liquido numeric, ads_investimento numeric, ads_pct numeric,
  lucro_sem_ads numeric, lucro_sem_ads_pct numeric, lucro_com_ads numeric, lucro_com_ads_pct numeric,
  lucro_medio numeric
)
language sql stable set search_path to 'public'
as $function$
  with validos as (
    select p.valor_total,
           case
             when p.comissao is not null and p.valor_liquido is not null
               then greatest(p.valor_total - p.valor_liquido, 0)
             else coalesce(p.comissao,0) + coalesce(p.taxa_servico,0) + coalesce(p.taxa_transacao,0)
           end as taxa
    from public.pedidos p
    where (p.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and p.status not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (p_loja_id is null or p.loja_id = p_loja_id)
  ),
  cancelados as (
    select count(*) as qtd, coalesce(sum(valor_total), 0) as valor
    from public.pedidos
    where (data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and status = 'CANCELLED'
      and (p_marketplace is null or marketplace = p_marketplace)
      and (p_loja_id is null or loja_id = p_loja_id)
  ),
  devolvidos as (
    select count(*) as qtd, coalesce(sum(valor_total), 0) as valor
    from public.pedidos
    where (data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and status = 'TO_RETURN'
      and (p_marketplace is null or marketplace = p_marketplace)
      and (p_loja_id is null or loja_id = p_loja_id)
  ),
  custos as (
    select coalesce(sum(pic.custo_total), 0) as custo,
           coalesce(sum(pic.quantidade), 0) as unid,
           coalesce(sum(pic.quantidade) filter (where pic.custo_vigente is not null), 0) as unid_com_custo
    from public.pedido_itens_custeado pic
    where (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and pic.status_pedido not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (p_marketplace is null or pic.marketplace = p_marketplace)
      and (p_loja_id is null or pic.loja_id = p_loja_id)
  ),
  ads as (
    select case when p_marketplace = 'tiktok' then 0
                else coalesce(sum(investimento), 0)
           end as investimento
    from public.ads_totais_periodo(p_de, p_ate, p_loja_id)
  ),
  cfg as (select coalesce(max(aliquota_imposto), 0) as aliq from public.config),
  t as (
    select
      (select count(*) from validos) as qt,
      (select coalesce(sum(valor_total), 0) from validos) as fat,
      (select coalesce(sum(valor_total - taxa), 0) from validos) as liq,
      (select coalesce(sum(taxa), 0) from validos) as tax,
      (select custo from custos) as custo,
      (select unid from custos) as unid,
      (select unid_com_custo from custos) as unid_cc,
      (select aliq from cfg) as aliq,
      (select qtd from cancelados) as canc_qt,
      (select valor from cancelados) as canc_vl,
      (select qtd from devolvidos) as dev_qt,
      (select valor from devolvidos) as dev_vl,
      (select investimento from ads) as ads_inv
  )
  select
    t.qt::bigint, t.unid::bigint, round(t.fat, 2),
    round(case when t.qt = 0 then 0 else t.fat / t.qt end, 2),
    t.canc_qt::bigint, round(t.canc_vl, 2), t.dev_qt::bigint, round(t.dev_vl, 2),
    round(t.tax, 2), round(case when t.fat = 0 then 0 else 100.0 * t.tax / t.fat end, 1),
    round(t.custo, 2), round(case when t.fat = 0 then 0 else 100.0 * t.custo / t.fat end, 1),
    round(case when t.unid = 0 then 0 else t.unid_cc::numeric / t.unid end, 4),
    round(t.fat * t.aliq / 100.0, 2), round(t.aliq, 2), round(t.liq, 2), round(t.ads_inv, 2),
    round(case when t.fat = 0 then 0 else 100.0 * t.ads_inv / t.fat end, 1),
    round(t.liq - t.custo - (t.fat * t.aliq / 100.0), 2),
    round(case when t.fat = 0 then 0 else 100.0 * (t.liq - t.custo - (t.fat * t.aliq / 100.0)) / t.fat end, 2),
    round(t.liq - t.custo - (t.fat * t.aliq / 100.0) - t.ads_inv, 2),
    round(case when t.fat = 0 then 0 else 100.0 * (t.liq - t.custo - (t.fat * t.aliq / 100.0) - t.ads_inv) / t.fat end, 2),
    round(case when t.qt = 0 then 0 else (t.liq - t.custo - (t.fat * t.aliq / 100.0) - t.ads_inv) / t.qt end, 2)
  from t;
$function$;

-- ---------- dashboard_kpis_parcial_impl ----------
create or replace function public.dashboard_kpis_parcial_impl(
  p_de date, p_ate date, p_minuto_max integer, p_marketplace text default null, p_loja_id bigint default null
)
returns table(pedidos_validos bigint, unidades bigint, faturamento numeric, ticket_medio numeric, pedidos_cancelados bigint, valor_cancelado numeric, pedidos_devolvidos bigint, valor_devolvido numeric, taxas numeric, taxas_pct numeric, custo_total numeric, custo_pct numeric, cobertura_custo numeric, imposto numeric, imposto_pct numeric, valor_liquido numeric, ads_investimento numeric, ads_pct numeric, lucro_sem_ads numeric, lucro_sem_ads_pct numeric, lucro_com_ads numeric, lucro_com_ads_pct numeric, lucro_medio numeric)
language sql
stable
set search_path to 'public'
as $function$
  with validos as (
    select p.valor_total,
           case
             when p.comissao is not null and p.valor_liquido is not null
               then greatest(p.valor_total - p.valor_liquido, 0)
             else coalesce(p.comissao,0) + coalesce(p.taxa_servico,0) + coalesce(p.taxa_transacao,0)
           end as taxa
    from public.pedidos p
    where (p.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and (p_minuto_max is null or
           (extract(hour from p.data_criacao_pedido at time zone 'America/Sao_Paulo') * 60
            + extract(minute from p.data_criacao_pedido at time zone 'America/Sao_Paulo')) <= p_minuto_max)
      and p.status not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (p_loja_id is null or p.loja_id = p_loja_id)
  ),
  cancelados as (
    select count(*) as qtd, coalesce(sum(valor_total), 0) as valor
    from public.pedidos
    where (data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and (p_minuto_max is null or
           (extract(hour from data_criacao_pedido at time zone 'America/Sao_Paulo') * 60
            + extract(minute from data_criacao_pedido at time zone 'America/Sao_Paulo')) <= p_minuto_max)
      and status = 'CANCELLED'
      and (p_marketplace is null or marketplace = p_marketplace)
      and (p_loja_id is null or loja_id = p_loja_id)
  ),
  devolvidos as (
    select count(*) as qtd, coalesce(sum(valor_total), 0) as valor
    from public.pedidos
    where (data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and (p_minuto_max is null or
           (extract(hour from data_criacao_pedido at time zone 'America/Sao_Paulo') * 60
            + extract(minute from data_criacao_pedido at time zone 'America/Sao_Paulo')) <= p_minuto_max)
      and status = 'TO_RETURN'
      and (p_marketplace is null or marketplace = p_marketplace)
      and (p_loja_id is null or loja_id = p_loja_id)
  ),
  custos as (
    select coalesce(sum(pic.custo_total), 0) as custo,
           coalesce(sum(pic.quantidade), 0) as unid,
           coalesce(sum(pic.quantidade) filter (where pic.custo_vigente is not null), 0) as unid_com_custo
    from public.pedido_itens_custeado pic
    where (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and (p_minuto_max is null or
           (extract(hour from pic.data_criacao_pedido at time zone 'America/Sao_Paulo') * 60
            + extract(minute from pic.data_criacao_pedido at time zone 'America/Sao_Paulo')) <= p_minuto_max)
      and pic.status_pedido not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (p_marketplace is null or pic.marketplace = p_marketplace)
      and (p_loja_id is null or pic.loja_id = p_loja_id)
  ),
  ads as (
    select case when p_marketplace = 'tiktok' then 0
                when p_minuto_max is null then (select coalesce(sum(investimento),0) from public.ads_totais_periodo(p_de, p_ate, p_loja_id))
                else (select coalesce(sum(g.investimento),0) from public.ads_gasto_horario g
                      where g.data between p_de and p_ate and g.hora <= (p_minuto_max / 60)
                        and (p_loja_id is null or g.loja_id = p_loja_id))
           end as investimento
  ),
  cfg as (select coalesce(max(aliquota_imposto), 0) as aliq from public.config),
  t as (
    select
      (select count(*) from validos) as qt,
      (select coalesce(sum(valor_total), 0) from validos) as fat,
      (select coalesce(sum(valor_total - taxa), 0) from validos) as liq,
      (select coalesce(sum(taxa), 0) from validos) as tax,
      (select custo from custos) as custo,
      (select unid from custos) as unid,
      (select unid_com_custo from custos) as unid_cc,
      (select aliq from cfg) as aliq,
      (select qtd from cancelados) as canc_qt,
      (select valor from cancelados) as canc_vl,
      (select qtd from devolvidos) as dev_qt,
      (select valor from devolvidos) as dev_vl,
      (select investimento from ads) as ads_inv
  )
  select
    t.qt::bigint,
    t.unid::bigint,
    round(t.fat, 2),
    round(case when t.qt = 0 then 0 else t.fat / t.qt end, 2),
    t.canc_qt::bigint,
    round(t.canc_vl, 2),
    t.dev_qt::bigint,
    round(t.dev_vl, 2),
    round(t.tax, 2),
    round(case when t.fat = 0 then 0 else 100.0 * t.tax / t.fat end, 1),
    round(t.custo, 2),
    round(case when t.fat = 0 then 0 else 100.0 * t.custo / t.fat end, 1),
    round(case when t.unid = 0 then 0 else t.unid_cc::numeric / t.unid end, 4),
    round(t.fat * t.aliq / 100.0, 2),
    round(t.aliq, 2),
    round(t.liq, 2),
    round(t.ads_inv, 2),
    round(case when t.fat = 0 then 0 else 100.0 * t.ads_inv / t.fat end, 1),
    round(t.liq - t.custo - (t.fat * t.aliq / 100.0), 2),
    round(case when t.fat = 0 then 0 else 100.0 * (t.liq - t.custo - (t.fat * t.aliq / 100.0)) / t.fat end, 2),
    round(t.liq - t.custo - (t.fat * t.aliq / 100.0) - t.ads_inv, 2),
    round(case when t.fat = 0 then 0 else 100.0 * (t.liq - t.custo - (t.fat * t.aliq / 100.0) - t.ads_inv) / t.fat end, 2),
    round(case when t.qt = 0 then 0 else (t.liq - t.custo - (t.fat * t.aliq / 100.0) - t.ads_inv) / t.qt end, 2)
  from t;
$function$;

-- ---------- dashboard_produtos_variacoes ----------
drop function if exists public.dashboard_produtos_variacoes(date,date,bigint);
create function public.dashboard_produtos_variacoes(p_de date, p_ate date, p_loja_id bigint default null)
returns table(loja_id bigint, item_id bigint, model_id bigint, produto text, variacao text, sku text, imagem_url text,
  pedidos bigint, unidades bigint, receita numeric, custo numeric, taxas numeric, imposto numeric, ads_investimento numeric, ads_receita numeric)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not (public.eh_owner() or public.eh_demo()) then raise exception 'acesso negado'; end if;
  return query
  with b as (
    select pi.loja_id, pi.item_id, pi.model_id, pi.order_sn, pi.produto, pi.sku, pi.quantidade, pi.receita, pi.custo_total
    from public.pedido_itens_custeado pi
    where (pi.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and pi.status_pedido not in ('UNPAID','CANCELLED','TO_RETURN')
      and (((p_loja_id is null and (pi.loja_id <> 999 or public.eh_demo())) or pi.loja_id = p_loja_id)
           and (pi.loja_id = 999 or not public.eh_demo()))
  ),
  tot as (select b.loja_id, b.order_sn, sum(b.receita) rec from b group by 1,2),
  tx as (
    select t.loja_id, t.order_sn, t.rec,
      case
        when p.comissao is not null and p.valor_liquido is not null
          then greatest(t.rec - p.valor_liquido, 0)
        else coalesce(public.taxa_pedido_efetiva(p.data_criacao_pedido, t.rec, p.comissao, p.taxa_servico, p.taxa_transacao),0)
      end taxa
    from tot t join public.pedidos p on p.loja_id = t.loja_id and p.order_sn = t.order_sn
  ),
  cfg as (select coalesce(max(aliquota_imposto),0) aliq from public.config),
  v as (
    select b.loja_id, b.item_id, b.model_id, max(b.produto) produto, max(b.sku) sku,
      count(distinct b.order_sn)::bigint pedidos, sum(b.quantidade)::bigint unidades,
      coalesce(sum(b.receita),0)::numeric receita, coalesce(sum(b.custo_total),0)::numeric custo,
      coalesce(sum(case when tx.rec > 0 then tx.taxa * b.receita / tx.rec else 0 end),0)::numeric taxas
    from b left join tx on tx.loja_id = b.loja_id and tx.order_sn = b.order_sn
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
    v.pedidos, v.unidades, v.receita, v.custo, round(v.taxas,2), round(v.receita * (select aliq from cfg) / 100, 2),
    coalesce(a.inv,0), coalesce(a.rec,0)
  from v
  left join lateral (select p.variacao, p.imagem_url from public.produtos p
     where p.loja_id = v.loja_id and p.item_id = v.item_id and p.model_id = v.model_id limit 1) pr on true
  left join a on a.loja_id = v.loja_id and a.item_id = v.item_id;
end; $$;
revoke all on function public.dashboard_produtos_variacoes(date,date,bigint) from public, anon;
grant execute on function public.dashboard_produtos_variacoes(date,date,bigint) to authenticated, service_role;
