import { expect, it } from "vitest";
import { janela, verificar } from "./renovar";

const hora = Date.parse("2026-12-31T15:00:00-03:00") / 1000;
const ativa = { id: "1", inicio: hora - 54000, fim: hora + 32400 };

it("calcula a virada de ano no horário de Brasília", () => {
  expect(janela(hora).dia).toBe("2027-01-01");
  expect(janela(hora).inicio).toBe(ativa.fim);
});
it("roda às 15h e aceita apenas a janela de recuperação", () => {
  expect(janela(hora - 1).permitida).toBe(false);
  expect(janela(hora).permitida).toBe(true);
  expect(janela(hora + 600).permitida).toBe(true);
  expect(janela(hora + 900).permitida).toBe(false);
});
it("só processa a oferta ativa da regra", () => {
  expect(verificar([ativa], "1", hora)).toBe("livre");
  expect(verificar([ativa], "2", hora)).toBe("inativa");
  expect(verificar([{...ativa, fim:hora}], "1", hora)).toBe("inativa");
});
it("preserva até uma oferta que ocupa só parte de amanhã", () => {
  const outra = {id:"2",inicio:ativa.fim+60,fim:ativa.fim+3600};
  expect(verificar([ativa,outra], "1", hora)).toBe("ocupada");
});

it("permite uma janela extra somente em 24/12 e mantém a rotina normal", () => {
  const t = Date.parse("2026-12-24T13:35:00-03:00") / 1000;
  expect(janela(t - 1).permitida).toBe(false);
  expect(janela(t).permitida).toBe(true);
  expect(janela(t).dia).toBe("2026-12-25");
  expect(janela(t + 300).permitida).toBe(false);
  expect(janela(t + 86400).permitida).toBe(false);
  expect(janela(t + 5100).permitida).toBe(true);
});
