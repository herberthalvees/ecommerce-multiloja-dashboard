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

export type ItemComposicaoCaixa = {
  id: string;
  estoque_item_id: string;
  sku: string;
  quantidade: number;
};

export function validarComposicaoCaixa(
  nome: string,
  itens: Array<Pick<ItemComposicaoCaixa, "estoque_item_id" | "sku" | "quantidade">>,
): string | null {
  if (!nome.trim()) return "Informe o nome da caixa";
  if (itens.length === 0) return "Adicione pelo menos um SKU à composição";
  if (itens.some((item) => !item.estoque_item_id || !item.sku.trim())) {
    return "Selecione o SKU de todas as linhas";
  }
  if (itens.some((item) => !Number.isFinite(item.quantidade) || item.quantidade <= 0)) {
    return "Informe uma quantidade maior que zero para cada SKU";
  }
  const chaves = itens.map((item) => `${item.estoque_item_id}:${item.sku}`);
  if (new Set(chaves).size !== chaves.length) return "Não repita o mesmo SKU na composição";
  return null;
}

/** Calcula a entrada final; uma linha pode ser ajustada ou zerada antes da confirmação. */
export function calcularEntradaCaixaPredefinida(
  itens: ItemComposicaoCaixa[],
  numeroCaixas: number,
  ajustes: Record<string, number> = {},
): Array<ItemComposicaoCaixa & { quantidadeEntrada: number }> {
  if (!Number.isFinite(numeroCaixas) || numeroCaixas <= 0) {
    throw new Error("Informe um número de caixas maior que zero");
  }
  const entradas = itens.map((item) => ({
    ...item,
    quantidadeEntrada: ajustes[item.id] ?? item.quantidade * numeroCaixas,
  }));
  if (entradas.some((item) => !Number.isFinite(item.quantidadeEntrada) || item.quantidadeEntrada < 0)) {
    throw new Error("As quantidades da entrada não podem ser negativas");
  }
  if (!entradas.some((item) => item.quantidadeEntrada > 0)) {
    throw new Error("Informe uma quantidade maior que zero para pelo menos um SKU");
  }
  return entradas;
}

/** SKUs distintos podem apontar para o mesmo saldo físico compartilhado. */
export function agruparEntradaCaixaPorItem(
  itens: Array<Pick<ItemComposicaoCaixa, "estoque_item_id"> & { quantidadeEntrada: number }>,
): Array<{ estoque_item_id: string; quantidade: number }> {
  const totais = new Map<string, number>();
  for (const item of itens) {
    if (item.quantidadeEntrada === 0) continue;
    totais.set(item.estoque_item_id, (totais.get(item.estoque_item_id) ?? 0) + item.quantidadeEntrada);
  }
  return [...totais].map(([estoque_item_id, quantidade]) => ({ estoque_item_id, quantidade }));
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


/** Custo médio ponderado após uma entrada; sem saldo ou custo anterior, vale o preço da entrada. */
export function calcularCustoMedioPonderado(
  saldoAtual: number,
  custoAtual: number | null,
  quantidadeEntrada: number,
  custoEntrada: number,
): { saldo: number; custoMedio: number; valorTotal: number } {
  const saldo = saldoAtual + quantidadeEntrada;
  const custoMedio = saldoAtual <= 0 || custoAtual == null
    ? custoEntrada
    : (saldoAtual * custoAtual + quantidadeEntrada * custoEntrada) / saldo;
  return { saldo, custoMedio, valorTotal: saldo * custoMedio };
}
