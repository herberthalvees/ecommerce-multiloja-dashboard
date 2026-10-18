CREATE OR REPLACE VIEW public.ia_ads_diarios WITH (security_invoker = true) AS
WITH marcados AS (
 SELECT ac.*, (ac.data AT TIME ZONE 'UTC')::date AS dia,
 bool_or(ac.campaign_id = 0 AND ac.item_id IS NULL) OVER (PARTITION BY ac.loja_id, (ac.data AT TIME ZONE 'UTC')::date) AS tem_total
 FROM public.ads_campanhas ac
)
SELECT loja_id, dia, sum(coalesce(investimento,0)) AS investimento, sum(coalesce(receita,0)) AS receita,
 sum(coalesce(pedidos,0))::bigint AS pedidos, sum(coalesce(cliques,0))::bigint AS cliques, sum(coalesce(impressoes,0))::bigint AS impressoes
FROM marcados WHERE (tem_total AND campaign_id = 0 AND item_id IS NULL) OR (NOT tem_total AND campaign_id <> 0)
GROUP BY loja_id, dia;
GRANT SELECT ON public.ia_ads_diarios TO authenticated, service_role;
CREATE OR REPLACE VIEW public.ia_ads_produtos WITH (security_invoker = true) AS
SELECT loja_id, (data AT TIME ZONE 'UTC')::date AS dia, campaign_id, item_id, nome, status, investimento, receita, pedidos, cliques, impressoes
FROM public.ads_campanhas WHERE campaign_id <> 0;
GRANT SELECT ON public.ia_ads_produtos TO authenticated, service_role;
COMMENT ON VIEW public.ia_ads_diarios IS 'Ads consolidados por loja e dia UTC: total da loja preferido, campanhas apenas na ausencia do total; nunca somar com ia_ads_produtos.';
COMMENT ON VIEW public.ia_ads_produtos IS 'Detalhamento de campanhas, sem total da loja. Nao somar com ia_ads_diarios.';
CREATE OR REPLACE FUNCTION public.ads_totais_periodo(p_de date, p_ate date, p_loja_id bigint DEFAULT NULL::bigint)
RETURNS TABLE(investimento numeric, receita numeric, pedidos bigint, cliques bigint, impressoes bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO public AS $function$
SELECT coalesce(sum(a.investimento),0)::numeric, coalesce(sum(a.receita),0)::numeric,
coalesce(sum(a.pedidos),0)::bigint, coalesce(sum(a.cliques),0)::bigint, coalesce(sum(a.impressoes),0)::bigint
FROM public.ia_ads_diarios a WHERE a.dia BETWEEN p_de AND p_ate
AND (((p_loja_id IS NULL AND (a.loja_id <> 999 OR (SELECT public.eh_demo()))) OR a.loja_id = p_loja_id) AND (a.loja_id = 999 OR NOT (SELECT public.eh_demo())));
$function$;