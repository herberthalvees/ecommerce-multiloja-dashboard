CREATE OR REPLACE FUNCTION public.dashboard_produtos_variacoes(p_de date, p_ate date, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(loja_id bigint, item_id bigint, model_id bigint, produto text, variacao text, sku text, imagem_url text, pedidos bigint, unidades bigint, receita numeric, custo numeric, taxas numeric, imposto numeric, ads_investimento numeric, ads_receita numeric)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
      coalesce(public.taxa_pedido_efetiva(p.data_criacao_pedido, t.rec, p.comissao, p.taxa_servico, p.taxa_transacao),0) taxa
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
    select ap.loja_id, ap.item_id, sum(ap.investimento)::numeric inv, sum(ap.receita)::numeric rec, max(ap.nome) nome
    from public.ads_campanhas ap
    where ap.campaign_id <> 0 and ap.item_id is not null
      and (ap.data at time zone 'UTC')::date between p_de and p_ate
      and (((p_loja_id is null and (ap.loja_id <> 999 or public.eh_demo())) or ap.loja_id = p_loja_id)
           and (ap.loja_id = 999 or not public.eh_demo()))
    group by 1,2
  )
  select v.loja_id, v.item_id, v.model_id, v.produto, pr.variacao, v.sku, pr.imagem_url,
    v.pedidos, v.unidades, v.receita, v.custo, round(v.taxas,2), round(v.receita * (select aliq from cfg) / 100, 2),
    coalesce(a.inv,0), coalesce(a.rec,0)
  from v
  left join lateral (select p.variacao, p.imagem_url from public.produtos p
     where p.loja_id = v.loja_id and p.item_id = v.item_id and p.model_id = v.model_id limit 1) pr on true
  left join a on a.loja_id = v.loja_id and a.item_id = v.item_id
  union all
  select a.loja_id, a.item_id, 0::bigint, coalesce(pr.produto, a.nome, a.item_id::text), null::text, pr.sku, pr.imagem_url,
    0::bigint, 0::bigint, 0::numeric, 0::numeric, 0::numeric, 0::numeric, a.inv, a.rec
  from a
  left join lateral (select p.produto, p.sku, p.imagem_url from public.produtos p
     where p.loja_id = a.loja_id and p.item_id = a.item_id limit 1) pr on true
  where a.inv > 0 and not exists (select 1 from v where v.loja_id = a.loja_id and v.item_id = a.item_id);
end; $function$;