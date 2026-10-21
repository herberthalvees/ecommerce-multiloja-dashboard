CREATE OR REPLACE FUNCTION public.produtos_com_ads(p_de date, p_ate date, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(item_id bigint, produto text, investimento numeric, receita_ads numeric, cliques bigint, impressoes bigint, ctr numeric, roas numeric)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not (public.eh_owner() or public.eh_demo()) then raise exception 'acesso negado'; end if;
  return query
  with ag as (
    select ac.item_id as iid, max(ac.nome) as nome,
      coalesce(sum(ac.investimento), 0) as inv, coalesce(sum(ac.receita), 0) as rec,
      coalesce(sum(ac.cliques), 0)::bigint as cli, coalesce(sum(ac.impressoes), 0)::bigint as imp
    from public.ads_campanhas ac
    -- ads "data" guarda o dia de Brasília da Shopee às 00:00Z
    where (ac.data at time zone 'UTC')::date between p_de and p_ate
      and ac.item_id is not null and ac.item_id <> 0
      and (((p_loja_id is null and (ac.loja_id <> 999 or (select public.eh_demo()))) or ac.loja_id = p_loja_id) and (ac.loja_id = 999 or not (select public.eh_demo())))
    group by ac.item_id
  )
  select ag.iid,
    coalesce((select max(pr.produto) from public.produtos pr where pr.item_id = ag.iid), ag.nome, 'Item ' || ag.iid::text),
    ag.inv, ag.rec, ag.cli, ag.imp,
    case when ag.imp = 0 then 0 else round(100.0 * ag.cli / ag.imp, 2) end,
    case when ag.inv = 0 then 0 else round(ag.rec / ag.inv, 2) end
  from ag order by ag.inv desc;
end;
$function$;