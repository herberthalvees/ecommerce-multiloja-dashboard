import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { consultaAdsSchema, usaAdsBrutos } from "./ia-ads";

const entrada = { de: "2026-10-01", ate: "2026-10-18", loja_id: 1, agrupamento: "loja" as const };

describe("Consultas de Ads do DreamAI", () => {
  test("bloqueia soma bruta também com schema e letras maiúsculas", () => {
    assert.equal(usaAdsBrutos("SELECT sum(investimento) FROM PUBLIC.ADS_CAMPANHAS"), true);
    assert.equal(usaAdsBrutos("SELECT sum(investimento) FROM public.ia_ads_diarios"), false);
  });
  test("aceita todas as lojas ou uma loja explícita, inclusive demo 999", () => {
    assert.equal(consultaAdsSchema.parse({ ...entrada, loja_id: null }).loja_id, null);
    assert.equal(consultaAdsSchema.parse({ ...entrada, loja_id: 999 }).loja_id, 999);
    assert.equal(consultaAdsSchema.safeParse({ ...entrada, loja_id: 1.5 }).success, false);
  });
  test("rejeita datas inexistentes, intervalo invertido e SQL em data", () => {
    assert.equal(consultaAdsSchema.safeParse({ ...entrada, de: "2026-02-30" }).success, false);
    assert.equal(consultaAdsSchema.safeParse({ ...entrada, de: "2026-10-19" }).success, false);
    assert.equal(consultaAdsSchema.safeParse({ ...entrada, de: "2026-10-01' OR true --" }).success, false);
  });
});