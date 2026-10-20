-- Somente SELECT: verificações de segurança executáveis depois de cada mudança.
-- Todas as linhas devem retornar passou=true.
WITH views AS (
 SELECT c.oid,c.relname,c.reloptions
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname IN
 ('vw_agente_ads_diario','vw_agente_ads_campanha','vw_agente_vendas_diario','vw_agente_produtos','vw_agente_produto_diario')
)
SELECT 'cinco_views' AS regra,count(*)=5 AS passou FROM views
UNION ALL SELECT 'anon_bloqueado',count(*)=5 AND bool_and(NOT has_table_privilege('anon',oid,'SELECT')) FROM views
UNION ALL SELECT 'authenticated_bloqueado',count(*)=5 AND bool_and(NOT has_table_privilege('authenticated',oid,'SELECT')) FROM views
UNION ALL SELECT 'service_apenas_select',count(*)=5 AND bool_and(has_table_privilege('service_role',oid,'SELECT') AND NOT has_table_privilege('service_role',oid,'INSERT,UPDATE,DELETE')) FROM views
UNION ALL SELECT 'security_invoker',count(*)=5 AND bool_and('security_invoker=true'=ANY(reloptions)) FROM views
UNION ALL SELECT 'sem_colunas_pessoais_ou_segredos',NOT EXISTS (
 SELECT 1 FROM information_schema.columns
 WHERE table_schema='public' AND table_name IN (SELECT relname FROM views)
 AND column_name ~* '(token|secret|partner|comprador|username|endereco|telefone|cpf|order_sn|payload)'
)
UNION ALL SELECT 'sem_demo',NOT EXISTS (
 SELECT loja_id FROM public.vw_agente_ads_diario WHERE loja_id=999
 UNION ALL SELECT loja_id FROM public.vw_agente_ads_campanha WHERE loja_id=999
 UNION ALL SELECT loja_id FROM public.vw_agente_vendas_diario WHERE loja_id=999
 UNION ALL SELECT loja_id FROM public.vw_agente_produtos WHERE loja_id=999
 UNION ALL SELECT loja_id FROM public.vw_agente_produto_diario WHERE loja_id=999
);