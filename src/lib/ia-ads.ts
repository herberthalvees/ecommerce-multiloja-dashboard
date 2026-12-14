import { z } from "zod";

const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, "Data inválida");

export const consultaAdsSchema = z.object({
  de: dataISO.describe("Data inicial AAAA-MM-DD, inclusive"),
  ate: dataISO.describe("Data final AAAA-MM-DD, inclusive"),
  loja_id: z.number().int().positive().safe().nullable().describe("ID da loja, ou null para todas as lojas reais"),
  agrupamento: z.enum(["loja", "dia", "produto"]).describe("Total por loja, por dia e loja, ou campanhas por produto e loja"),
}).refine((v) => v.de <= v.ate, "Data inicial maior que a final");

export function sqlAdsSeguro(input: z.infer<typeof consultaAdsSchema>) {
  const data = consultaAdsSchema.parse(input);
  const produto = data.agrupamento === "produto";
  const grupos = produto ? "loja_id, item_id" : data.agrupamento === "dia" ? "loja_id, dia" : "loja_id";
  const filtro = data.loja_id === null ? "loja_id <> 999" : `loja_id = ${data.loja_id}`;
  return `SELECT ${grupos}, sum(investimento) investimento, sum(receita) receita,
    sum(pedidos) pedidos, sum(cliques) cliques, sum(impressoes) impressoes,
    round(sum(receita) / nullif(sum(investimento), 0), 2) roas,
    round(100.0 * sum(cliques) / nullif(sum(impressoes), 0), 2) ctr
    FROM public.${produto ? "ia_ads_produtos" : "ia_ads_diarios"}
    WHERE dia BETWEEN '${data.de}' AND '${data.ate}' AND ${filtro}
    GROUP BY ${grupos} ORDER BY ${grupos}`;
}

export function usaAdsBrutos(sql: string) {
  return /\bads_campanhas\b/i.test(sql);
}