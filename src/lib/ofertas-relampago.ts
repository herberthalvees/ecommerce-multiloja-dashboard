import { z } from "zod";

export class FalhaOferta extends Error {}

const envelope = z.object({ error: z.string().nullish() });
const pagina = z.object({
  response: z.object({
    total_count: z.number().optional(),
    flash_sale_list: z
      .array(
        z.object({
          flash_sale_id: z.union([z.number().int().positive().safe(), z.string().regex(/^\d+$/)]),
          start_time: z.number().int().positive(),
          end_time: z.number().int().positive(),
          status: z.number(),
          type: z.number().optional(),
          item_count: z.number().nullish(),
        }),
      )
      .nullish(),
  }),
});

export type Oferta = { id: string; inicio: number; fim: number; produtos: number | null };

export async function listarOfertas(
  buscar: (tipo: 1 | 2, offset: number, limite: number) => Promise<unknown>,
) {
  const ofertas = new Map<string, Oferta>();
  const limite = 100;
  for (const tipo of [1, 2] as const) {
    let offset = 0;
    while (true) {
      const bruto = await buscar(tipo, offset, limite);
      const { error } = envelope.parse(bruto);
      if (error) {
        if (/permission|access_denied|forbidden|scope/i.test(error))
          throw new FalhaOferta("A Shopee recusou a permissão para consultar ofertas.");
        if (/auth|token|sign/i.test(error))
          throw new FalhaOferta("A Shopee recusou a autenticação da consulta.");
        if (/param/i.test(error))
          throw new FalhaOferta("A Shopee rejeitou os parâmetros da consulta.");
        throw new FalhaOferta("A Shopee retornou um erro ao consultar as ofertas.");
      }
      const { response } = pagina.parse(bruto);
      if (response.flash_sale_list == null && response.total_count !== 0)
        throw new FalhaOferta("A resposta da Shopee não trouxe a lista de ofertas.");
      const itens = response.flash_sale_list ?? [];
      for (const item of itens) {
        if (item.status !== 1 || item.type === 3 || item.end_time <= item.start_time) continue;
        const id = String(item.flash_sale_id);
        ofertas.set(id, {
          id,
          inicio: item.start_time,
          fim: item.end_time,
          produtos: item.item_count ?? null,
        });
      }
      offset += itens.length;
      if (response.total_count != null ? offset >= response.total_count : itens.length < limite)
        break;
      if (!itens.length || offset > 10000)
        throw new FalhaOferta("A Shopee retornou uma lista incompleta.");
    }
  }
  const agora = Date.now() / 1000;
  return [...ofertas.values()].filter((o) => o.fim > agora).sort((a, b) => a.inicio - b.inicio);
}

export function paginaFinalizadas(bruto: unknown, offset: number, limite: number) {
  if (envelope.parse(bruto).error) throw new FalhaOferta("Histórico indisponível.");
  const { response } = pagina.parse(bruto);
  if (!response.flash_sale_list && response.total_count !== 0)
    throw new FalhaOferta("Histórico incompleto.");
  const itens = response.flash_sale_list ?? [];
  const proximo = offset + itens.length;
  const mais =
    response.total_count == null ? itens.length >= limite : proximo < response.total_count;
  if (mais && !itens.length) throw new FalhaOferta("Histórico incompleto.");
  const agora = Date.now() / 1000;
  const ofertas: Oferta[] = itens
    .filter((i) => i.status === 1 && i.end_time <= agora && i.end_time > i.start_time)
    .map((i) => ({
      id: String(i.flash_sale_id),
      inicio: i.start_time,
      fim: i.end_time,
      produtos: i.item_count ?? null,
    }));
  return { ofertas, proximo: mais ? proximo : null };
}

export function separarOfertas(atuais: Oferta[], historico: Oferta[], agora: number) {
  const unicas = new Map([...historico, ...atuais].map((o) => [o.id, o]));
  const todas = Array.from(unicas.values());
  const abertas = todas.filter((o) => o.fim > agora).sort((a, b) => a.inicio - b.inicio);
  const finalizadas = todas.filter((o) => o.fim <= agora).sort((a, b) => b.fim - a.fim);
  return {
    Todos: [
      ...abertas.filter((o) => o.inicio > agora),
      ...abertas.filter((o) => o.inicio <= agora),
      ...finalizadas,
    ],
    "Em andamento": abertas.filter((o) => o.inicio <= agora),
    Agendadas: abertas.filter((o) => o.inicio > agora),
    Finalizadas: finalizadas,
  };
}
