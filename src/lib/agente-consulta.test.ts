import { describe, expect, it, vi } from "vitest";
import { catalogoAgente, parametrosAgente, responderAgente } from "./agente-consulta";

const url = (q: string) => new URL(`https://example.invalid/api/public/consulta-agente?${q}`);
describe("consulta somente leitura agente", () => {
  it("aceita apenas cinco views e catalogo", () => {
    expect(Object.keys(catalogoAgente)).toHaveLength(5);
    expect(() => parametrosAgente(url("view=pedidos"))).toThrow();
  });
  it("limite padrão 500", () => expect(parametrosAgente(url("view=vw_agente_produtos")).limite).toBe(500));
  it("limite máximo 2000", () => {
    expect(parametrosAgente(url("view=vw_agente_produtos&limite=2000")).limite).toBe(2000);
    expect(() => parametrosAgente(url("view=vw_agente_produtos&limite=2001"))).toThrow();
    expect(() => parametrosAgente(url("view=vw_agente_produtos&limite=0"))).toThrow();
  });
  it("intervalo máximo 180 dias inclusivos", () => {
    expect(parametrosAgente(url("view=vw_agente_ads_diario&data_inicio=2026-01-01&data_fim=2026-06-29")).fim).toBe("2026-06-29");
    expect(() => parametrosAgente(url("view=vw_agente_ads_diario&data_inicio=2026-01-01&data_fim=2026-06-30"))).toThrow();
  });
  it("exige datas reais YYYY-MM-DD e ordem crescente", () => {
    for (const [inicio, fim] of [["2026-02-30", "2026-03-01"], ["2026-2-01", "2026-03-01"], ["2026-03-02", "2026-03-01"]]) {
      expect(() => parametrosAgente(url(`view=vw_agente_vendas_diario&data_inicio=${inicio}&data_fim=${fim}`))).toThrow();
    }
  });
  it("view sem data ignora parâmetros de datas", () => expect(parametrosAgente(url("view=vw_agente_produtos&data_inicio=invalida&data_fim=invalida")).view).toBe("vw_agente_produtos"));
  it("retorna 401 e nunca consulta banco sem header correto", async () => {
    const ler = vi.fn();
    const expected = crypto.randomUUID();
    for (const header of [undefined, crypto.randomUUID()]) {
      const request = new Request(url("view=catalogo"), { headers: header ? { "x-agent-secret": header } : {} });
      expect((await responderAgente(request, expected, ler)).status).toBe(401);
    }
    expect(ler).not.toHaveBeenCalled();
  });
  it("sem segredo configurado nega acesso", async () => expect((await responderAgente(new Request(url("view=catalogo")), undefined, vi.fn())).status).toBe(401));
  it("catalogo autenticado não consulta o banco", async () => {
    const ler = vi.fn(); const expected = crypto.randomUUID();
    const r = await responderAgente(new Request(url("view=catalogo"), { headers: { "x-agent-secret": expected } }), expected, ler);
    expect((await r.json()).views).toHaveLength(5); expect(ler).not.toHaveBeenCalled();
  });
  it("view inválida retorna 400 antes do banco", async () => {
    const expected = crypto.randomUUID(); const ler = vi.fn();
    expect((await responderAgente(new Request(url("view=shopee_connection"), { headers: { "x-agent-secret": expected } }), expected, ler)).status).toBe(400);
    expect(ler).not.toHaveBeenCalled();
  });
  it("lista colunas e linhas e remove campos não permitidos", async () => {
    const expected = crypto.randomUUID();
    const r = await responderAgente(new Request(url("view=vw_agente_produtos"), { headers: { "x-agent-secret": expected } }), expected, async () => [{ loja_id: 1, preco_venda: 100, comprador: "REMOVER", access_token: "REMOVER" }]);
    const body = await r.json(); expect(body.linhas[0].preco_venda).toBe(100);
    expect(body.linhas[0]).not.toHaveProperty("comprador"); expect(body.linhas[0]).not.toHaveProperty("access_token");
    expect(body.colunas).toEqual(Object.keys(catalogoAgente.vw_agente_produtos.colunas));
  });
});