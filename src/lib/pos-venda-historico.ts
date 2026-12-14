export function resumirPedidosContato(pedidos: { status: string | null }[]) {
  return {
    total: pedidos.length,
    validos: pedidos.filter((p) => p.status != null && !["UNPAID", "CANCELLED", "TO_RETURN"].includes(p.status)).length,
    cancelados: pedidos.filter((p) => p.status === "CANCELLED").length,
    naoPagos: pedidos.filter((p) => p.status === "UNPAID").length,
    devolucoes: pedidos.filter((p) => p.status === "TO_RETURN").length,
  };
}