DO $mig$
DECLARE
  d text;
  sub_p text := 'coalesce((select sum(pi.receita) from public.pedido_itens pi where pi.loja_id = p.loja_id and pi.order_sn = p.order_sn), p.valor_total) as valor_total';
  sub_u text := 'coalesce((select sum(pi.receita) from public.pedido_itens pi where pi.loja_id = pedidos.loja_id and pi.order_sn = pedidos.order_sn), pedidos.valor_total)';
BEGIN
  d := pg_get_functiondef('public.dashboard_kpis_periodo_impl'::regproc);
  EXECUTE replace(d, 'select p.valor_total,', 'select ' || sub_p || ',');
  d := pg_get_functiondef('public.dashboard_kpis_parcial_impl'::regproc);
  EXECUTE replace(d, 'select p.valor_total,', 'select ' || sub_p || ',');
  d := pg_get_functiondef('public.dre_mensal'::regproc);
  EXECUTE replace(d, 'select p.status, p.valor_total,', 'select p.status, ' || sub_p || ',');
  d := pg_get_functiondef('public.dashboard_serie_periodo_impl'::regproc);
  EXECUTE replace(d, 'sum(valor_total) filter', 'sum(' || sub_u || ') filter');
  d := pg_get_functiondef('public.dashboard_serie_horaria_impl'::regproc);
  EXECUTE replace(d, 'sum(valor_total) filter', 'sum(' || sub_u || ') filter');
END
$mig$;