import { describe, expect, it } from "vitest";
import { resumirPedidosContato } from "./pos-venda-historico";

describe("contagem de compras e histórico", () => {
  it("joooohenrique possui cinco pedidos no histórico, quatro válidos e um cancelado", () => {
    expect(resumirPedidosContato([
      { status: "COMPLETED" }, { status: "COMPLETED" }, { status: "COMPLETED" },
      { status: "CANCELLED" }, { status: "COMPLETED" },
    ])).toEqual({ total: 5, validos: 4, cancelados: 1, naoPagos: 0, devolucoes: 0 });
  });
  it("não conta pedidos não pagos ou em devolução como compras válidas", () => {
    expect(resumirPedidosContato([{ status: "UNPAID" }, { status: "TO_RETURN" }]))
      .toEqual({ total: 2, validos: 0, cancelados: 0, naoPagos: 1, devolucoes: 1 });
  });
});