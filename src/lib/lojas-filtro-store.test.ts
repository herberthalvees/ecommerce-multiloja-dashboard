import { describe, expect, it } from "vitest";
import { filtroLojaParaCapsulas } from "./lojas-filtro-store";

describe("cápsulas do filtro de lojas", () => {
  const lojas = [1, 2];

  it("mantém todas marcadas quando as duas estão selecionadas", () => {
    expect(filtroLojaParaCapsulas([1, 2], lojas, 1)).toBeNull();
  });

  it("usa somente a loja que continuar marcada", () => {
    expect(filtroLojaParaCapsulas([2], lojas, null)).toBe(2);
    expect(filtroLojaParaCapsulas([1], lojas, null)).toBe(1);
  });

  it("não permite deixar o painel sem nenhuma loja", () => {
    expect(filtroLojaParaCapsulas([], lojas, 2)).toBe(2);
    expect(filtroLojaParaCapsulas([], lojas, null)).toBeNull();
  });

  it("ignora a cápsula visual de uma plataforma sem loja conectada", () => {
    expect(filtroLojaParaCapsulas([1, Number.NaN], lojas, null)).toBe(1);
  });
});
