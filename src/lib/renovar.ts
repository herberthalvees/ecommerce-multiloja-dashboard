import { diaBrasilia } from "./clonar";

export type OfertaDia = { id: string; inicio: number; fim: number };

export function janela(agora: number) {
  const hoje = diaBrasilia(agora);
  const meiaNoite = Date.parse(hoje + "T00:00:00-03:00") / 1000;
  const inicio = meiaNoite + 86400;
  const teste = Date.parse("2026-12-24T13:35:00-03:00") / 1000;
  const diaria = meiaNoite + 15 * 3600;
  return {
    permitida: (agora >= diaria && agora < diaria + 900) || (agora >= teste && agora < teste + 300),
    dia: diaBrasilia(inicio), inicio, fim: inicio + 86400,
  };
}

export function verificar(ofertas: OfertaDia[], origem: string, agora: number) {
  const j = janela(agora);
  if (!j.permitida || !ofertas.some(o => o.id === origem && o.inicio <= agora && agora < o.fim))
    return "inativa";
  if (ofertas.some(o => o.inicio < j.fim && o.fim > j.inicio)) return "ocupada";
  return "livre";
}
