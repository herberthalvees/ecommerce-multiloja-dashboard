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

export function validarEntradaEstoque(itemId: string, quantidade: number): string | null {
  if (!itemId) return "Selecione um SKU";
  if (!Number.isFinite(quantidade) || quantidade <= 0) return "Informe uma quantidade maior que zero";
  return null;
}

/** A referência capturada no cadastro nunca é substituída por um novo título. */
export function resolverSkuReferenciaEstoque(
  nome: string,
  descricao: string | null,
  skuReferencia?: string | null,
): string | null {
  const referenciaFixa = skuReferencia?.trim();
  if (referenciaFixa) return referenciaFixa;
  const skuDaDescricao = descricao?.match(/^\s*SKU\s+(.+?)\s*$/i)?.[1]?.trim();
  return skuDaDescricao || nome.trim() || null;
}

/** Ordena uma cópia para que qualquer saldo atualizado reposicione o item pelo ID fixo. */
export function ordenarEstoquePorSaldo<T extends { id: string; saldo: number }>(itens: T[]): T[] {
  return [...itens].sort((a, b) => a.saldo - b.saldo || a.id.localeCompare(b.id));
}

/** Valoriza uma única vez o saldo físico; custo do kit é dividido pelo fator. */
export function fatorDoSku(sku: string | null): number {
  const unidades = sku?.trim().match(/-(\d+)UN$/i)?.[1];
  return unidades && Number(unidades) > 0 ? Number(unidades) : 1;
}

export function custosPorProdutoEstoque(
  produtos: ProdutoEstoqueBase[],
  custos: Array<{ loja_id: number; item_id: number; model_id: number; custo_unitario: number | null }>,
  lojaPrincipal: number | null,
): Map<string, number | null> {
  const chave = (p: { loja_id: number; item_id: number; model_id: number }) => `${p.loja_id}:${p.item_id}:${p.model_id}`;
  const diretos = new Map(custos.map((c) => [chave(c), c.custo_unitario]));
  const porSku = new Map<string, number>();
  for (const p of produtos) {
    const custo = diretos.get(chave(p));
    if (p.loja_id === lojaPrincipal && p.sku && custo != null) porSku.set(p.sku, custo);
  }
  return new Map(produtos.map((p) => [chave(p), diretos.get(chave(p)) ?? (p.sku ? porSku.get(p.sku) : null) ?? null]));
}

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
  skuReferencia?: string | null,
): string {
  const titulo = nome.trim();
  if (titulo && titulo.length <= 32) return titulo;
  const sku = skus.find((valor) => valor?.trim())?.trim();
  if (sku) return sku;
  return resolverSkuReferenciaEstoque(nome, descricao, skuReferencia) || nome;
}
