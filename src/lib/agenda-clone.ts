import { addDays, eachDayOfInterval, endOfMonth, format, parseISO } from "date-fns";
import { diaBrasilia, type Faixa } from "./clonar";

export const chaveDia = (d: Date) => format(d, "yyyy-MM-dd");
export function atalho(hoje: Date, tipo: 0 | 7 | 30 | "mes") {
  const start = tipo === 7 || tipo === 30 ? addDays(hoje, 1) : hoje;
  const end = tipo === "mes" ? endOfMonth(hoje) : addDays(hoje, tipo);
  return eachDayOfInterval({ start, end }).map(chaveDia);
}
export function periodo(a: string, b: string) {
  const [inicio, fim] = [a, b].sort();
  return eachDayOfInterval({ start: parseISO(inicio), end: parseISO(fim) }).map(chaveDia);
}
export function mesmoHorario(f: Faixa, origem: { inicio: number; fim: number }) {
  return (
    f.start_time % 86400 === origem.inicio % 86400 &&
    Math.abs(f.end_time - f.start_time - (origem.fim - origem.inicio)) <= 1
  );
}
const relogio = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
export function horario(f: Faixa) {
  const fim = f.end_time % 60 === 59 ? f.end_time + 1 : f.end_time;
  return (
    relogio.format(f.start_time * 1000) +
    " – " +
    relogio.format(fim * 1000) +
    (diaBrasilia(f.start_time) !== diaBrasilia(fim) ? " (+1)" : "")
  );
}
export function sobreposicao(faixas: Faixa[]) {
  const ordem = faixas.slice().sort((a, b) => a.start_time - b.start_time);
  return ordem.some((f, i) => i > 0 && ordem[i - 1].end_time > f.start_time);
}
