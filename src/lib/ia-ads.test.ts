import { describe, expect, test } from "bun:test";
import { consultaAdsSchema, usaAdsBrutos } from "./ia-ads";

const entrada = { de: "2026-10-01", ate: "2026-10-18", loja_id: 1, agrupamento: "loja" as const };

describe("Consultas de Ads do DreamAI", () => {
  test("bloqueia soma bruta também com schema e letras maiúsculas", () => {
    expect(usaAdsBrutos("SELECT sum(investimento) FROM PUBLIC.ADS_CAMPANHAS")).toBe(true);
    expect(usaAdsBrutos("SELECT sum(investimento) FROM public.ia_ads_diarios")).toBe(false);
  });
  test("aceita todas as lojas ou uma loja explícita, inclusive demo 999", () => {
    expect(consultaAdsSchema.parse({ ...entrada, loja_id: null }).loja_id).toBeNull();
    expect(consultaAdsSchema.parse({ ...entrada, loja_id: 999 }).loja_id).toBe(999);
    expect(consultaAdsSchema.safeParse({ ...entrada, loja_id: 1.5 }).success).toBe(false);
  });
  test("rejeita datas inexistentes, intervalo invertido e SQL em data", () => {
    expect(consultaAdsSchema.safeParse({ ...entrada, de: "2026-02-30" }).success).toBe(false);
    expect(consultaAdsSchema.safeParse({ ...entrada, de: "2026-10-19" }).success).toBe(false);
    expect(consultaAdsSchema.safeParse({ ...entrada, de: "2026-10-01' OR true --" }).success).toBe(false);
  });
});