import { describe, expect, it } from "vitest";
import { apresentarMovimentoEstoque } from "./estoque-historico";

describe("apresentarMovimentoEstoque", () => {
  it("mostra a baixa de 2 unidades de uma venda como saída de 2", () => {
    expect(apresentarMovimentoEstoque(-2)).toEqual({ direcao: "saida", quantidade: 2 });
  });

  it("mostra a devolução de 2 unidades de um cancelamento como entrada de 2", () => {
    expect(apresentarMovimentoEstoque(2)).toEqual({ direcao: "entrada", quantidade: 2 });
  });
});
