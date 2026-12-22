-- Executar como consulta somente leitura. Todas as linhas devem retornar passou = true.
WITH casos(mes, loja_id, esperado) AS (VALUES
  (DATE '2026-12-01', 1::bigint, 732.30::numeric),
  (DATE '2027-01-01', 1::bigint, 0::numeric),
  (DATE '2026-11-01', 1::bigint, 0::numeric),
  (DATE '2026-12-01', 2::bigint, 0::numeric)
)
SELECT c.mes, c.loja_id,
  coalesce(sum(d.valor),0) = c.esperado AS passou
FROM casos c LEFT JOIN public.despesas_fixas d
  ON d.loja_id=c.loja_id AND d.ativa
  AND d.descricao='Frete Transportadoras'
  AND (d.competencia IS NULL OR d.competencia=c.mes)
GROUP BY c.mes,c.loja_id,c.esperado ORDER BY c.mes,c.loja_id;
