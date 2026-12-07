import { describe, expect, it } from "vitest";
import { fatorEstoqueSchema, variacaoVinculadaNoItem } from "./estoque-vinculos";

const kit = { marketplace: "shopee", item_id: 123, model_id: 10 };

describe("vínculos de variações por estoque independente", () => {
  it("bloqueia o mesmo kit repetido no estoque G Bege", () => {
    expect(variacaoVinculadaNoItem([kit], kit)).toBe(true);
  });
  it("permite o kit no G Preto mesmo quando está no G Bege", () => {
    const estoques = { bege: [kit], preto: [] };
    expect(variacaoVinculadaNoItem(estoques.bege, kit)).toBe(true);
    expect(variacaoVinculadaNoItem(estoques.preto, kit)).toBe(false);
  });
  it("permite variação individual e kit no mesmo estoque", () => {
    expect(variacaoVinculadaNoItem([{ ...kit, model_id: 11 }], kit)).toBe(false);
  });
  it("aceita fatores próprios 1 e 2 sem alterar o fator informado", () => {
    expect(fatorEstoqueSchema.parse("1")).toBe(1);
    expect(fatorEstoqueSchema.parse("2")).toBe(2);
  });
  it("rejeita fatores vazios, zero, negativos e não finitos", () => {
    for (const valor of ["", "0", "-1", "NaN", "Infinity"]) {
      expect(fatorEstoqueSchema.safeParse(valor).success).toBe(false);
    }
  });
});