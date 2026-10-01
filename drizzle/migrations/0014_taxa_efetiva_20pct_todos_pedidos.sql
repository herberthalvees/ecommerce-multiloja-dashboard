-- Taxa efetiva: a partir de 01/10/2026 a Shopee cobra 20% + R$ 4,50 por pedido.
CREATE OR REPLACE FUNCTION public.taxa_pedido_efetiva(
  p_data timestamptz,
  p_receita numeric,
  p_comissao numeric,
  p_taxa_servico numeric,
  p_taxa_transacao numeric
) RETURNS numeric
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN p_data IS NOT NULL
     AND (p_data AT TIME ZONE 'America/Sao_Paulo')::date >= DATE '2026-10-01'
      THEN round(coalesce(p_receita, 0) * 0.20 + 4.50, 2)
    ELSE coalesce(p_comissao, 0) + coalesce(p_taxa_servico, 0) + coalesce(p_taxa_transacao, 0)
  END
$$;

GRANT EXECUTE ON FUNCTION public.taxa_pedido_efetiva(timestamptz, numeric, numeric, numeric, numeric) TO authenticated, anon, service_role;

CREATE OR REPLACE FUNCTION public.dashboard_kpis_periodo_impl(p_de date, p_ate date, p_marketplace text DEFAULT NULL::text, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(pedidos_validos bigint, unidades bigint, faturamento numeric, ticket_medio numeric, pedidos_cancelados bigint, valor_cancelado numeric, pedidos_devolvidos bigint, valor_devolvido numeric, taxas numeric, taxas_pct numeric, custo_total numeric, custo_pct numeric, cobertura_custo numeric, imposto numeric, imposto_pct numeric, valor_liquido numeric, ads_investimento numeric, ads_pct numeric, lucro_sem_ads numeric, lucro_sem_ads_pct numeric, lucro_com_ads numeric, lucro_com_ads_pct numeric, lucro_medio numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with validos as (
    select r.valor_total,
           public.taxa_pedido_efetiva(p.data_criacao_pedido, r.valor_total, p.comissao, p.taxa_servico, p.taxa_transacao) as taxa
    from public.pedidos p
    cross join lateral (
      select coalesce((select sum(pi.receita) from public.pedido_itens pi where pi.loja_id = p.loja_id and pi.order_sn = p.order_sn), p.valor_total) as valor_total
    ) r
    where (p.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and p.status not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (((p_loja_id is null and (p.loja_id <> 999 or (select public.eh_demo()))) or p.loja_id = p_loja_id) and (p.loja_id = 999 or not (select public.eh_demo())))
  ),
  cancelados as (
    select count(*) as qtd, coalesce(sum(valor_total), 0) as valor
    from public.pedidos
    where (data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and status = 'CANCELLED'
      and (p_marketplace is null or marketplace = p_marketplace)
      and (((p_loja_id is null and (loja_id <> 999 or (select public.eh_demo()))) or loja_id = p_loja_id) and (loja_id = 999 or not (select public.eh_demo())))
  ),
  devolvidos as (
    select count(*) as qtd, coalesce(sum(valor_total), 0) as valor
    from public.pedidos
    where (data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and status = 'TO_RETURN'
      and (p_marketplace is null or marketplace = p_marketplace)
      and (((p_loja_id is null and (loja_id <> 999 or (select public.eh_demo()))) or loja_id = p_loja_id) and (loja_id = 999 or not (select public.eh_demo())))
  ),
  custos as (
    select coalesce(sum(pic.custo_total), 0) as custo,
           coalesce(sum(pic.quantidade), 0) as unid,
           coalesce(sum(pic.quantidade) filter (where pic.custo_vigente is not null), 0) as unid_com_custo
    from public.pedido_itens_custeado pic
    where (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and pic.status_pedido not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (p_marketplace is null or pic.marketplace = p_marketplace)
      and (((p_loja_id is null and (pic.loja_id <> 999 or (select public.eh_demo()))) or pic.loja_id = p_loja_id) and (pic.loja_id = 999 or not (select public.eh_demo())))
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

CREATE OR REPLACE FUNCTION public.dashboard_kpis_parcial_impl(p_de date, p_ate date, p_minuto_max integer, p_marketplace text DEFAULT NULL::text, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(pedidos_validos bigint, unidades bigint, faturamento numeric, ticket_medio numeric, pedidos_cancelados bigint, valor_cancelado numeric, pedidos_devolvidos bigint, valor_devolvido numeric, taxas numeric, taxas_pct numeric, custo_total numeric, custo_pct numeric, cobertura_custo numeric, imposto numeric, imposto_pct numeric, valor_liquido numeric, ads_investimento numeric, ads_pct numeric, lucro_sem_ads numeric, lucro_sem_ads_pct numeric, lucro_com_ads numeric, lucro_com_ads_pct numeric, lucro_medio numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with validos as (
    select r.valor_total,
           public.taxa_pedido_efetiva(p.data_criacao_pedido, r.valor_total, p.comissao, p.taxa_servico, p.taxa_transacao) as taxa
    from public.pedidos p
    cross join lateral (
      select coalesce((select sum(pi.receita) from public.pedido_itens pi where pi.loja_id = p.loja_id and pi.order_sn = p.order_sn), p.valor_total) as valor_total
    ) r
    where (p.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
      and (p_minuto_max is null or
           (extract(hour from p.data_criacao_pedido at time zone 'America/Sao_Paulo') * 60
            + extract(minute from p.data_criacao_pedido at time zone 'America/Sao_Paulo')) <= p_minuto_max)
      and p.status not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (((p_loja_id is null and (p.loja_id <> 999 or (select public.eh_demo()))) or p.loja_id = p_loja_id) and (p.loja_id = 999 or not (select public.eh_demo())))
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
      and (((p_loja_id is null and (loja_id <> 999 or (select public.eh_demo()))) or loja_id = p_loja_id) and (loja_id = 999 or not (select public.eh_demo())))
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
      and (((p_loja_id is null and (loja_id <> 999 or (select public.eh_demo()))) or loja_id = p_loja_id) and (loja_id = 999 or not (select public.eh_demo())))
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
      and (((p_loja_id is null and (pic.loja_id <> 999 or (select public.eh_demo()))) or pic.loja_id = p_loja_id) and (pic.loja_id = 999 or not (select public.eh_demo())))
  ),
  ads as (
    select case when p_marketplace = 'tiktok' then 0
                when p_minuto_max is null then (select coalesce(sum(investimento),0) from public.ads_totais_periodo(p_de, p_ate, p_loja_id))
                else (select coalesce(sum(g.investimento),0) from public.ads_gasto_horario g
                      where g.data between p_de and p_ate and g.hora <= (p_minuto_max / 60)
                        and (((p_loja_id is null and (g.loja_id <> 999 or (select public.eh_demo()))) or g.loja_id = p_loja_id) and (g.loja_id = 999 or not (select public.eh_demo()))))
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

CREATE OR REPLACE FUNCTION public.dre_mensal_vivo(p_ano integer, p_mes integer, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(receita_bruta numeric, cancelamentos numeric, nao_pagos numeric, receita_liquida numeric, cmv numeric, cmv_pct numeric, lucro_bruto numeric, lucro_bruto_pct numeric, taxas_marketplace numeric, taxas_pct numeric, ads numeric, ads_pct numeric, despesas_fixas numeric, despesas_fixas_pct numeric, despesas_variaveis numeric, despesas_variaveis_pct numeric, devolucoes numeric, devolucoes_pct numeric, resultado_operacional numeric, resultado_operacional_pct numeric, impostos numeric, impostos_pct numeric, lucro_liquido numeric, lucro_liquido_pct numeric)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return query
  with periodo as (
    select make_date(p_ano, p_mes, 1) as inicio,
           (make_date(p_ano, p_mes, 1) + interval '1 month' - interval '1 day')::date as fim
  ),
  pedidos_mes as materialized (
    select p.status, r.valor_total,
      public.taxa_pedido_efetiva(p.data_criacao_pedido, r.valor_total, p.comissao, p.taxa_servico, p.taxa_transacao) as taxa
    from public.pedidos as p
    cross join lateral (
      select coalesce((select sum(pi.receita) from public.pedido_itens pi where pi.loja_id = p.loja_id and pi.order_sn = p.order_sn), p.valor_total) as valor_total
    ) r, periodo as per
    where (p.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between per.inicio and per.fim
      and (((p_loja_id is null and (p.loja_id <> 999 or (select public.eh_demo()))) or p.loja_id = p_loja_id) and (p.loja_id = 999 or not (select public.eh_demo())))
  ),
  agregado as (
    select
      coalesce(sum(valor_total), 0) as bruta,
      coalesce(sum(valor_total) filter (where status = 'CANCELLED'), 0) as canc,
      coalesce(sum(valor_total) filter (where status in ('UNPAID','TO_RETURN')), 0) as nao_pag,
      coalesce(sum(valor_total) filter (where status not in ('UNPAID','CANCELLED','TO_RETURN')), 0) as liquida,
      coalesce(sum(taxa) filter (where status not in ('UNPAID','CANCELLED','TO_RETURN')), 0) as taxas
    from pedidos_mes
  ),
  custo as (
    select coalesce(sum(pic.custo_total), 0) as valor
    from public.pedido_itens_custeado as pic, periodo as per
    where (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between per.inicio and per.fim
      and pic.status_pedido not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (((p_loja_id is null and (pic.loja_id <> 999 or (select public.eh_demo()))) or pic.loja_id = p_loja_id) and (pic.loja_id = 999 or not (select public.eh_demo())))
  ),
  devol as (
    select coalesce(sum(abs(ct.valor)), 0) as valor
    from public.carteira_transacoes as ct, periodo as per
    where ct.tipo = 'ADJUSTMENT_FOR_RR_AFTER_ESCROW_VERIFIED'
      and (ct.data_transacao at time zone 'America/Sao_Paulo')::date between per.inicio and per.fim
      and (((p_loja_id is null and (ct.loja_id <> 999 or (select public.eh_demo()))) or ct.loja_id = p_loja_id) and (ct.loja_id = 999 or not (select public.eh_demo())))
  ),
  ads_mes as (
    select a.investimento as valor
    from periodo as per
    cross join lateral public.ads_totais_periodo(per.inicio, per.fim, p_loja_id) as a
  ),
  fixas as (
    select coalesce(sum(df.valor), 0) as valor
    from public.despesas_fixas as df
    where df.ativa = true
      and (((p_loja_id is null and (df.loja_id <> 999 or (select public.eh_demo()))) or df.loja_id = p_loja_id) and (df.loja_id = 999 or not (select public.eh_demo())))
  ),
  variaveis as (
    select coalesce(sum(d.valor), 0) as valor from public.dre_variaveis_detalhe(p_ano, p_mes, p_loja_id) as d
  ),
  cfg as (
    select coalesce(max(c.aliquota_imposto), 0) / 100.0 as aliq from public.config as c
  ),
  t as (
    select ag.bruta, ag.canc, ag.nao_pag, ag.liquida, ag.taxas,
      (select valor from custo) as cmv,
      (select valor from ads_mes) as ads,
      (select valor from fixas) as fixas,
      (select valor from variaveis) as varia,
      (select valor from devol) as devol,
      (select aliq from cfg) as aliq
    from agregado as ag
  )
  select
    round(t.bruta,2), round(t.canc,2), round(t.nao_pag,2), round(t.liquida,2), round(t.cmv,2),
    round(case when t.liquida=0 then 0 else 100.0*t.cmv/t.liquida end,1),
    round(t.liquida-t.cmv,2),
    round(case when t.liquida=0 then 0 else 100.0*(t.liquida-t.cmv)/t.liquida end,1),
    round(t.taxas,2),
    round(case when t.liquida=0 then 0 else 100.0*t.taxas/t.liquida end,1),
    round(t.ads,2),
    round(case when t.liquida=0 then 0 else 100.0*t.ads/t.liquida end,1),
    round(t.fixas,2),
    round(case when t.liquida=0 then 0 else 100.0*t.fixas/t.liquida end,1),
    round(t.varia,2),
    round(case when t.liquida=0 then 0 else 100.0*t.varia/t.liquida end,1),
    round(t.devol,2),
    round(case when t.liquida=0 then 0 else 100.0*t.devol/t.liquida end,1),
    round(t.liquida-t.cmv-t.taxas-t.ads-t.fixas-t.varia-t.devol,2),
    round(case when t.liquida=0 then 0 else 100.0*(t.liquida-t.cmv-t.taxas-t.ads-t.fixas-t.varia-t.devol)/t.liquida end,1),
    round(t.liquida*t.aliq,2), round(t.aliq*100,1),
    round(t.liquida-t.cmv-t.taxas-t.ads-t.fixas-t.varia-t.devol-(t.liquida*t.aliq),2),
    round(case when t.liquida=0 then 0 else 100.0*(t.liquida-t.cmv-t.taxas-t.ads-t.fixas-t.varia-t.devol-(t.liquida*t.aliq))/t.liquida end,1)
  from t;
end;
$function$;

CREATE OR REPLACE FUNCTION public.dre_mensal(p_ano integer, p_mes integer, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(receita_bruta numeric, cancelamentos numeric, nao_pagos numeric, receita_liquida numeric, cmv numeric, cmv_pct numeric, lucro_bruto numeric, lucro_bruto_pct numeric, taxas_marketplace numeric, taxas_pct numeric, ads numeric, ads_pct numeric, despesas_fixas numeric, despesas_fixas_pct numeric, despesas_variaveis numeric, despesas_variaveis_pct numeric, devolucoes numeric, devolucoes_pct numeric, resultado_operacional numeric, resultado_operacional_pct numeric, impostos numeric, impostos_pct numeric, lucro_liquido numeric, lucro_liquido_pct numeric)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (public.eh_owner() or public.eh_demo()) then raise exception 'acesso negado'; end if;
  return query select * from public.dre_mensal_vivo(p_ano, p_mes, p_loja_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.dre_mensal_contabil(p_ano integer, p_mes integer, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(receita_bruta numeric, cancelamentos numeric, nao_pagos numeric, estornos_receita numeric, receita_liquida numeric, cmv numeric, cmv_pct numeric, estornos_cmv numeric, lucro_bruto numeric, lucro_bruto_pct numeric, taxas_marketplace numeric, taxas_pct numeric, estornos_taxas numeric, ads numeric, ads_pct numeric, despesas_fixas numeric, despesas_fixas_pct numeric, despesas_variaveis numeric, despesas_variaveis_pct numeric, devolucoes numeric, devolucoes_pct numeric, resultado_operacional numeric, resultado_operacional_pct numeric, impostos numeric, impostos_pct numeric, lucro_liquido numeric, lucro_liquido_pct numeric, fechado boolean, fechado_em timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_mes date := make_date(p_ano, p_mes, 1);
  l record; s jsonb; f timestamptz;
  bruta numeric := 0; canc numeric := 0; npag numeric := 0; liq numeric := 0; c_mv numeric := 0;
  tx numeric := 0; ad numeric := 0; fx numeric := 0; va numeric := 0; dv numeric := 0; imp numeric := 0;
  er numeric := 0; ec numeric := 0; et numeric := 0;
  r_rec numeric; r_cmv numeric; r_tx numeric;
  aliq numeric; todos_fechados boolean := true; ult_fech timestamptz;
  res numeric;
BEGIN
  if not (public.eh_owner() or public.eh_demo()) then RAISE EXCEPTION 'acesso negado'; END IF;
  SELECT coalesce(max(c.aliquota_imposto),0)/100.0 INTO aliq FROM public.config c;

  FOR l IN SELECT id FROM public.lojas WHERE ((p_loja_id IS NULL AND (id <> 999 OR public.eh_demo())) OR id = p_loja_id) AND (id = 999 OR NOT public.eh_demo()) LOOP
    SELECT df.linhas, df.fechado_em INTO s, f FROM public.dre_fechamentos df WHERE df.loja_id = l.id AND df.mes = v_mes;
    IF s IS NULL THEN
      todos_fechados := false;
      SELECT to_jsonb(v) INTO s FROM public.dre_mensal_vivo(p_ano, p_mes, l.id) v;
      WITH ev AS (
        SELECT DISTINCT e.order_sn FROM public.pedidos_status_eventos e
        JOIN public.pedidos p ON p.loja_id = e.loja_id AND p.order_sn = e.order_sn
        WHERE e.loja_id = l.id
          AND (e.ocorrido_em AT TIME ZONE 'America/Sao_Paulo')::date >= v_mes
          AND (e.ocorrido_em AT TIME ZONE 'America/Sao_Paulo')::date < (v_mes + interval '1 month')::date
          AND e.status_para IN ('CANCELLED','TO_RETURN')
          AND coalesce(e.status_de,'') NOT IN ('UNPAID','CANCELLED','TO_RETURN')
          AND p.status IN ('CANCELLED','TO_RETURN')
          AND EXISTS (SELECT 1 FROM public.dre_fechamentos d2 WHERE d2.loja_id = l.id
                AND d2.mes = date_trunc('month', p.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date
                AND d2.mes < v_mes)
      ),
      base AS (
        SELECT p.data_criacao_pedido AS dt, p.comissao AS com, p.taxa_servico AS tsv, p.taxa_transacao AS ttr,
               coalesce((SELECT sum(pi.receita) FROM public.pedido_itens pi WHERE pi.loja_id = l.id AND pi.order_sn = p.order_sn), p.valor_total) AS rec,
               (SELECT coalesce(sum(pic.custo_total),0) FROM public.pedido_itens_custeado pic WHERE pic.loja_id = l.id AND pic.order_sn = p.order_sn) AS cst
        FROM ev JOIN public.pedidos p ON p.loja_id = l.id AND p.order_sn = ev.order_sn
      )
      SELECT coalesce(sum(b.rec),0), coalesce(sum(b.cst),0),
             coalesce(sum(public.taxa_pedido_efetiva(b.dt, b.rec, b.com, b.tsv, b.ttr)),0)
      INTO r_rec, r_cmv, r_tx FROM base b;
      er := er + r_rec; ec := ec + r_cmv; et := et + r_tx;
      imp := imp - r_rec * aliq;
    ELSE
      IF ult_fech IS NULL OR f > ult_fech THEN ult_fech := f; END IF;
    END IF;
    bruta := bruta + coalesce((s->>'receita_bruta')::numeric,0);
    canc := canc + coalesce((s->>'cancelamentos')::numeric,0);
    npag := npag + coalesce((s->>'nao_pagos')::numeric,0);
    liq := liq + coalesce((s->>'receita_liquida')::numeric,0);
    c_mv := c_mv + coalesce((s->>'cmv')::numeric,0);
    tx := tx + coalesce((s->>'taxas_marketplace')::numeric,0);
    ad := ad + coalesce((s->>'ads')::numeric,0);
    fx := fx + coalesce((s->>'despesas_fixas')::numeric,0);
    va := va + coalesce((s->>'despesas_variaveis')::numeric,0);
    dv := dv + coalesce((s->>'devolucoes')::numeric,0);
    imp := imp + coalesce((s->>'impostos')::numeric,0);
    s := NULL; f := NULL;
  END LOOP;

  liq := liq - er; c_mv := c_mv - ec; tx := tx - et;
  res := liq - c_mv - tx - ad - fx - va - dv;

  receita_bruta := round(bruta,2); cancelamentos := round(canc,2); nao_pagos := round(npag,2);
  estornos_receita := round(er,2); receita_liquida := round(liq,2);
  cmv := round(c_mv,2); estornos_cmv := round(ec,2); lucro_bruto := round(liq-c_mv,2);
  taxas_marketplace := round(tx,2); estornos_taxas := round(et,2);
  ads := round(ad,2); despesas_fixas := round(fx,2); despesas_variaveis := round(va,2); devolucoes := round(dv,2);
  resultado_operacional := round(res,2); impostos := round(imp,2); lucro_liquido := round(res-imp,2);
  cmv_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*c_mv/liq,1) END;
  lucro_bruto_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*(liq-c_mv)/liq,1) END;
  taxas_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*tx/liq,1) END;
  ads_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*ad/liq,1) END;
  despesas_fixas_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*fx/liq,1) END;
  despesas_variaveis_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*va/liq,1) END;
  devolucoes_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*dv/liq,1) END;
  resultado_operacional_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*res/liq,1) END;
  impostos_pct := round(aliq*100,1);
  lucro_liquido_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*(res-imp)/liq,1) END;
  fechado := todos_fechados; fechado_em := CASE WHEN todos_fechados THEN ult_fech END;
  RETURN NEXT;
END
$function$;

CREATE OR REPLACE FUNCTION public.pedidos_detalhe_impl(p_de date, p_ate date, p_offset integer DEFAULT 0, p_limite integer DEFAULT 50, p_busca text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_marketplace text DEFAULT NULL::text, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(total_linhas bigint, order_sn text, data_pedido timestamp with time zone, status text, produto text, sku text, imagem_url text, quantidade integer, valor numeric, tarifa numeric, frete_vendedor numeric, custo numeric, imposto numeric, lucro numeric, margem_pct numeric, comprador text, tem_escrow boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with cfg as (
    select coalesce(max(aliquota_imposto), 0) / 100.0 as aliq from public.config
  ),
  lim as (
    select (p_de::timestamp at time zone 'America/Sao_Paulo') as ini_ts,
           ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo') as fim_ts
  ),
  pedidos_filtrados as materialized (
    select p.order_sn, p.data_criacao_pedido, p.status, p.comprador_username,
           (p.comissao is not null
            or (p.data_criacao_pedido at time zone 'America/Sao_Paulo')::date >= date '2026-10-01') as tem_escrow,
           public.taxa_pedido_efetiva(
             p.data_criacao_pedido,
             coalesce((select sum(pi.receita) from public.pedido_itens pi where pi.loja_id = p.loja_id and pi.order_sn = p.order_sn), p.valor_total),
             p.comissao, p.taxa_servico, p.taxa_transacao) as taxa_pedido,
           coalesce(p.frete_real,0) as frete_pedido
    from public.pedidos p, lim l
    where p.data_criacao_pedido >= l.ini_ts and p.data_criacao_pedido < l.fim_ts
      and (p_status is null or p.status = p_status)
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (((p_loja_id is null and (p.loja_id <> 999 or (select public.eh_demo()))) or p.loja_id = p_loja_id) and (p.loja_id = 999 or not (select public.eh_demo())))
      and (
        p_busca is null
        or p.order_sn ilike '%'||p_busca||'%'
        or p.comprador_username ilike '%'||p_busca||'%'
        or exists (
          select 1 from public.pedido_itens pi2
          where pi2.order_sn = p.order_sn
            and (pi2.sku ilike '%'||p_busca||'%' or pi2.produto ilike '%'||p_busca||'%')
        )
      )
  ),
  contagem as (select count(*) as total from pedidos_filtrados),
  pagina as (
    select * from pedidos_filtrados
    order by data_criacao_pedido desc, order_sn
    offset p_offset limit p_limite
  ),
  itens_pagina as (
    select pg.*, pic.produto, pic.sku, pic.item_id, pic.model_id, pic.quantidade,
           pic.receita, pic.custo_total,
           pic.receita / nullif(sum(pic.receita) over (partition by pg.order_sn), 0) as fatia
    from pagina pg
    join public.pedido_itens_custeado pic on pic.order_sn = pg.order_sn
  )
  select
    (select total from contagem)::bigint,
    ip.order_sn, ip.data_criacao_pedido, ip.status, ip.produto, ip.sku,
    pr.imagem_url, ip.quantidade,
    round(ip.receita,2),
    round(ip.taxa_pedido * coalesce(ip.fatia,1),2),
    round(ip.frete_pedido * coalesce(ip.fatia,1),2),
    round(ip.custo_total,2),
    round(ip.receita * (select aliq from cfg),2),
    round(
      ip.receita - (ip.taxa_pedido * coalesce(ip.fatia,1))
      - coalesce(ip.custo_total,0) - ip.receita*(select aliq from cfg), 2),
    case when ip.receita=0 then null else round(100.0*(
      ip.receita - (ip.taxa_pedido * coalesce(ip.fatia,1))
      - coalesce(ip.custo_total,0) - ip.receita*(select aliq from cfg)
    )/ip.receita,1) end,
    ip.comprador_username,
    ip.tem_escrow
  from itens_pagina ip
  left join public.produtos pr on pr.item_id = ip.item_id and pr.model_id = ip.model_id
  order by ip.data_criacao_pedido desc, ip.order_sn;
$function$;

CREATE OR REPLACE FUNCTION public.pedidos_detalhe_totais_impl(p_de date, p_ate date, p_busca text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_marketplace text DEFAULT NULL::text, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(linhas bigint, valor numeric, tarifa numeric, frete_vendedor numeric, custo numeric, imposto numeric, lucro numeric, linhas_estimadas bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with cfg as (
    select coalesce(max(aliquota_imposto), 0) / 100.0 as aliq from public.config
  ),
  lim as (
    select (p_de::timestamp at time zone 'America/Sao_Paulo') as ini_ts,
           ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo') as fim_ts
  ),
  base as (
    select
      pic.receita, pic.custo_total, pic.quantidade, p.status,
      (p.comissao is not null
       or (p.data_criacao_pedido at time zone 'America/Sao_Paulo')::date >= date '2026-10-01') as tem_escrow,
      public.taxa_pedido_efetiva(
        p.data_criacao_pedido,
        coalesce((select sum(pi2.receita) from public.pedido_itens pi2 where pi2.loja_id = p.loja_id and pi2.order_sn = p.order_sn), p.valor_total),
        p.comissao, p.taxa_servico, p.taxa_transacao) as taxa_pedido,
      coalesce(p.frete_real, 0) as frete_pedido,
      pic.receita / nullif(sum(pic.receita) over (partition by pic.order_sn), 0) as fatia
    from public.pedidos p
    join public.pedido_itens_custeado pic on pic.order_sn = p.order_sn
    cross join lim l
    where p.data_criacao_pedido >= l.ini_ts and p.data_criacao_pedido < l.fim_ts
      and (p_status is null or p.status = p_status)
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (((p_loja_id is null and (p.loja_id <> 999 or (select public.eh_demo()))) or p.loja_id = p_loja_id) and (p.loja_id = 999 or not (select public.eh_demo())))
      and (
        p_busca is null
        or p.order_sn ilike '%' || p_busca || '%'
        or pic.sku ilike '%' || p_busca || '%'
        or pic.produto ilike '%' || p_busca || '%'
        or p.comprador_username ilike '%' || p_busca || '%'
      )
  )
  select
    count(*)::bigint,
    round(coalesce(sum(b.receita), 0), 2),
    round(coalesce(sum(b.taxa_pedido * coalesce(b.fatia, 1)), 0), 2),
    round(coalesce(sum(b.frete_pedido * coalesce(b.fatia, 1)), 0), 2),
    round(coalesce(sum(b.custo_total), 0), 2),
    round(coalesce(sum(b.receita * (select aliq from cfg)), 0), 2),
    round(coalesce(sum(
      case when b.status in ('UNPAID','CANCELLED','TO_RETURN') then 0
      else b.receita - (b.taxa_pedido * coalesce(b.fatia,1))
           - coalesce(b.custo_total,0)
           - b.receita * (select aliq from cfg) end
    ), 0), 2),
    count(*) filter (
      where not b.tem_escrow and b.status not in ('UNPAID','CANCELLED','TO_RETURN')
    )::bigint
  from base b;
$function$;

CREATE OR REPLACE FUNCTION public.analise_margem_sku_impl(p_de date, p_ate date, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(item_id bigint, model_id bigint, sku text, produto text, unidades bigint, preco_medio numeric, custo_periodo numeric, custo_atual numeric, liquido_unitario numeric, lucro_unitario numeric, margem_pct numeric, preco_minimo numeric, roas_minimo numeric, situacao text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with itens as (
    select pic.item_id, pic.model_id, pic.quantidade, pic.receita, pic.custo_total, pic.custo_vigente,
           pic.receita / nullif(sum(pic.receita) over (partition by pic.order_sn), 0) as fatia,
           (p.comissao is not null
            or (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date >= date '2026-10-01') as tem_taxa,
           public.taxa_pedido_efetiva(
             p.data_criacao_pedido,
             coalesce((select sum(pi2.receita) from public.pedido_itens pi2 where pi2.loja_id = p.loja_id and pi2.order_sn = p.order_sn), p.valor_total),
             p.comissao, p.taxa_servico, p.taxa_transacao) as taxa_pedido
    from public.pedido_itens_custeado pic
    join public.pedidos p on p.order_sn = pic.order_sn
    where (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date
          between p_de and p_ate
      and pic.status_pedido not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (((p_loja_id is null and (pic.loja_id <> 999 or (select public.eh_demo()))) or pic.loja_id = p_loja_id) and (pic.loja_id = 999 or not (select public.eh_demo())))
  ),
  vendas as (
    select
      item_id,
      model_id,
      sum(quantidade)::bigint as unidades,
      case when sum(quantidade) = 0 then null
           else sum(receita) / sum(quantidade) end as preco_vendido,
      case when sum(quantidade) filter (where custo_vigente is not null) = 0
           then null
           else sum(custo_total) filter (where custo_vigente is not null)
                / sum(quantidade) filter (where custo_vigente is not null)
      end as custo_medio,
      case when sum(quantidade) filter (where tem_taxa) = 0
           then null
           else sum(receita - taxa_pedido * coalesce(fatia,1)) filter (where tem_taxa)
                / sum(quantidade) filter (where tem_taxa)
      end as liquido_medio,
      case when sum(quantidade) = 0 then null
           else sum(receita * 0.80 - 4.50 * coalesce(fatia,1)) / sum(quantidade)
      end as liquido_estimado
    from itens
    group by item_id, model_id
  ),
  calc as (
    select
      p.item_id,
      p.model_id,
      p.sku,
      coalesce(p.produto, '') || case
        when nullif(p.variacao, '') is null then ''
        else ' - ' || p.variacao
      end as produto,
      coalesce(v.unidades, 0)::bigint as unidades,
      coalesce(v.preco_vendido, p.preco_atual) as preco_medio,
      v.custo_medio,
      v.liquido_medio,
      v.liquido_estimado,
      coalesce(atual.custo_unitario, atual_fallback.custo_unitario) as custo_atual
    from public.produtos p
    left join vendas v
      on v.item_id = p.item_id and v.model_id = p.model_id
    left join lateral (
      select pc.custo_unitario
      from public.produto_custos pc
      where pc.item_id = p.item_id
        and pc.model_id = p.model_id
        and pc.vigencia_fim is null
      order by pc.vigencia_inicio desc
      limit 1
    ) atual on true
    left join lateral (
      select pc2.custo_unitario
      from public.produtos pp
      join public.produto_custos pc2
        on pc2.item_id = pp.item_id and pc2.model_id = pp.model_id
      where atual.custo_unitario is null
        and nullif(p.sku, '') is not null
        and pp.sku = p.sku
        and pp.loja_id = (select min(id) from public.lojas where status = 'ativa')
        and pc2.vigencia_fim is null
      order by pc2.vigencia_inicio desc
      limit 1
    ) atual_fallback on true
    where (((p_loja_id is null and (p.loja_id <> 999 or (select public.eh_demo()))) or p.loja_id = p_loja_id) and (p.loja_id = 999 or not (select public.eh_demo())))
  ),
  fim as (
    select c.*,
           coalesce(c.custo_medio, c.custo_atual) as custo_periodo,
           coalesce(c.liquido_medio, c.liquido_estimado, c.preco_medio * 0.80 - 4.50) as liquido_un
    from calc c
  )
  select
    f.item_id, f.model_id, f.sku, f.produto, f.unidades,
    round(f.preco_medio, 2),
    round(f.custo_periodo, 4),
    round(f.custo_atual, 4),
    round(f.liquido_un, 2),
    case when f.custo_periodo is null then null
         else round(f.liquido_un - f.custo_periodo, 2) end,
    case when f.custo_periodo is null or coalesce(f.preco_medio, 0) = 0 then null
         else round(100.0 * (f.liquido_un - f.custo_periodo) / f.preco_medio, 1) end,
    case when f.custo_atual is null then null
         else round((f.custo_atual + 4.50) / 0.80, 2) end,
    case when f.custo_atual is null
           or (f.liquido_un - f.custo_atual) <= 0 then null
         else round(f.preco_medio / (f.liquido_un - f.custo_atual), 2) end,
    case
      when f.custo_periodo is null then 'sem custo'
      when f.liquido_un - f.custo_periodo < 0 then 'prejuizo'
      when 100.0 * (f.liquido_un - f.custo_periodo)
           / nullif(f.preco_medio, 0) < 10 then 'margem baixa'
      else 'ok'
    end
  from fim f
  order by f.unidades desc, f.produto;
$function$;