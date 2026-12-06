export type ProdutoEstoqueBase = {
  item_id: number;
  model_id: number;
  marketplace: string;
  loja_id: number;
  produto: string | null;
  variacao: string | null;
  sku: string | null;
  imagem_url: string | null;
};

export type GrupoProdutoEstoque = {
  chave: string;
  item_id: number;
  marketplace: string;
  loja_id: number;
  produto: string;
  imagem_url: string | null;
  variacoes: ProdutoEstoqueBase[];
};

/** Agrupa todas as variações do mesmo anúncio em um único estoque físico. */
export function agruparProdutosEstoque(
  produtos: ProdutoEstoqueBase[],
): GrupoProdutoEstoque[] {
  const grupos = new Map<string, GrupoProdutoEstoque>();

  for (const produto of produtos) {
    const chave = `${produto.marketplace}:${produto.item_id}`;
    const grupo = grupos.get(chave);
    if (grupo) {
      if (!grupo.variacoes.some((v) => v.model_id === produto.model_id)) {
        grupo.variacoes.push(produto);
      }
      continue;
    }

    grupos.set(chave, {
      chave,
      item_id: produto.item_id,
      marketplace: produto.marketplace,
      loja_id: produto.loja_id,
      produto: produto.produto ?? `Item ${produto.item_id}`,
      imagem_url: produto.imagem_url,
      variacoes: [produto],
    });
  }

  return [...grupos.values()].map((grupo) => ({
    ...grupo,
    variacoes: [...grupo.variacoes].sort((a, b) => a.model_id - b.model_id),
  }));
}

export function converterCaixasParaUnidades(
  caixas: number,
  unidadesPorCaixa: number,
): number {
  if (!Number.isFinite(caixas) || caixas < 0) {
    throw new Error("Informe uma quantidade de caixas válida");
  }
  if (!Number.isFinite(unidadesPorCaixa) || unidadesPorCaixa <= 0) {
    throw new Error("Informe quantas unidades vêm em cada caixa");
  }
  return caixas * unidadesPorCaixa;
}

/** Valoriza uma única vez o saldo físico; custo do kit é dividido pelo fator. */
export function calcularValorEstoque(
  quantidade: number,
  custos: Array<{ custo: number | null; fator: number }>,
): number | null {
  const unitarios = custos
    .filter((c) => c.custo != null && Number.isFinite(c.custo) && c.custo >= 0 && c.fator > 0)
    .map((c) => Number(c.custo) / c.fator);
  const unitario = unitarios[0];
  if (unitario == null || unitarios.some((c) => Math.abs(c - unitario) > 0.01)) return null;
  return quantidade * unitario;
}

/** Mantém títulos curtos; usa SKU quando o nome é longo no celular. */
export function rotuloCompactoEstoque(
  nome: string,
  descricao: string | null,
  skus: Array<string | null>,
): string {
  const titulo = nome.trim();
  if (titulo && titulo.length <= 32) return titulo;
  const sku = skus.find((valor) => valor?.trim())?.trim();
  if (sku) return sku;

  const skuDaDescricao = descricao?.match(/^\s*SKU\s+(.+?)\s*$/i)?.[1]?.trim();
  return skuDaDescricao || nome;
}
