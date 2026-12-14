CREATE OR REPLACE FUNCTION public.dashboard_top_produtos_periodo_impl(p_de date, p_ate date, p_limite integer DEFAULT 10, p_marketplace text DEFAULT NULL::text, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(produto text, sku text, quantidade bigint, receita numeric)
 LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  select max(pi.produto), max(pi.sku), sum(pi.quantidade)::bigint, sum(pi.receita)::numeric
  from public.pedido_itens pi
  where (pi.data_criacao_pedido at time zone 'America/Sao_Paulo')::date between p_de and p_ate
    and pi.status_pedido not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
    and (p_marketplace is null or pi.marketplace = p_marketplace)
    and (((p_loja_id is null and (pi.loja_id <> 999 or (select public.eh_demo()))) or pi.loja_id = p_loja_id) and (pi.loja_id = 999 or not (select public.eh_demo())))
  group by pi.loja_id, pi.item_id, pi.model_id
  order by 3 desc
  limit p_limite;
$function$;