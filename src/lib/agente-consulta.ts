import { z } from "zod";

const loja = { loja_id: "Identificador da loja real; loja demo excluída." };
const dia = { dia: "Data YYYY-MM-DD: Ads em UTC conforme o painel; vendas em America/Sao_Paulo." };
export const catalogoAgente = {
  vw_agente_ads_diario: {
    descricao: "Ads consolidados por loja/dia, sem somar total da loja com campanhas.",
    colunas: { ...loja, ...dia, investimento: "Investimento em Ads (R$).", receita_ads: "Receita atribuída aos Ads (R$).", roas: "Receita Ads / investimento; NULL se investimento zero.", acos: "100 × investimento / receita Ads (%); NULL se receita zero.", tacos: "100 × investimento / faturamento válido do dia (%); NULL se faturamento zero.", impressoes: "Impressões totais.", cliques: "Cliques totais.", ctr: "100 × cliques / impressões (%); NULL se impressões zero.", pedidos_ads: "Pedidos atribuídos aos Ads." },
  },
  vw_agente_ads_campanha: {
    descricao: "Campanhas por loja e dia UTC; não somar ao total consolidado da loja.",
    colunas: { ...loja, ...dia, campaign_id: "Identificador da campanha; exclui linha de total 0.", nome: "Nome da campanha, não do comprador.", status: "Último status disponível da campanha no dia.", orcamento_diario: "Orçamento diário (R$); NULL pois não está sincronizado, não estimado.", investimento: "Investimento (R$).", receita: "Receita atribuída (R$).", roas: "Receita / investimento; NULL se investimento zero.", acos: "100 × investimento / receita (%); NULL se receita zero.", impressoes: "Impressões.", cliques: "Cliques.", ctr: "100 × cliques / impressões (%); NULL se impressões zero.", conversoes: "Pedidos atribuídos à campanha." },
  },
  vw_agente_vendas_diario: {
    descricao: "Mesma lógica do Dashboard, por loja/dia BRT. Não representa DRE fechada.",
    colunas: { ...loja, ...dia, faturamento: "Receita de itens, fallback valor do pedido (R$); exclui UNPAID, CANCELLED e TO_RETURN.", pedidos: "Quantidade de pedidos válidos.", cancelados: "Pedidos com status atual CANCELLED, agrupados pela criação.", ticket_medio: "Faturamento / pedidos válidos (R$); zero sem pedidos.", lucro_sem_ads: "Faturamento menos taxas reais API, custos disponíveis e imposto configurado (R$); sem despesas fixas/variáveis DRE.", lucro_com_ads: "Lucro sem Ads menos investimento Ads consolidado (R$)." },
  },
  vw_agente_produtos: {
    descricao: "Preço atual e custo vigente hoje BRT; estimativa da calculadora de precificação, sem período de vendas.",
    colunas: { ...loja, item_id: "Identificador do produto.", model_id: "Identificador da variação.", produto: "Nome do produto.", sku: "SKU do produto/variação.", preco_venda: "Preço de venda atual (R$), não preço médio histórico.", custo_vigente_hoje: "Custo unitário vigente hoje (R$); fallback mesmo SKU da loja principal; NULL se ausente.", margem: "100 × (preço × 0,80 − 4,50 − custo) / preço (%); NULL se custo ausente ou preço zero.", roas_minimo: "Preço / (preço × 0,80 − 4,50 − custo); NULL sem custo ou sem margem positiva. Estimativa, não taxa real.", roas_alvo: "NULL: não há meta ROAS configurada na precificação; nenhuma meta é inventada.", estoque: "Estoque disponível informado pela Shopee." },
  },
  vw_agente_produto_diario: {
    descricao: "Vendas por loja/dia BRT e produto/variação; custos históricos e taxas reais.",
    colunas: { ...loja, ...dia, item_id: "Identificador do produto.", model_id: "Identificador da variação.", produto: "Nome do produto.", sku: "SKU da variação.", unidades_vendidas: "Unidades válidas; exclui UNPAID, CANCELLED e TO_RETURN.", faturamento: "Receita dos itens (R$).", custo_vigente_data: "Custo unitário histórico médio ponderado das unidades com custo (R$); NULL se ausente.", lucro: "Receita menos custo histórico, taxas reais rateadas pela receita dentro do pedido/loja e imposto (R$); sem Ads. NULL se faltar custo em algum item." },
  },
  vw_agente_ads_config: {
    descricao: "Snapshot diário da configuração de cada campanha de Ads (loja principal), dia em America/Sao_Paulo.",
    colunas: { ...loja, dia: "Dia do snapshot YYYY-MM-DD (America/Sao_Paulo).", campaign_id: "Identificador da campanha.", nome: "Nome do anúncio.", status: "Status da campanha (ongoing, paused, closed, ended...).", metodo_lance: "Método de lance: auto ou manual.", roas_alvo: "ROAS alvo configurado (lance automático); NULL se não houver.", orcamento_tipo: "ilimitado (valor 0 na Shopee) ou limitado.", orcamento_valor: "Orçamento configurado (R$); 0 = ilimitado.", item_ids: "Lista de item_id anunciados.", coletado_em: "Momento da coleta (UTC)." },
  },
  vw_agente_ads_mudancas: {
    descricao: "Dias em que ROAS alvo, status ou orçamento de uma campanha mudou em relação ao snapshot anterior.",
    colunas: { ...loja, dia: "Dia da mudança (America/Sao_Paulo).", dia_anterior: "Dia do snapshot anterior comparado.", campaign_id: "Identificador da campanha.", nome: "Nome do anúncio.", mudou_roas_alvo: "true se o ROAS alvo mudou.", roas_alvo_anterior: "ROAS alvo anterior.", roas_alvo_novo: "ROAS alvo novo.", mudou_status: "true se o status mudou.", status_anterior: "Status anterior.", status_novo: "Status novo.", mudou_orcamento: "true se tipo ou valor do orçamento mudou.", orcamento_tipo_anterior: "Tipo de orçamento anterior.", orcamento_tipo_novo: "Tipo de orçamento novo.", orcamento_valor_anterior: "Orçamento anterior (R$).", orcamento_valor_novo: "Orçamento novo (R$)." },
  },
} as const;

export type ViewAgente = keyof typeof catalogoAgente;
const viewSchema = z.enum(["catalogo", "vw_agente_ads_diario", "vw_agente_ads_campanha", "vw_agente_vendas_diario", "vw_agente_produtos", "vw_agente_produto_diario", "vw_agente_ads_config", "vw_agente_ads_mudancas"]);
const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, "Data inválida");

export function parametrosAgente(url: URL) {
  const view = viewSchema.parse(url.searchParams.get("view"));
  const limite = z.coerce.number().int().min(1).max(2000).parse(url.searchParams.get("limite") ?? 500);
  if (view === "catalogo" || view === "vw_agente_produtos") return { view, limite };
  const inicio = dataSchema.parse(url.searchParams.get("data_inicio"));
  const fim = dataSchema.parse(url.searchParams.get("data_fim"));
  const dias = (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86_400_000 + 1;
  if (dias < 1 || dias > 180) throw new Error("Intervalo deve conter de 1 a 180 dias, incluindo início e fim");
  return { view, limite, inicio, fim };
}

function segredoCorreto(provided: string | null, expected: string | undefined) {
  if (!provided || !expected) return false;
  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expected);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diferenca === 0;
}

type Parametros = ReturnType<typeof parametrosAgente>;
type Leitor = (p: { view: ViewAgente; limite: number; inicio?: string; fim?: string }, colunas: string[]) => Promise<Record<string, unknown>[]>;
function json(corpo: unknown, status = 200) {
  return Response.json(corpo, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

export async function responderAgente(request: Request, expected: string | undefined, ler: Leitor) {
  if (!segredoCorreto(request.headers.get("x-agent-secret"), expected)) return json({ erro: "Não autorizado" }, 401);
  if (request.method !== "GET") return json({ erro: "Método não permitido" }, 405);
  let p: Parametros;
  try { p = parametrosAgente(new URL(request.url)); }
  catch { return json({ erro: "Parâmetros inválidos: view permitida, datas reais YYYY-MM-DD, intervalo de até 180 dias e limite inteiro entre 1 e 2000." }, 400); }
  if (p.view === "catalogo") return json({ views: Object.entries(catalogoAgente).map(([nome, v]) => ({ nome, descricao: v.descricao, colunas: v.colunas })) });
  const view = p.view;
  const colunas = Object.keys(catalogoAgente[view].colunas);
  try {
    const dados = await ler({ ...p, view }, colunas);
    // Defense in depth: never serialize unlisted columns even if the reader changes.
    const linhas = dados.slice(0, p.limite).map((r) => Object.fromEntries(colunas.map((c) => [c, r[c] ?? null])));
    return json({ view, colunas, linhas, quantidade: linhas.length, limite: p.limite });
  } catch { return json({ erro: "Não foi possível consultar os dados" }, 500); }
}