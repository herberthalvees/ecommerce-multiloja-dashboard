CREATE OR REPLACE FUNCTION public.agente_ads_diario(p_inicio date, p_fim date)
RETURNS TABLE(loja_id bigint, dia date, investimento numeric, receita_ads numeric, roas numeric, acos numeric, tacos numeric, impressoes bigint, cliques bigint, ctr numeric, pedidos_ads bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT a.loja_id::bigint, a.dia,
    round(a.investimento, 2), round(a.receita, 2),
    round(a.receita / NULLIF(a.investimento, 0), 4),
    round(100 * a.investimento / NULLIF(a.receita, 0), 4),
    round(100 * a.investimento / NULLIF(v.faturamento, 0), 4),
    a.impressoes::bigint, a.cliques::bigint,
    round(100.0 * a.cliques / NULLIF(a.impressoes, 0), 4),
    a.pedidos::bigint
  FROM ia_ads_diarios a
  LEFT JOIN public.agente_vendas_diario(p_inicio, p_fim) v ON v.loja_id = a.loja_id AND v.dia = a.dia
  WHERE a.loja_id <> 999 AND a.dia BETWEEN p_inicio AND p_fim
  ORDER BY a.loja_id, a.dia
$$;
REVOKE ALL ON FUNCTION public.agente_ads_diario(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agente_ads_diario(date, date) TO service_role;