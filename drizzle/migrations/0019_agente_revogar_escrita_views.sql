REVOKE ALL ON public.vw_agente_ads_diario,public.vw_agente_ads_campanha,public.vw_agente_vendas_diario,public.vw_agente_produtos,public.vw_agente_produto_diario FROM service_role;
GRANT SELECT ON public.vw_agente_ads_diario,public.vw_agente_ads_campanha,public.vw_agente_vendas_diario,public.vw_agente_produtos,public.vw_agente_produto_diario TO service_role;
CREATE OR REPLACE VIEW public.vw_agente_ads_diario WITH (security_invoker = true) AS
SELECT a.loja_id,a.dia,round(a.investimento,2) AS investimento,round(a.receita,2) AS receita_ads,
round(a.receita/nullif(a.investimento,0),4) AS roas,round(100*a.investimento/nullif(a.receita,0),4) AS acos,
round(100*a.investimento/nullif(v.faturamento,0),4) AS tacos,a.impressoes,a.cliques,
round(100.0*a.cliques/nullif(a.impressoes,0),4) AS ctr,a.pedidos AS pedidos_ads
FROM public.ia_ads_diarios a LEFT JOIN public.vw_agente_vendas_diario v USING(loja_id,dia) WHERE a.loja_id<>999;
REVOKE ALL ON public.vw_agente_ads_diario FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.vw_agente_ads_diario TO service_role;