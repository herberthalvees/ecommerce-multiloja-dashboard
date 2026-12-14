import { describe, it, expect } from "vitest";
import { precoSugerido, decomporCustos } from "./precificacao-calculo";

describe("precificação", () => {
  it("preço = (custo + lucro + 4,50 + 0,20) / 0,758", () => {
    expect(precoSugerido(10, 5)).toBeCloseTo(19.7 / 0.758, 6);
  });
  it("no preço mínimo o lucro é zero", () => {
    const p = precoSugerido(20, 0);
    expect(decomporCustos(p, 20).lucro).toBeCloseTo(0, 6);
  });
  it("R$100 com custo R$30: 20 Shopee + 4,20 imposto + 4,50 + 0,20", () => {
    const d = decomporCustos(100, 30);
    expect(d.custoTotal).toBeCloseTo(58.9, 6);
    expect(d.lucro).toBeCloseTo(41.1, 6);
  });
});

import { decomporCustos as dc2 } from "./precificacao-calculo";
import { test as t2, expect as e2 } from "vitest";
t2("abaixo de R$8 a taxa fixa é 50% do preço", () => {
  e2(dc2(5.89, 0.15).taxaFixa).toBeCloseTo(2.945, 3);
  e2(dc2(10, 1).taxaFixa).toBe(4.5);
});
