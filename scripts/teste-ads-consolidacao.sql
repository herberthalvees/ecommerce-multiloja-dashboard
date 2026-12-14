-- Regression: use the deployed view definition on synthetic rows, never write production data.
WITH ads_campanhas(loja_id,data,campaign_id,item_id,investimento,receita,pedidos,cliques,impressoes) AS (
 VALUES
 (1,'2026-10-01 00:00:00+00'::timestamptz,0,NULL::bigint,100::numeric,500::numeric,5,10,100),
 (1,'2026-10-01 00:00:00+00'::timestamptz,11,101,60,300,3,6,60),
 (1,'2026-10-01 00:00:00+00'::timestamptz,12,102,40,200,2,4,40),
 (2,'2026-10-01 00:00:00+00'::timestamptz,21,201,30,90,1,2,20),
 (2,'2026-10-01 00:00:00+00'::timestamptz,22,NULL,20,60,1,1,10),
 (1,'2026-10-02 00:00:00+00'::timestamptz,0,NULL,0,0,0,0,0),
 (1,'2026-10-02 00:00:00+00'::timestamptz,11,101,99,99,1,1,1),
 (999,'2026-10-01 00:00:00+00'::timestamptz,0,NULL,999,999,9,9,9)
), marcados AS (
 SELECT ac.*, (ac.data AT TIME ZONE 'UTC')::date AS dia,
 bool_or(ac.campaign_id=0 AND ac.item_id IS NULL) OVER(PARTITION BY ac.loja_id,(ac.data AT TIME ZONE 'UTC')::date) tem_total
 FROM ads_campanhas ac
), consolidados AS (
 SELECT loja_id,dia,sum(investimento) investimento,sum(receita) receita,sum(cliques) cliques,sum(impressoes) impressoes
 FROM marcados WHERE (tem_total AND campaign_id=0 AND item_id IS NULL) OR (NOT tem_total AND campaign_id<>0)
 GROUP BY loja_id,dia
)
SELECT
 (SELECT investimento FROM consolidados WHERE loja_id=1 AND dia='2026-10-01')=100 AS total_sem_duplicar,
 (SELECT investimento FROM consolidados WHERE loja_id=2 AND dia='2026-10-01')=50 AS fallback_outra_loja_inclui_sem_produto,
 (SELECT investimento FROM consolidados WHERE loja_id=1 AND dia='2026-10-02')=0 AS total_zero_prevalece,
 (SELECT sum(investimento) FROM consolidados WHERE loja_id<>999)=150 AS demo_isolada,
 (SELECT sum(receita)/sum(investimento) FROM consolidados WHERE loja_id<>999)=650::numeric/150 AS roas_ponderado,
 (SELECT min(dia) FROM consolidados)='2026-10-01'::date AS dia_utc_preservado;