CREATE OR REPLACE FUNCTION public.agente_vendas_diario(p_inicio date, p_fim date)
RETURNS TABLE(loja_id bigint, dia date, faturamento numeric, pedidos bigint, cancelados bigint, ticket_medio numeric, lucro_sem_ads numeric, lucro_com_ads numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH vendas AS (
    SELECT p.loja_id, ((p.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo'))::date AS dia,
      COALESCE(sum(COALESCE(r.receita, p.valor_total)) FILTER (WHERE p.status <> ALL (ARRAY['UNPAID','CANCELLED','TO_RETURN'])), 0) AS faturamento,
      count(*) FILTER (WHERE p.status <> ALL (ARRAY['UNPAID','CANCELLED','TO_RETURN'])) AS pedidos,
      count(*) FILTER (WHERE p.status = 'CANCELLED') AS cancelados,
      COALESCE(sum(taxa_pedido_efetiva(p.data_criacao_pedido, COALESCE(r.receita, p.valor_total), p.comissao, p.taxa_servico, p.taxa_transacao)) FILTER (WHERE p.status <> ALL (ARRAY['UNPAID','CANCELLED','TO_RETURN'])), 0) AS taxas
    FROM pedidos p
    LEFT JOIN LATERAL (SELECT sum(pi.receita) AS receita FROM pedido_itens pi WHERE pi.order_sn = p.order_sn AND pi.loja_id = p.loja_id) r ON true
    WHERE p.loja_id <> 999 AND p.data_criacao_pedido IS NOT NULL
      AND ((p.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo'))::date BETWEEN p_inicio AND p_fim
    GROUP BY 1, 2
  ), custos AS (
    SELECT c.loja_id, ((c.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo'))::date AS dia, COALESCE(sum(c.custo_total), 0) AS custo
    FROM pedido_itens_custeado c
    WHERE c.loja_id <> 999 AND c.status_pedido <> ALL (ARRAY['UNPAID','CANCELLED','TO_RETURN'])
      AND ((c.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo'))::date BETWEEN p_inicio AND p_fim
    GROUP BY 1, 2
  ), ads AS (
    SELECT a.loja_id, a.dia, a.investimento FROM ia_ads_diarios a WHERE a.loja_id <> 999 AND a.dia BETWEEN p_inicio AND p_fim
  ), dias AS (
    SELECT v.loja_id, v.dia FROM vendas v UNION SELECT a.loja_id, a.dia FROM ads a
  ), cfg AS (SELECT COALESCE(max(aliquota_imposto), 0) AS aliquota FROM config)
  SELECT d.loja_id::bigint, d.dia,
    round(COALESCE(v.faturamento, 0), 2), COALESCE(v.pedidos, 0)::bigint, COALESCE(v.cancelados, 0)::bigint,
    round(COALESCE(v.faturamento / NULLIF(v.pedidos, 0), 0), 2),
    round(COALESCE(v.faturamento,0) - COALESCE(v.taxas,0) - COALESCE(c.custo,0) - COALESCE(v.faturamento,0) * cfg.aliquota / 100, 2),
    round(COALESCE(v.faturamento,0) - COALESCE(v.taxas,0) - COALESCE(c.custo,0) - COALESCE(v.faturamento,0) * cfg.aliquota / 100 - COALESCE(a.investimento,0), 2)
  FROM dias d
  LEFT JOIN vendas v ON v.loja_id = d.loja_id AND v.dia = d.dia
  LEFT JOIN custos c ON c.loja_id = d.loja_id AND c.dia = d.dia
  LEFT JOIN ads a ON a.loja_id = d.loja_id AND a.dia = d.dia
  CROSS JOIN cfg
  ORDER BY d.loja_id, d.dia;
$$;
REVOKE ALL ON FUNCTION public.agente_vendas_diario(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agente_vendas_diario(date, date) TO service_role;