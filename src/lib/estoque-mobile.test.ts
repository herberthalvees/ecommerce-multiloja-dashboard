import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deveAtualizarAoConectar, ehEstoqueMobile } from "./estoque-mobile";

describe("acesso exclusivo ao estoque", () => {
  it("só usa o acesso exclusivo em estoque-mobile e seu login", () => {
    expect(ehEstoqueMobile("/estoque-mobile")).toBe(true);
    expect(ehEstoqueMobile("/estoque-mobile/login")).toBe(true);
    expect(ehEstoqueMobile("/estoque")).toBe(false);
    expect(ehEstoqueMobile("/dashboard")).toBe(false);
    expect(ehEstoqueMobile("/estoque-mobile-outro")).toBe(false);
  });
  it("instala com URL e escopo exclusivos sem mudar o aplicativo principal", () => {
    const mobile = JSON.parse(readFileSync("public/estoque-mobile.webmanifest", "utf8"));
    const principal = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
    expect(mobile.start_url).toBe("/estoque-mobile");
    expect(mobile.scope).toBe("/estoque-mobile");
    expect(mobile.display).toBe("standalone");
    expect(principal.start_url).toBe("/");
  });
});

describe("atualização privada do estoque", () => {
  it("reconsulta ao reconectar para recuperar alterações perdidas", () => {
    expect(deveAtualizarAoConectar(true, 19_999, false, 20_000)).toBe(true);
  });
  it("não repete uma consulta recém-feita na primeira conexão", () => {
    expect(deveAtualizarAoConectar(false, 15_000, false, 20_000)).toBe(false);
  });
  it("recupera dados antigos na primeira conexão sem duplicar uma consulta em andamento", () => {
    expect(deveAtualizarAoConectar(false, 5_000, false, 20_000)).toBe(true);
    expect(deveAtualizarAoConectar(false, 5_000, true, 20_000)).toBe(false);
  });
});