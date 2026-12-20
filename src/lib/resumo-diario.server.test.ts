import { describe, expect, it } from "vitest";
import { diaAnterior, montarMensagemResumo, nomeLojaResumo } from "./resumo-diario.server";

const kpis = {
  lucro_com_ads: 1174.64,
  lucro_com_ads_pct: 10.7,
  faturamento: 10936.2,
  pedidos_validos: 293,
  ads_investimento: 1077.05,
};

describe("resumo simples no WhatsApp", () => {
  it("segue a ordem e o formato solicitados, usando lucro após Ads", () => {
    expect(montarMensagemResumo({ dataRef: "2026-12-19", kpis, lucroAnterior: 1018.77 })).toBe(
      "📊 *DREAM ICE | 19/12 — Sábado*\n📅 Sábado, 19/12\n\n🟢 *Lucro líquido: R$ 1.174,64*\n\n📈 Margem: 10,7%\n🚀 +15,3% em relação a ontem\n\n💰 Faturamento: R$ 10.936,20\n📦 Pedidos: 293\n📢 Ads: R$ 1.077,05",
    );
  });

  it("mostra a queda de lucro sem inventar crescimento", () => {
    const mensagem = montarMensagemResumo({ dataRef: "2026-12-20", kpis: { ...kpis, lucro_com_ads: -100 }, lucroAnterior: 100 });
    expect(mensagem).toContain("🔴 *Lucro líquido: R$ -100,00*");
    expect(mensagem).toContain("📉 -200,0% em relação a ontem");
  });

  it.each([null, 0, -100])("não inventa percentual sem base válida: %s", (lucroAnterior) => {
    const mensagem = montarMensagemResumo({ dataRef: "2026-12-20", kpis, lucroAnterior });
    expect(mensagem).toContain("Comparação com ontem indisponível");
    expect(mensagem).not.toContain("Infinity");
  });

  it("mantém a identificação da loja e distingue hoje parcial de ontem completo", () => {
    const mensagem = montarMensagemResumo({ dataRef: "2026-12-20", kpis, lucroAnterior: 1000, nomeLoja: nomeLojaResumo("Loja principal"), parcial: true, hora: "18:50" });
    expect(mensagem).toContain("DREAM ICE | 20/12 — Domingo");
    expect(mensagem).toContain("+17,5% em relação a ontem (dia completo)");
    expect(mensagem).toContain("_Dados parciais do dia em andamento — às 18:50_");
  });

  it.each([
    ["Loja principal", "DREAM ICE"],
    ["Loja gostyle!", "gostyle!"],
  ])("identifica %s só pelo nome %s, sem misturar os títulos", (nome, esperado) => {
    const mensagem = montarMensagemResumo({ dataRef: "2026-12-19", kpis, lucroAnterior: 1018.77, nomeLoja: nomeLojaResumo(nome) });
    expect(mensagem.split("\n").slice(0, 2)).toEqual([
      `📊 *${esperado} | 19/12 — Sábado*`,
      "📅 Sábado, 19/12",
    ]);
    expect(mensagem).not.toContain("Loja principal");
    expect(mensagem).not.toContain("Loja gostyle!");
  });

  it("consulta o dia anterior mesmo na virada do mês e ano", () => {
    expect(diaAnterior("2027-01-01")).toBe("2026-12-31");
    expect(diaAnterior("2026-12-01")).toBe("2026-11-30");
  });
});