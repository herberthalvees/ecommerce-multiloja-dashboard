import { z } from "zod";

export class FalhaItens extends Error {}

const numero = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .transform(Number),
  ])
  .pipe(z.number().finite().nonnegative());
const inteiro = numero.pipe(z.number().int().safe());
const id = inteiro.pipe(z.number().positive());
const valores = z.object({
  item_id: id,
  original_price: numero.nullish(),
  input_promotion_price: numero.nullish(),
  campaign_stock: inteiro.nullish(),
  status: inteiro.nullish(),
  purchase_limit: inteiro.nullish(),
});
const item = valores.extend({ item_name: z.string().nullish(), image: z.string().nullish() });
const modelo = valores.extend({ model_id: inteiro, model_name: z.string().nullish() });
const envelope = z.object({ error: z.string().nullish() });
const pagina = z.object({
  response: z.object({
    total_count: inteiro.nullish(),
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
    const bruto = await buscar(offset, limite);
    const { error } = envelope.parse(bruto);
    if (error) {
      if (/permission|access_denied|forbidden|scope/i.test(error))
        throw new FalhaItens("A Shopee negou acesso aos produtos desta oferta.");
      if (/auth|token|sign/i.test(error))
        throw new FalhaItens("A Shopee recusou a autenticação da consulta de produtos.");
      if (/param/i.test(error))
        throw new FalhaItens("A Shopee rejeitou os parâmetros da consulta de produtos.");
      throw new FalhaItens("A Shopee recusou a consulta dos produtos da oferta.");
    }
    const { response } = pagina.parse(bruto);
    if (!response.item_info && response.total_count !== 0)
      throw new FalhaItens("A Shopee não retornou a lista de produtos.");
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
    if (!lote.length || offset > 1000)
      throw new FalhaItens("A lista de produtos da oferta veio incompleta.");
  }
  return Array.from(itens.values(), (i) => {
    const grupo = modelos.get(i.item_id);
    const simples = grupo?.get(0);
    return {
      ...i,
      purchase_limit: simples?.purchase_limit ?? i.purchase_limit,
      status: i.status === 1 ? (simples?.status ?? i.status) : i.status,
      original_price: simples?.original_price ?? i.original_price,
      input_promotion_price: simples?.input_promotion_price ?? i.input_promotion_price,
      campaign_stock: simples?.campaign_stock ?? i.campaign_stock,
      modelos: Array.from(grupo?.values() ?? []).filter((m) => m.model_id !== 0),
    };
  });
}

type Produto = {
  estoque_disponivel?: number | null;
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
          ativa: i.status === 1 && m.status === 1,
          estoque: p?.estoque_disponivel ?? null,
          quantidade: m.campaign_stock ?? null,
          desconto:
            original && preco != null && preco <= original ? (1 - preco / original) * 100 : null,
          inativa: m.model_id !== 0 && m.status != null && m.status !== 1,
        };
      }),
    };
  });
}
