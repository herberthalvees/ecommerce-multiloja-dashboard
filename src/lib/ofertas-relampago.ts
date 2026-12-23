import { z } from "zod";

const pagina = z.object({
  error: z.string().optional().nullable(),
  response: z.object({
    total_count: z.number().optional(),
    flash_sale_list: z.array(
      z.object({
        flash_sale_id: z.union([z.number().int().positive().safe(), z.string().regex(/^\d+$/)]),
        start_time: z.number().int().positive(),
        end_time: z.number().int().positive(),
        status: z.number(),
        type: z.number().optional(),
        item_count: z.number().nullish(),
      }),
    ),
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
      const { error, response } = pagina.parse(await buscar(tipo, offset, limite));
      if (error) throw new Error("Consulta recusada");
      const itens = response.flash_sale_list;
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
      if (!itens.length || offset > 10000) throw new Error("Paginação incompleta");
    }
  }
  const agora = Date.now() / 1000;
  return [...ofertas.values()].filter((o) => o.fim > agora).sort((a, b) => a.inicio - b.inicio);
}
