CREATE OR REPLACE VIEW public.vw_agente_vendas_diario WITH (security_invoker = true) AS
WITH receita_itens AS (
 SELECT loja_id, order_sn, sum(receita) AS receita FROM public.pedido_itens WHERE loja_id <> 999 GROUP BY loja_id, order_sn
), vendas AS (
 SELECT p.loja_id, (p.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date AS dia,
 coalesce(sum(coalesce(r.receita,p.valor_total)) FILTER (WHERE p.status NOT IN ('UNPAID','CANCELLED','TO_RETURN')),0) AS faturamento,
 count(*) FILTER (WHERE p.status NOT IN ('UNPAID','CANCELLED','TO_RETURN')) AS pedidos,
 count(*) FILTER (WHERE p.status='CANCELLED') AS cancelados,
 coalesce(sum(public.taxa_pedido_efetiva(p.data_criacao_pedido,coalesce(r.receita,p.valor_total),p.comissao,p.taxa_servico,p.taxa_transacao)) FILTER (WHERE p.status NOT IN ('UNPAID','CANCELLED','TO_RETURN')),0) AS taxas
 FROM public.pedidos p LEFT JOIN receita_itens r USING(loja_id,order_sn)
 WHERE p.loja_id <> 999 AND p.data_criacao_pedido IS NOT NULL GROUP BY p.loja_id, (p.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date
), custos AS (
 SELECT loja_id,(data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date AS dia,coalesce(sum(custo_total),0) AS custo
 FROM public.pedido_itens_custeado WHERE loja_id <> 999 AND status_pedido NOT IN ('UNPAID','CANCELLED','TO_RETURN') GROUP BY loja_id,(data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date
), dias AS (
 SELECT loja_id,dia FROM vendas UNION SELECT loja_id,dia FROM public.ia_ads_diarios WHERE loja_id <> 999
), cfg AS (SELECT coalesce(max(aliquota_imposto),0) AS aliquota FROM public.config)
SELECT d.loja_id,d.dia,round(coalesce(v.faturamento,0),2) AS faturamento,coalesce(v.pedidos,0)::bigint AS pedidos,coalesce(v.cancelados,0)::bigint AS cancelados,
 round(coalesce(v.faturamento/nullif(v.pedidos,0),0),2) AS ticket_medio,
 round(coalesce(v.faturamento,0)-coalesce(v.taxas,0)-coalesce(c.custo,0)-coalesce(v.faturamento,0)*cfg.aliquota/100,2) AS lucro_sem_ads,
 round(coalesce(v.faturamento,0)-coalesce(v.taxas,0)-coalesce(c.custo,0)-coalesce(v.faturamento,0)*cfg.aliquota/100-coalesce(a.investimento,0),2) AS lucro_com_ads
FROM dias d LEFT JOIN vendas v USING(loja_id,dia) LEFT JOIN custos c USING(loja_id,dia) LEFT JOIN public.ia_ads_diarios a USING(loja_id,dia) CROSS JOIN cfg;
REVOKE ALL ON public.vw_agente_vendas_diario FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.vw_agente_vendas_diario TO service_role;

CREATE OR REPLACE VIEW public.vw_agente_ads_diario WITH (security_invoker = true) AS
SELECT a.loja_id,a.dia,a.investimento,a.receita AS receita_ads,
 round(a.receita/nullif(a.investimento,0),4) AS roas,round(100*a.investimento/nullif(a.receita,0),4) AS acos,
 round(100*a.investimento/nullif(v.faturamento,0),4) AS tacos,a.impressoes,a.cliques,
 round(100.0*a.cliques/nullif(a.impressoes,0),4) AS ctr,a.pedidos AS pedidos_ads
FROM public.ia_ads_diarios a LEFT JOIN public.vw_agente_vendas_diario v USING(loja_id,dia) WHERE a.loja_id<>999;
REVOKE ALL ON public.vw_agente_ads_diario FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.vw_agente_ads_diario TO service_role;

CREATE OR REPLACE VIEW public.vw_agente_ads_campanha WITH (security_invoker = true) AS
WITH campanhas AS (
 SELECT loja_id,(data AT TIME ZONE 'UTC')::date AS dia,campaign_id,
 (array_agg(nome ORDER BY data DESC,id DESC) FILTER (WHERE nome IS NOT NULL))[1] AS nome,
 (array_agg(status ORDER BY data DESC,id DESC) FILTER (WHERE status IS NOT NULL))[1] AS status,
 sum(coalesce(investimento,0)) AS investimento,sum(coalesce(receita,0)) AS receita,
 sum(coalesce(impressoes,0))::bigint AS impressoes,sum(coalesce(cliques,0))::bigint AS cliques,sum(coalesce(pedidos,0))::bigint AS conversoes
 FROM public.ads_campanhas WHERE campaign_id<>0 AND loja_id<>999 GROUP BY loja_id,(data AT TIME ZONE 'UTC')::date,campaign_id
)
SELECT loja_id,dia,campaign_id,nome,status,NULL::numeric AS orcamento_diario,investimento,receita,
 round(receita/nullif(investimento,0),4) AS roas,round(100*investimento/nullif(receita,0),4) AS acos,
 impressoes,cliques,round(100.0*cliques/nullif(impressoes,0),4) AS ctr,conversoes FROM campanhas;
REVOKE ALL ON public.vw_agente_ads_campanha FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.vw_agente_ads_campanha TO service_role;

CREATE OR REPLACE VIEW public.vw_agente_produtos WITH (security_invoker = true) AS
WITH atuais AS (
 SELECT p.loja_id,p.item_id,p.model_id,p.produto,p.sku,p.preco_atual AS preco_venda,p.estoque_disponivel AS estoque,
 coalesce(c.custo_unitario,cf.custo_unitario) AS custo_vigente_hoje
 FROM public.produtos p
 LEFT JOIN LATERAL (
 SELECT pc.custo_unitario FROM public.produto_custos pc
 WHERE pc.loja_id=p.loja_id AND pc.item_id=p.item_id AND pc.model_id=p.model_id
 AND pc.vigencia_inicio <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
 AND coalesce(pc.vigencia_fim,date '9999-12-31') >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
 ORDER BY pc.vigencia_inicio DESC,pc.id DESC LIMIT 1
 ) c ON true
 LEFT JOIN LATERAL (
 SELECT pc.custo_unitario FROM public.produtos pp JOIN public.produto_custos pc ON pc.loja_id=pp.loja_id AND pc.item_id=pp.item_id AND pc.model_id=pp.model_id
 WHERE c.custo_unitario IS NULL AND nullif(p.sku,'') IS NOT NULL AND pp.sku=p.sku
 AND pp.loja_id=(SELECT min(id) FROM public.lojas WHERE status='ativa' AND id<>999)
 AND pc.vigencia_inicio <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
 AND coalesce(pc.vigencia_fim,date '9999-12-31') >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
 ORDER BY pc.vigencia_inicio DESC,pc.id DESC LIMIT 1
 ) cf ON true WHERE p.loja_id<>999
)
SELECT loja_id,item_id,model_id,produto,sku,preco_venda,custo_vigente_hoje,
 round(100*(preco_venda*0.80-4.50-custo_vigente_hoje)/nullif(preco_venda,0),4) AS margem,
 CASE WHEN preco_venda*0.80-4.50-custo_vigente_hoje>0 THEN round(preco_venda/(preco_venda*0.80-4.50-custo_vigente_hoje),4) END AS roas_minimo,
 NULL::numeric AS roas_alvo,estoque FROM atuais;
REVOKE ALL ON public.vw_agente_produtos FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.vw_agente_produtos TO service_role;

CREATE OR REPLACE VIEW public.vw_agente_produto_diario WITH (security_invoker = true) AS
WITH receita_pedido AS (SELECT loja_id,order_sn,sum(receita) AS receita FROM public.pedido_itens WHERE loja_id<>999 GROUP BY loja_id,order_sn),
 itens AS (
 SELECT pi.loja_id,(pi.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date AS dia,pi.item_id,pi.model_id,pi.produto,pi.sku,pi.quantidade,pi.receita,pi.custo_vigente,pi.custo_total,
 public.taxa_pedido_efetiva(p.data_criacao_pedido,coalesce(r.receita,p.valor_total),p.comissao,p.taxa_servico,p.taxa_transacao)*coalesce(pi.receita/nullif(r.receita,0),0) AS taxas
 FROM public.pedido_itens_custeado pi JOIN public.pedidos p ON p.loja_id=pi.loja_id AND p.order_sn=pi.order_sn
 LEFT JOIN receita_pedido r ON r.loja_id=pi.loja_id AND r.order_sn=pi.order_sn
 WHERE pi.loja_id<>999 AND pi.status_pedido NOT IN ('UNPAID','CANCELLED','TO_RETURN') AND pi.data_criacao_pedido IS NOT NULL
), cfg AS (SELECT coalesce(max(aliquota_imposto),0) AS aliquota FROM public.config)
SELECT loja_id,dia,item_id,model_id,max(produto) AS produto,max(sku) AS sku,sum(quantidade)::bigint AS unidades_vendidas,round(coalesce(sum(receita),0),2) AS faturamento,
 round(sum(custo_total) FILTER (WHERE custo_vigente IS NOT NULL)/nullif(sum(quantidade) FILTER (WHERE custo_vigente IS NOT NULL),0),4) AS custo_vigente_data,
 CASE WHEN count(*) FILTER (WHERE custo_vigente IS NULL)=0 THEN round(sum(receita-taxas-custo_total-receita*cfg.aliquota/100),2) END AS lucro
FROM itens CROSS JOIN cfg GROUP BY loja_id,dia,item_id,model_id;
REVOKE ALL ON public.vw_agente_produto_diario FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.vw_agente_produto_diario TO service_role;
COMMENT ON VIEW public.vw_agente_vendas_diario IS 'Dashboard diario BRT, taxas reais, custo e imposto; sem despesas DRE; demo excluida.';
COMMENT ON VIEW public.vw_agente_ads_diario IS 'Ads dia UTC conforme painel; total da loja preferido mesmo zero; ACOS TACOS CTR percentuais; divisao por zero retorna NULL.';
COMMENT ON VIEW public.vw_agente_ads_campanha IS 'Campanhas sem total da loja; orcamento NULL pois nao sincronizado; metricas ponderadas; dia UTC.';
COMMENT ON VIEW public.vw_agente_produtos IS 'Preco atual e custo vigente hoje BRT; estimativa de precificacao 20%+4.50; ROAS alvo NULL pois nao configurado; fallback custo SKU loja principal.';
COMMENT ON VIEW public.vw_agente_produto_diario IS 'Produto SKU por dia BRT; custo medio ponderado vigente na venda; lucro com taxas reais rateadas e imposto, sem Ads; NULL quando falta custo.';