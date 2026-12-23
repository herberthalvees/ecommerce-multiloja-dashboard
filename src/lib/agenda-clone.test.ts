import { it, expect } from "vitest";
import { parseISO } from "date-fns";
import { atalho, periodo, mesmoHorario, horario, sobreposicao } from "./agenda-clone";
const hoje = parseISO("2026-12-22");
const t = Date.parse("2026-12-24T03:00:00Z") / 1000;
const f = { timeslot_id: 1, start_time: t, end_time: t + 86399 };
it("inclui os extremos e aceita seleção inversa", () =>
  expect(periodo("2027-01-01", "2026-12-30")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]));
it("seleciona hoje e somente o restante do mês", () => {
  expect(atalho(hoje, 0)).toEqual(["2026-12-22"]);
  expect(atalho(hoje, "mes")).toHaveLength(10);
});
it("seleciona sete ou trinta dias futuros", () => {
  expect(atalho(hoje, 7)).toHaveLength(7);
  expect(atalho(hoje, 30).at(-1)).toBe("2027-01-21");
});
it("mostra a virada de dia", () => expect(horario(f)).toBe("00:00:00 – 00:00:00 (+1)"));
it("aceita duração equivalente e rejeita troca de hora", () => {
  expect(mesmoHorario(f, { inicio: t - 86400, fim: t })).toBe(true);
  expect(mesmoHorario(f, { inicio: t - 86400 + 3600, fim: t })).toBe(false);
});
it("impede sobreposição sem bloquear horários adjacentes", () => {
  expect(sobreposicao([f, f])).toBe(true);
  expect(sobreposicao([f, { ...f, start_time: t + 86400, end_time: t + 172800 }])).toBe(false);
});
