import { z } from "zod";

const id = z.number().int().positive().safe();
const valores = z.object({
  item_id: id,
  original_price: z.number().nonnegative().nullish(),
  input_promotion_price: z.number().nonnegative().nullish(),
  campaign_stock: z.number().int().nonnegative().nullish(),
  status: z.number().nullish(),
});
const item = valores.extend({ item_name: z.string().nullish(), image: z.string().nullish() });
const modelo = valores.extend({ model_id: id, model_name: z.string().nullish() });
const pagina = z.object({
  error: z.string().nullish(),
  response: z.object({
    total_count: z.number().int().nonnegative().nullish(),
    item_info: z.array(item).nullish(),
    models: z.array(modelo).nullish(),
  }),
});

export async function lerItens(buscar: (offset: number, limite: number) => Promise<unknown>) {
  const itens = new Map<number, z.infer<typeof item>>();
  const modelos = new Map<number, Map<number, z.infer<typeof modelo>>>();
  const limite = 100;
  let offset = 0;
  while (true) {
    const { error, response } = pagina.parse(await buscar(offset, limite));
    if (error || (!response.item_info && response.total_count !== 0))
      throw new Error("Resposta inválida");
    const lote = response.item_info ?? [];
    for (const i of lote) itens.set(i.item_id, i);
    for (const m of response.models ?? []) {
      const grupo = modelos.get(m.item_id) ?? new Map<number, z.infer<typeof modelo>>();
      grupo.set(m.model_id, m);
      modelos.set(m.item_id, grupo);
    }
    offset += lote.length;
    if (response.total_count == null ? lote.length < limite : itens.size >= response.total_count)
      break;
    if (!lote.length || offset > 1000) throw new Error("Consulta incompleta");
  }
  return Array.from(itens.values(), (i) => ({
    ...i,
    modelos: Array.from(modelos.get(i.item_id)?.values() ?? []),
  }));
}

type Produto = {
  item_id: number;
  model_id: number;
  sku: string | null;
  imagem_url: string | null;
  variacao: string | null;
  produto: string | null;
};

export function detalharItens(itens: Awaited<ReturnType<typeof lerItens>>, catalogo: Produto[]) {
  const porModelo = new Map(catalogo.map((p) => [p.item_id + ":" + p.model_id, p]));
  return itens.map((i) => {
    const linhas = i.modelos.length ? i.modelos : [{ ...i, model_id: 0, model_name: null }];
    const cadastro = catalogo.find((p) => p.item_id === i.item_id);
    const imagem = i.image?.startsWith("https://")
      ? i.image
      : cadastro?.imagem_url ||
        (i.image && /^[a-zA-Z0-9_-]+$/.test(i.image)
          ? `https://down-br.img.susercontent.com/file/${i.image}`
          : null);
    return {
      id: i.item_id,
      nome: i.item_name || cadastro?.produto || "Produto " + i.item_id,
      imagem: imagem?.startsWith("https://") ? imagem : null,
      variacoes: linhas.map((m) => {
        const p = porModelo.get(i.item_id + ":" + m.model_id);
        const original = m.original_price ?? null;
        const preco = m.input_promotion_price ?? null;
        return {
          id: m.model_id,
          nome:
            m.model_name || p?.variacao || (m.model_id ? "Variação " + m.model_id : "Sem variação"),
          sku: p?.sku || null,
          original,
          preco,
          quantidade: m.campaign_stock ?? null,
          desconto:
            original && preco != null && preco <= original ? (1 - preco / original) * 100 : null,
          inativa: m.model_id !== 0 && m.status != null && m.status !== 1,
        };
      }),
    };
  });
}
