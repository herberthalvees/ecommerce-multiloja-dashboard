import { z } from "zod";

export const resumoPainelSchema = z.object({
  de: z.string().describe("Data inicial AAAA-MM-DD, inclusive"),
  ate: z.string().describe("Data final AAAA-MM-DD, inclusive"),
  loja_id: z
    .number()
    .nullable()
    .describe("ID da loja ou null para todas as lojas reais; respeite a loja selecionada"),
  visao: z
    .enum(["vendas", "produtos", "dre"])
    .describe(
      "Vendas: KPIs e top 10; produtos: margens por SKU; dre: DRE contábil de um único mês",
    ),
});

export function parametrosResumo(
  input: z.infer<typeof resumoPainelSchema>,
  demo: boolean,
  lojaSelecionada: number | null,
) {
  const data = resumoPainelSchema.parse(input);
  for (const valor of [data.de, data.ate]) {
    const d = new Date(`${valor}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
      !Number.isFinite(d.getTime()) ||
      d.toISOString().slice(0, 10) !== valor
    )
      throw new Error("Data inválida");
  }
  if (data.de > data.ate) throw new Error("Período inválido");
  const loja = demo ? 999 : (lojaSelecionada ?? data.loja_id);
  if (loja !== null && (!Number.isSafeInteger(loja) || loja <= 0 || (!demo && loja === 999)))
    throw new Error("Loja inválida");
  if (data.visao === "dre" && data.de.slice(0, 7) !== data.ate.slice(0, 7))
    throw new Error("Consulte cada mês da DRE separadamente");
  return { ...data, loja_id: loja };
}
