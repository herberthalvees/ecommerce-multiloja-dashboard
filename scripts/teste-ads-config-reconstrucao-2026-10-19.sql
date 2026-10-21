-- Somente leitura. Cada linha deve retornar passou=true.
WITH antigos(campaign_id,roas_alvo) AS (
 VALUES (98240066::bigint,15::numeric),(108587844,15),(116255745,15),
 (110964746,10),(106189237,12),(95318934,20),(108587842,18),
 (116564180,13),(97325125,13),(111037314,13),(113870287,13),(116257322,10)
), esperado AS (
 SELECT h.campaign_id,
 to_jsonb(h)-'dia'-'roas_alvo'-'coletado_em' AS campos,
 CASE WHEN h.status='ongoing' AND a.campaign_id IS NOT NULL THEN a.roas_alvo ELSE h.roas_alvo END AS roas_alvo
 FROM public.ads_campanha_config_hist h LEFT JOIN antigos a USING(campaign_id)
 WHERE h.loja_id=1 AND h.dia='2026-10-20'
), assinaturas(loja_id,dia,assinatura) AS (
 VALUES (1,DATE '2026-10-20','21b76ca29ba099bd27798ac5f94bf776'),
 (1,DATE '2026-10-21','b26fdfd896886b0082a1f4a7845342e5'),
 (2,DATE '2026-10-21','53d4453906193f104886971396d97ca2')
)
SELECT 'roas_'||a.campaign_id AS regra,
 count(h.campaign_id)=1 AND bool_and(h.roas_alvo=a.roas_alvo AND h.status='ongoing') AS passou
FROM antigos a LEFT JOIN public.ads_campanha_config_hist h
 ON h.loja_id=1 AND h.dia='2026-10-19' AND h.campaign_id=a.campaign_id
GROUP BY a.campaign_id,a.roas_alvo
UNION ALL
SELECT 'copia_completa_42',count(*)=42 AND bool_and(
 e.campos=to_jsonb(h)-'dia'-'roas_alvo'-'coletado_em'
 AND h.roas_alvo IS NOT DISTINCT FROM e.roas_alvo
 AND h.coletado_em=TIMESTAMPTZ '2026-10-19T23:50:00-03:00')
FROM esperado e FULL JOIN (
 SELECT * FROM public.ads_campanha_config_hist WHERE loja_id=1 AND dia='2026-10-19'
) h USING(campaign_id)
UNION ALL
SELECT 'preservado_'||a.loja_id||'_'||a.dia,
 (SELECT md5(string_agg(to_jsonb(h)::text,'|' ORDER BY campaign_id))
 FROM public.ads_campanha_config_hist h WHERE h.loja_id=a.loja_id AND h.dia=a.dia)=a.assinatura
FROM assinaturas a;