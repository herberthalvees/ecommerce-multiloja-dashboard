CREATE TABLE public.ads_campanha_config_hist (
 loja_id bigint NOT NULL,
 dia date NOT NULL,
 campaign_id bigint NOT NULL,
 nome text,
 status text,
 metodo_lance text,
 roas_alvo numeric,
 orcamento_tipo text,
 orcamento_valor numeric,
 item_ids bigint[] NOT NULL DEFAULT '{}',
 coletado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (loja_id, dia, campaign_id)
);
GRANT ALL ON public.ads_campanha_config_hist TO service_role;
ALTER TABLE public.ads_campanha_config_hist ENABLE ROW LEVEL SECURITY;

CREATE VIEW public.vw_agente_ads_config WITH (security_invoker = true) AS
SELECT loja_id,dia,campaign_id,nome,status,metodo_lance,roas_alvo,orcamento_tipo,orcamento_valor,item_ids,coletado_em
FROM public.ads_campanha_config_hist WHERE loja_id<>999;
REVOKE ALL ON public.vw_agente_ads_config FROM PUBLIC,anon,authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.vw_agente_ads_config FROM service_role;
GRANT SELECT ON public.vw_agente_ads_config TO service_role;

CREATE VIEW public.vw_agente_ads_mudancas WITH (security_invoker = true) AS
WITH h AS (
 SELECT *, lag(dia) OVER w AS dia_anterior, lag(roas_alvo) OVER w AS roas_alvo_anterior, lag(status) OVER w AS status_anterior,
 lag(orcamento_tipo) OVER w AS orcamento_tipo_anterior, lag(orcamento_valor) OVER w AS orcamento_valor_anterior
 FROM public.ads_campanha_config_hist WHERE loja_id<>999
 WINDOW w AS (PARTITION BY loja_id,campaign_id ORDER BY dia)
)
SELECT loja_id,dia,dia_anterior,campaign_id,nome,
 roas_alvo IS DISTINCT FROM roas_alvo_anterior AS mudou_roas_alvo, roas_alvo_anterior, roas_alvo AS roas_alvo_novo,
 status IS DISTINCT FROM status_anterior AS mudou_status, status_anterior, status AS status_novo,
 (orcamento_valor IS DISTINCT FROM orcamento_valor_anterior OR orcamento_tipo IS DISTINCT FROM orcamento_tipo_anterior) AS mudou_orcamento,
 orcamento_tipo_anterior, orcamento_tipo AS orcamento_tipo_novo, orcamento_valor_anterior, orcamento_valor AS orcamento_valor_novo
FROM h WHERE dia_anterior IS NOT NULL AND (roas_alvo IS DISTINCT FROM roas_alvo_anterior OR status IS DISTINCT FROM status_anterior
 OR orcamento_valor IS DISTINCT FROM orcamento_valor_anterior OR orcamento_tipo IS DISTINCT FROM orcamento_tipo_anterior);
REVOKE ALL ON public.vw_agente_ads_mudancas FROM PUBLIC,anon,authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.vw_agente_ads_mudancas FROM service_role;
GRANT SELECT ON public.vw_agente_ads_mudancas TO service_role;