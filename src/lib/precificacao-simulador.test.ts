import { describe, it, expect } from "vitest";
import { simularPrecificacao, lerNumeroBR, arredondarParaCima } from "./precificacao-simulador";

const base = { precoVenda: 100, custo: 30, embalagem: 1, comissaoPct: 20.01, impostoPct: 4.2, adsPct: 5 };

describe("simulador de precificação", () => {
  it("lucro = preço − comissão − R$ 4,50 − imposto − embalagem − custo − Ads", () => {
    const r = simularPrecificacao(base);
    expect(r.comissao).toBeCloseTo(20.01, 6);
    expect(r.comissaoETaxa).toBeCloseTo(24.51, 6);
    expect(r.imposto).toBeCloseTo(4.2, 6);
    expect(r.ads).toBeCloseTo(5, 6);
    expect(r.lucro).toBeCloseTo(35.29, 6);
    expect(r.margemPct).toBeCloseTo(35.29, 6);
  });
  it("sem prejuízo = (custo + embalagem + 4,50) / (1 − comissão − imposto − Ads), arredondado para cima", () => {
    expect(simularPrecificacao(base).precoSemPrejuizo).toBe(50.15);
  });
  it("margem ideal desconta mais 15% no denominador", () => {
    expect(simularPrecificacao(base).precoMargemIdeal).toBe(63.64);
  });
  it("no preço sem prejuízo o lucro não é negativo", () => {
    const r = simularPrecificacao({ ...base, precoVenda: 50.15 });
    expect(r.lucro!).toBeGreaterThanOrEqual(0);
    expect(r.lucro!).toBeLessThan(0.01);
  });
  it("não calcula preço mínimo com denominador zero ou negativo", () => {
    const r = simularPrecificacao({ ...base, comissaoPct: 60, impostoPct: 30, adsPct: 10 });
    expect(r.precoSemPrejuizo).toBeNull();
    expect(r.precoMargemIdeal).toBeNull();
    expect(simularPrecificacao({ ...base, adsPct: 65 }).precoMargemIdeal).toBeNull();
  });
  it("sem custo ou sem preço não mostra lucro", () => {
    expect(simularPrecificacao({ ...base, custo: null }).lucro).toBeNull();
    expect(simularPrecificacao({ ...base, precoVenda: null }).lucro).toBeNull();
    expect(simularPrecificacao({ ...base, precoVenda: null }).precoSemPrejuizo).toBe(50.15);
  });
  it("embalagem e Ads vazios contam como zero", () => {
    const r = simularPrecificacao({ ...base, embalagem: null, adsPct: null });
    expect(r.lucro).toBeCloseTo(41.29, 6);
  });
  it("lê números no formato brasileiro e arredonda para cima", () => {
    expect(lerNumeroBR("1.500,50")).toBe(1500.5);
    expect(lerNumeroBR("20,01")).toBe(20.01);
    expect(lerNumeroBR("")).toBeNull();
    expect(lerNumeroBR("abc")).toBeNull();
    expect(arredondarParaCima(50.1)).toBe(50.1);
    expect(arredondarParaCima(50.141)).toBe(50.15);
  });
});
