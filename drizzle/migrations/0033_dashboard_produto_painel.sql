create index if not exists idx_pedido_itens_item_data on public.pedido_itens (item_id, data_criacao_pedido);

create or replace function public.dashboard_produto_kpis_impl(p_de date, p_ate date, p_minuto_max integer, p_loja_id bigint, p_item_id bigint)
returns jsonb language sql stable set search_path to 'public' as $$
  with base as (
    select pi.loja_id, pi.order_sn, pi.status_pedido, pi.quantidade, pi.receita, pi.custo_total, pi.custo_vigente, pi.data_criacao_pedido
    from public.pedido_itens_custeado pi
    where pi.item_id = p_item_id
      and (pi.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and (p_minuto_max is null or (extract(hour from pi.data_criacao_pedido at time zone 'America/Sao_Paulo')*60
           + extract(minute from pi.data_criacao_pedido at time zone 'America/Sao_Paulo')) <= p_minuto_max)
      and (((p_loja_id is null and (pi.loja_id <> 999 or public.eh_demo())) or pi.loja_id = p_loja_id) and (pi.loja_id = 999 or not public.eh_demo()))
  ),
  val as (
    select b.*,
      coalesce(public.taxa_pedido_efetiva(p.data_criacao_pedido, tot.receita, p.comissao, p.taxa_servico, p.taxa_transacao)
        * case when tot.receita > 0 then b.receita / tot.receita else 0 end, 0) as taxa
    from base b
    join public.pedidos p on p.loja_id = b.loja_id and p.order_sn = b.order_sn
    cross join lateral (select coalesce(sum(x.receita),0) receita from public.pedido_itens x where x.loja_id = b.loja_id and x.order_sn = b.order_sn) tot
    where b.status_pedido not in ('UNPAID','CANCELLED','TO_RETURN')
  ),
  ads as (
    select coalesce(sum(a.investimento),0) inv, coalesce(sum(a.receita),0) rec, coalesce(sum(a.pedidos),0) ped
    from public.ads_campanhas a
    where a.item_id = p_item_id and a.campaign_id <> 0 and p_minuto_max is null
      and (a.data at time zone 'UTC')::date between p_de and p_ate
      and (((p_loja_id is null and (a.loja_id <> 999 or public.eh_demo())) or a.loja_id = p_loja_id) and (a.loja_id = 999 or not public.eh_demo()))
  ),
  t as (
    select
      (select count(distinct (loja_id, order_sn)) from val) qt,
      (select coalesce(sum(quantidade),0) from val) unid,
      (select coalesce(sum(quantidade) filter (where custo_vigente is not null),0) from val) unid_cc,
      (select coalesce(sum(receita),0) from val) fat,
      (select coalesce(sum(taxa),0) from val) tax,
      (select coalesce(sum(custo_total),0) from val) custo,
      (select count(distinct (loja_id, order_sn)) from base where status_pedido = 'CANCELLED') canc_qt,
      (select coalesce(sum(receita),0) from base where status_pedido = 'CANCELLED') canc_vl,
      (select count(distinct (loja_id, order_sn)) from base where status_pedido = 'TO_RETURN') dev_qt,
      (select coalesce(sum(receita),0) from base where status_pedido = 'TO_RETURN') dev_vl,
      (select coalesce(max(aliquota_imposto),0) from public.config) aliq,
      (select inv from ads) ads_inv, (select rec from ads) ads_rec, (select ped from ads) ads_ped
  )
  select jsonb_build_object(
    'pedidos_validos', qt, 'unidades', unid, 'faturamento', round(fat,2),
    'ticket_medio', case when qt=0 then 0 else round(fat/qt,2) end,
    'pedidos_cancelados', canc_qt, 'valor_cancelado', round(canc_vl,2),
    'pedidos_devolvidos', dev_qt, 'valor_devolvido', round(dev_vl,2),
    'taxas', round(tax,2), 'taxas_pct', case when fat=0 then 0 else round(100*tax/fat,1) end,
    'custo_total', round(custo,2), 'custo_pct', case when fat=0 then 0 else round(100*custo/fat,1) end,
    'cobertura_custo', case when unid=0 then 0 else round(unid_cc::numeric/unid,4) end,
    'imposto', round(fat*aliq/100,2), 'imposto_pct', round(aliq,2),
    'valor_liquido', round(fat-tax,2),
    'lucro_sem_ads', round(fat-tax-custo-fat*aliq/100,2),
    'lucro_sem_ads_pct', case when fat=0 then 0 else round(100*(fat-tax-custo-fat*aliq/100)/fat,2) end,
    'lucro_com_ads', round(fat-tax-custo-fat*aliq/100-ads_inv,2),
    'lucro_com_ads_pct', case when fat=0 then 0 else round(100*(fat-tax-custo-fat*aliq/100-ads_inv)/fat,2) end,
    'lucro_medio', case when qt=0 then 0 else round((fat-tax-custo-fat*aliq/100-ads_inv)/qt,2) end,
    'ads_investimento', round(ads_inv,2), 'ads_receita', round(ads_rec,2), 'ads_pedidos', ads_ped)
  from t;
$$;

create or replace function public.dashboard_produto_painel(p_de date, p_ate date, p_prev_de date, p_prev_ate date, p_minuto_max integer, p_loja_id bigint, p_item_id bigint)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_gran text := case when (p_ate - p_de) > 90 then 'mes' when (p_ate - p_de) > 31 then 'semana' else 'dia' end;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r jsonb;
begin
  if not (public.eh_owner() or public.eh_demo()) then raise exception 'acesso negado'; end if;
  with itens as (
    select pi.loja_id, pi.order_sn, pi.receita, (pi.data_criacao_pedido at time zone 'America/Sao_Paulo') ts
    from public.pedido_itens pi
    where pi.item_id = p_item_id
      and (pi.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and pi.status_pedido not in ('UNPAID','CANCELLED','TO_RETURN')
      and (((p_loja_id is null and (pi.loja_id <> 999 or public.eh_demo())) or pi.loja_id = p_loja_id) and (pi.loja_id = 999 or not public.eh_demo()))
  ),
  per as (
    select case v_gran when 'mes' then date_trunc('month', ts)::date when 'semana' then date_trunc('week', ts)::date else ts::date end periodo,
      count(distinct (loja_id, order_sn)) pedidos, sum(receita) fat
    from itens group by 1
  ),
  cal as (
    select distinct case v_gran when 'mes' then date_trunc('month', d)::date when 'semana' then date_trunc('week', d)::date else d::date end periodo
    from generate_series(p_de, p_ate, interval '1 day') d
  ),
  hr as (
    select extract(hour from ts)::int hora, count(distinct (loja_id, order_sn)) pedidos, sum(receita) fat from itens group by 1
  )
  select jsonb_build_object(
    'kpis', public.dashboard_produto_kpis_impl(p_de, p_ate, null, p_loja_id, p_item_id),
    'kpis_prev', public.dashboard_produto_kpis_impl(p_prev_de, p_prev_ate, p_minuto_max, p_loja_id, p_item_id),
    'serie', (select coalesce(jsonb_agg(jsonb_build_object('periodo', c.periodo,
        'rotulo', case v_gran when 'mes' then to_char(c.periodo,'MM/YYYY') else to_char(c.periodo,'DD/MM') end,
        'pedidos', coalesce(p.pedidos,0), 'faturamento', round(coalesce(p.fat,0),2), 'parcial', c.periodo = v_hoje) order by c.periodo), '[]'::jsonb)
      from cal c left join per p using (periodo)),
    'serie_hora', (select jsonb_agg(jsonb_build_object('rotulo', lpad(h::text,2,'0')||'h',
        'pedidos', coalesce(hr.pedidos,0), 'faturamento', round(coalesce(hr.fat,0),2), 'ads_investimento', 0) order by h)
      from generate_series(0,23) h left join hr on hr.hora = h)
  ) into r;
  return r;
end; $$;
revoke all on function public.dashboard_produto_painel(date,date,date,date,integer,bigint,bigint) from public, anon;
grant execute on function public.dashboard_produto_painel(date,date,date,date,integer,bigint,bigint) to authenticated, service_role;
revoke all on function public.dashboard_produto_kpis_impl(date,date,integer,bigint,bigint) from public, anon, authenticated;