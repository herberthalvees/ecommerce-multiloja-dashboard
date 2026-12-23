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

type Oferta = { id: string; inicio: number; fim: number; produtos: number | null };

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
