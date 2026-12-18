import { describe, it, expect } from "vitest";
import { simularPrecificacao, lerNumeroBR, arredondarParaCima, CANAIS_PRECIFICACAO, faixaMargem, compararCanais } from "./precificacao-simulador";

const base = { precoVenda: 100, custo: 30, embalagem: 1, comissaoPct: 20.01, impostoPct: 4.2, adsPct: 5 };

describe("simulador de precificação", () => {
  it("compara Shopee e TikTok nessa ordem usando o mesmo preço e despesas", () => {
    const entrada = { precoVenda: 17.99, custo: 5.7, embalagem: 0.2, impostoPct: 4.2, adsPct: 10 };
    const [shopee, tiktok] = compararCanais(entrada);
    expect(shopee?.canal).toBe("shopee");
    expect(tiktok?.canal).toBe("tiktok");
    expect(shopee?.precoVenda).toBe(17.99);
    expect(tiktok?.precoVenda).toBe(17.99);
    expect(shopee?.lucro).toBeCloseTo(1.435621, 6);
    expect(shopee?.margemPct).toBeCloseTo(7.9801056, 6);
    expect(tiktok?.lucro).toBeCloseTo(3.73642, 6);
    expect(tiktok?.margemPct).toBeCloseTo(20.7694275, 6);
    expect(entrada.custo).toBe(5.7);
  });
  it("comparação não inventa lucro quando falta custo ou preço", () => {
    for (const dados of [{ ...base, custo: null }, { ...base, precoVenda: null }]) {
      expect(compararCanais(dados).every((r) => r.lucro == null && r.margemPct == null)).toBe(true);
    }
  });
  it("TikTok cobra 10% + R$ 4,00 e usa sua taxa fixa em todos os resultados", () => {
    const canal = CANAIS_PRECIFICACAO.tiktok;
    const r = simularPrecificacao({ ...base, comissaoPct: canal.comissaoPct, taxaFixa: canal.taxaFixa });
    expect(r.comissaoETaxa).toBe(14);
    expect(r.lucro).toBeCloseTo(45.8, 6);
    expect(r.precoSemPrejuizo).toBe(43.32);
    expect(r.precoMargemIdeal).toBe(53.2);
  });
  it.each([-5, 0, 0.99])("margem %s abaixo de 1%% fica vermelha", (m) => {
    expect(faixaMargem(m)).toBe("baixa");
  });
  it.each([1, 5, 10])("margem %s entre 1%% e 10%% fica amarela", (m) => {
    expect(faixaMargem(m)).toBe("atencao");
  });
  it.each([10.01, 50, 100])("margem %s a partir de 10,01%% fica verde", (m) => {
    expect(faixaMargem(m)).toBe("boa");
  });
  it("usa a margem exibida sem alterar a precisão dos cálculos", () => {
    expect(faixaMargem(10.004)).toBe("atencao");
    expect(faixaMargem(10.006)).toBe("boa");
    expect(faixaMargem(null)).toBe("neutra");
  });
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
