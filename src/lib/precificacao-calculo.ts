// Regra oficial da aba Precificação:
// preço = (custo + lucro + R$ 4,50 + R$ 0,20) / 0,758
// taxa Shopee 20% + imposto 4,2% + R$ 4,50 por pedido + R$ 0,20 de insumos
// Exceção (observada nas vendas reais): itens abaixo de R$ 8 pagam taxa fixa
// de 50% do preço em vez de R$ 4,50 → preço = (custo + lucro + 0,20) / 0,258
export const TAXA_SHOPEE_PCT = 0.2;
export const IMPOSTO_PCT = 0.042;
export const TAXA_FIXA_PEDIDO = 4.5;
export const INSUMOS = 0.2;
export const LIMITE_PRECO_BAIXO = 8;
export const TAXA_FIXA_PCT_BAIXO = 0.5;
export const DIVISOR = 1 - TAXA_SHOPEE_PCT - IMPOSTO_PCT; // 0,758

export function taxaFixaPara(preco: number) {
  return preco < LIMITE_PRECO_BAIXO ? preco * TAXA_FIXA_PCT_BAIXO : TAXA_FIXA_PEDIDO;
}

export function precoSugerido(custo: number, lucro: number) {
  const normal = (custo + lucro + TAXA_FIXA_PEDIDO + INSUMOS) / DIVISOR;
  if (normal >= LIMITE_PRECO_BAIXO) {
    const baixo = (custo + lucro + INSUMOS) / (DIVISOR - TAXA_FIXA_PCT_BAIXO);
    return baixo < LIMITE_PRECO_BAIXO ? baixo : normal;
  }
  return (custo + lucro + INSUMOS) / (DIVISOR - TAXA_FIXA_PCT_BAIXO);
}

export function decomporCustos(preco: number, custo: number | null) {
  const taxaShopee = preco * TAXA_SHOPEE_PCT;
  const imposto = preco * IMPOSTO_PCT;
  const taxaFixa = taxaFixaPara(preco);
  const fixos = taxaFixa + INSUMOS;
  if (custo == null) {
    return { taxaShopee, imposto, taxaFixa, insumos: INSUMOS, custoTotal: null, lucro: null, margemPct: null, precoMinimo: null, roasMinimo: null };
  }
  const custoTotal = custo + taxaShopee + imposto + fixos;
  const lucro = preco - custoTotal;
  return {
    taxaShopee,
    imposto,
    taxaFixa,
    insumos: INSUMOS,
    custoTotal,
    lucro,
    margemPct: preco > 0 ? (lucro / preco) * 100 : null,
    precoMinimo: precoSugerido(custo, 0),
    roasMinimo: lucro > 0 ? preco / lucro : null,
  };
}
