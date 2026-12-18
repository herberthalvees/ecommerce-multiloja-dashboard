// Simulador da aba Precificação (antiga Calculadora).
// Regras definidas pelo dono: comissão padrão 20,01% + R$ 4,50 por unidade,
// margem ideal fixa de 15%, frete pago pelo comprador. Só para simulação:
// as demais telas usam as taxas reais da API.
export const COMISSAO_PADRAO_PCT = 20.01;
export const TAXA_FIXA_UNIDADE = 4.5;
export const MARGEM_IDEAL_PCT = 15;

export const CANAIS_PRECIFICACAO = {
  shopee: { nome: "Shopee Express", comissaoPct: COMISSAO_PADRAO_PCT, taxaFixa: TAXA_FIXA_UNIDADE },
  tiktok: { nome: "TikTok Shop", comissaoPct: 10, taxaFixa: 4 },
} as const;
export type CanalPrecificacao = keyof typeof CANAIS_PRECIFICACAO;

/** Classifica a margem com as mesmas duas casas exibidas na tela. */
export function faixaMargem(margem: number | null): "neutra" | "baixa" | "atencao" | "boa" {
  if (margem == null) return "neutra";
  const exibida = Number(margem.toFixed(2));
  if (exibida < 1) return "baixa";
  return exibida <= 10 ? "atencao" : "boa";
}

/** Lê número em formato brasileiro ("1.500,50"). Vazio ou inválido = null. */
export function lerNumeroBR(valor: string): number | null {
  const limpo = valor.trim().replace(/\s|R\$/g, "");
  if (limpo === "") return null;
  if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+([.,]\d+)?$/.test(limpo)) return null;
  const n = limpo.includes(",")
    ? Number(limpo.replace(/\./g, "").replace(",", "."))
    : Number(limpo);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Arredonda para cima em duas casas, sem ruído de ponto flutuante. */
export function arredondarParaCima(valor: number): number {
  return Math.ceil(valor * 100 - 1e-7) / 100;
}

export type EntradaSimulacao = {
  precoVenda: number | null;
  custo: number | null;
  embalagem: number | null;
  comissaoPct: number | null;
  impostoPct: number | null;
  adsPct: number | null;
  taxaFixa?: number;
};

export type ResultadoSimulacao = {
  comissao: number | null;
  comissaoETaxa: number | null;
  imposto: number | null;
  ads: number | null;
  lucro: number | null;
  margemPct: number | null;
  precoSemPrejuizo: number | null;
  precoMargemIdeal: number | null;
};

/** Compara os canais com os mesmos valores e as taxas padrão de cada um. */
export function compararCanais(e: Omit<EntradaSimulacao, "comissaoPct" | "taxaFixa">) {
  return (["shopee", "tiktok"] as const).map((canal) => {
    const taxas = CANAIS_PRECIFICACAO[canal];
    return {
      canal,
      nome: taxas.nome,
      precoVenda: e.precoVenda,
      ...simularPrecificacao({ ...e, comissaoPct: taxas.comissaoPct, taxaFixa: taxas.taxaFixa }),
    };
  }).sort((a, b) => (b.margemPct ?? -Infinity) - (a.margemPct ?? -Infinity));
}

function precoMinimo(despesasFixas: number, denominador: number): number | null {
  if (!(denominador > 1e-9)) return null;
  return arredondarParaCima(despesasFixas / denominador);
}

export function simularPrecificacao(e: EntradaSimulacao): ResultadoSimulacao {
  const vazio: ResultadoSimulacao = {
    comissao: null,
    comissaoETaxa: null,
    imposto: null,
    ads: null,
    lucro: null,
    margemPct: null,
    precoSemPrejuizo: null,
    precoMargemIdeal: null,
  };
  // Comissão e imposto são obrigatórios; embalagem e Ads vazios contam como zero.
  if (e.comissaoPct == null || e.impostoPct == null) return vazio;
  const c = e.comissaoPct / 100;
  const i = e.impostoPct / 100;
  const a = (e.adsPct ?? 0) / 100;
  const embalagem = e.embalagem ?? 0;
  const taxaFixa = e.taxaFixa ?? TAXA_FIXA_UNIDADE;
  const r = { ...vazio };

  if (e.custo != null) {
    const despesasFixas = e.custo + embalagem + taxaFixa;
    const base = 1 - c - i - a;
    r.precoSemPrejuizo = precoMinimo(despesasFixas, base);
    r.precoMargemIdeal = precoMinimo(despesasFixas, base - MARGEM_IDEAL_PCT / 100);
  }

  if (e.precoVenda != null && e.precoVenda > 0) {
    const p = e.precoVenda;
    r.comissao = p * c;
    r.comissaoETaxa = r.comissao + taxaFixa;
    r.imposto = p * i;
    r.ads = p * a;
    if (e.custo != null) {
      r.lucro = p - r.comissao - taxaFixa - r.imposto - embalagem - e.custo - r.ads;
      r.margemPct = (r.lucro / p) * 100;
    }
  }
  return r;
}
