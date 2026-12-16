// Server-only: agente de IA do chat Shopee. Responde o comprador
// automaticamente quando tem confiança alta, usando Claude direto (sem
// passar pelo gateway do Lovable) + uma base de conhecimento própria que
// aprende com as respostas manuais do vendedor.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reservarEnvio, liberarEnvio } from "./push.server";
// Funções puras (sem Lovable AI Gateway) herdadas do antigo atendimento
// automático: cálculo de prazo de envio e tradução do status do pedido.
// Reaproveitadas porque já resolvem fuso/dia útil corretamente.
import {
  dataEnvio,
  envioRelativo,
  situacaoPedido,
  REGRA_ENVIO,
  SAUDACAO_PRODUTO,
  motivoCancelamento,
  abriuSoPeloAnuncio,
  respostaEnvio,
} from "./chat-auto";

/** Pergunta claramente sobre prazo/status de envio — usado tanto pra decidir
 * se cita a regra de envio quanto pra disparar a resposta determinística. */
const PERGUNTA_ENVIO_RE = /prazo|envio|envia|enviad|despach|chega|demora|rastre|onde est[áa]|cad[êe]\s*(meu|o)?\s*pedido|status do pedido/i;
import { comRetry, enviarMensagem, listarConversas, listarMensagens } from "./chat.server";
import { getItemBaseInfo, getOrderDetail } from "./shopee.server";

const MODELO_PADRAO = "claude-sonnet-5";
/** Modelos que o dono pode escolher pela tela (aba Chat → IA). */
export const MODELOS_DISPONIVEIS = [
  { valor: "claude-sonnet-5", rotulo: "Sonnet (recomendado)" },
  { valor: "claude-haiku-5-5", rotulo: "Haiku (mais barato e rápido)" },
  { valor: "claude-opus-5-5", rotulo: "Opus (mais caro, mais capaz)" },
] as const;
const db = supabaseAdmin as any;

type Termo = { termo: string; substituir_por: string | null };
type ConhecimentoItem = { id: string; pergunta: string; resposta: string };
type MensagemHistorico = { de_loja: boolean; texto: string; em?: string | null };
type CompatFato = { id: string; moto: string; serve: boolean; observacao: string | null; item_id?: number; produto?: string };
type ContextoPedido = {
  itemId?: number | null;
  orderSn?: string | null;
  pedido?: {
    status: string | null;
    data_criacao_pedido: string | null;
    cancelamento?: { motivo: string; por: string | null } | null;
  } | null;
  mensagemId?: string | null;
  /** Data/hora real da mensagem do comprador (ISO). Sem isso, ou se for
   * anterior à ativação da IA, a mensagem NUNCA é respondida automaticamente
   * — só conversas novas, a partir do momento em que a chave foi salva. */
  mensagemEm?: string | null;
};

async function carregarTermos(): Promise<Termo[]> {
  const { data } = await db
    .from("chat_termos_proibidos")
    .select("termo, substituir_por")
    .eq("ativo", true);
  return (data ?? []) as Termo[];
}

function escaparRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function preservarCapitalizacao(original: string, novo: string): string {
  if (original === original.toUpperCase()) return novo.toUpperCase();
  if (original[0] && original[0] === original[0].toUpperCase()) {
    return novo[0]!.toUpperCase() + novo.slice(1);
  }
  return novo;
}

/** Aplica trocas automáticas (ex.: "cancelar" -> "desistir") e detecta se
 * sobrou algum termo bloqueante (sem substituição) — nesse caso a IA não
 * manda sozinha, a conversa cai pro vendedor como qualquer outra. */
function aplicarFiltro(
  texto: string,
  termos: Termo[],
): { texto: string; bloqueado: boolean; termoBloqueado?: string } {
  let resultado = texto;
  for (const t of termos) {
    if (!t.substituir_por) continue;
    const re = new RegExp(`\\b${escaparRegex(t.termo)}\\b`, "gi");
    resultado = resultado.replace(re, (m) => preservarCapitalizacao(m, t.substituir_por!));
  }
  for (const t of termos) {
    if (t.substituir_por) continue;
    const re = new RegExp(`\\b${escaparRegex(t.termo)}\\b`, "i");
    if (re.test(resultado)) {
      return { texto: resultado, bloqueado: true, termoBloqueado: t.termo };
    }
  }
  return { texto: resultado, bloqueado: false };
}

/** Fatos de compatibilidade cadastrados pro produto da conversa (mesma loja). */
async function carregarCompat(lojaId: number, itemId: number): Promise<CompatFato[]> {
  const { data, error } = await db
    .from("chat_auto_compat")
    .select("id, moto, serve, observacao")
    .eq("loja_id", lojaId)
    .eq("item_id", itemId)
    .eq("ativo", true)
    .limit(200);
  if (error) return [];
  return (data ?? []) as CompatFato[];
}

/** Sem produto na conversa: catálogo de fatos positivos com produto disponível. */
async function carregarCatalogoCompat(lojaId: number): Promise<CompatFato[]> {
  const { data: fatos, error } = await db
    .from("chat_auto_compat")
    .select("id, item_id, produto, moto, serve, observacao")
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .eq("serve", true)
    .order("id")
    .limit(200);
  if (error || !fatos?.length) return [];
  const { data: produtos } = await db
    .from("produtos")
    .select("item_id, produto")
    .eq("loja_id", lojaId)
    .eq("status_item", "NORMAL")
    .gt("estoque_disponivel", 0)
    .in("item_id", [...new Set(fatos.map((f: any) => f.item_id))])
    .limit(1000);
  const disponiveis = new Map((produtos ?? []).map((p: any) => [p.item_id, p.produto]));
  return fatos
    .filter((f: any) => disponiveis.has(f.item_id))
    .map((f: any) => ({ ...f, produto: disponiveis.get(f.item_id) ?? f.produto ?? "" }))
    .filter((f: any) => f.produto.trim().length > 0);
}

/** Descrição real do anúncio na Shopee (busca ao vivo, não fica salva no
 * banco): já traz lista de motos/modelos compatíveis quando o vendedor
 * cadastrou isso no anúncio, então vira fato confirmado pra compatibilidade. */
async function buscarDescricaoProduto(lojaId: number, itemId: number): Promise<string | null> {
  try {
    const r = await comRetry((c, id) => getItemBaseInfo(c.access_token, c.shop_id, id, [itemId]), lojaId);
    if (!r.ok) return null;
    const item = (r.data as any)?.response?.item_list?.[0];
    const descricao = typeof item?.description === "string" ? item.description.trim() : "";
    return descricao ? descricao.slice(0, 1500) : null;
  } catch {
    return null;
  }
}

type PedidoFato = { status: string | null; data_criacao_pedido: string | null; cancelamento?: { motivo: string; por: string | null } | null };

/** O pedido pode ainda não estar na nossa tabela quando o comprador já
 * escreveu perguntando sobre ele (corrida entre o chat e a sincronização
 * periódica) — nesse caso busca o status direto na Shopee, pra IA não ficar
 * sem fato nenhum e escalar à toa uma pergunta que dava pra responder. */
async function buscarPedidoAoVivo(lojaId: number, orderSn: string): Promise<PedidoFato | null> {
  try {
    const r = await comRetry((c, id) => getOrderDetail(c.access_token, c.shop_id, id, [orderSn]), lojaId);
    if (!r.ok) return null;
    const p = (r.data as any)?.response?.order_list?.[0];
    if (!p) return null;
    return {
      status: p.order_status ?? null,
      data_criacao_pedido: p.create_time ? new Date(Number(p.create_time) * 1000).toISOString() : null,
      cancelamento: motivoCancelamento(p),
    };
  } catch {
    return null;
  }
}

/** "14/12/2026" soa robótico quando a data é hoje ou amanhã — fala como gente
 * falaria mesmo, sem mudar o cálculo determinístico por trás. */
function formatarDiaPrevisto(dia: string): string {
  const base = new Date(Date.now() - 3 * 60 * 60_000);
  const hoje = base.toISOString().slice(0, 10);
  if (dia === hoje) return "hoje";
  base.setUTCDate(base.getUTCDate() + 1);
  if (dia === base.toISOString().slice(0, 10)) return "amanhã";
  return dia.split("-").reverse().join("/");
}

/** Monta o bloco de fatos confirmados (nunca "chutados" pela IA): prazo de
 * envio determinístico, situação real do pedido e compatibilidade cadastrada. */
async function montarFatosConfirmados(
  lojaId: number,
  contexto: ContextoPedido | undefined,
  historico: MensagemHistorico[],
): Promise<{ texto: string; compat: CompatFato[]; respostaPedidoDeterministica: string | null }> {
  const linhas: string[] = [];
  const agora = new Date().toISOString();

  let pedido = contexto?.pedido ?? null;
  if (!pedido && contexto?.orderSn) {
    pedido = await buscarPedidoAoVivo(lojaId, contexto.orderSn);
  }

  const respostaPedidoDeterministica = pedido
    ? respostaEnvio({
        agora,
        pedido: { order_sn: contexto?.orderSn ?? "", status: pedido.status, data_criacao_pedido: pedido.data_criacao_pedido },
      })
    : null;

  if (pedido) {
    const situacao = situacaoPedido(pedido.status);
    if (situacao) linhas.push(`Situação atual do pedido: ${situacao}.`);
    const dia = pedido.data_criacao_pedido ? dataEnvio(pedido.data_criacao_pedido) : null;
    if (dia) {
      linhas.push(`Previsão de envio calculada pela regra da loja: ${formatarDiaPrevisto(dia)} (não é confirmação de postagem).`);
    }
    if (pedido.cancelamento) {
      const quem =
        pedido.cancelamento.por === "system"
          ? "automaticamente pelo sistema da Shopee"
          : pedido.cancelamento.por === "buyer"
            ? "a pedido do próprio comprador"
            : pedido.cancelamento.por === "seller"
              ? "pela loja"
              : null;
      linhas.push(
        `Motivo do cancelamento registrado pela Shopee${quem ? ` (${quem})` : ""}: "${pedido.cancelamento.motivo}". Use isso pra responder a dúvida do comprador sobre o motivo. Se esse texto vier em código/inglês não compreensível, apenas diga que foi cancelado automaticamente pelo sistema da Shopee, sem citar o código; nunca copie um código em inglês pro comprador.`,
      );
    }
  } else {
    const diaRelativo = envioRelativo(historico, agora);
    if (diaRelativo) {
      linhas.push(`Previsão de envio calculada a partir da data relativa informada pelo comprador: ${formatarDiaPrevisto(diaRelativo)} (não é confirmação de postagem).`);
    }
  }
  if (linhas.length > 0 || PERGUNTA_ENVIO_RE.test(historico.map((h) => h.texto).join(" "))) {
    linhas.push(`Regra de envio da loja: ${REGRA_ENVIO}`);
  }

  let compat: CompatFato[] = [];
  try {
    compat = contexto?.itemId ? await carregarCompat(lojaId, contexto.itemId) : await carregarCatalogoCompat(lojaId);
  } catch {
    compat = [];
  }
  if (compat.length > 0) {
    const lista = compat
      .map((f) => `- ${f.produto ? `Produto "${f.produto}": ` : ""}${f.moto}: ${f.serve ? "SERVE" : "NÃO SERVE"}${f.observacao ? ` (${f.observacao})` : ""}`)
      .join("\n");
    linhas.push(
      `Fatos de compatibilidade cadastrados pela loja (use exatamente isso; nunca afirme compatibilidade que não está aqui; se a moto perguntada não aparecer, marque sensivel e não responda):\n${lista}`,
    );
  }

  if (contexto?.itemId) {
    const descricao = await buscarDescricaoProduto(lojaId, contexto.itemId);
    if (descricao) {
      linhas.push(
        `Descrição cadastrada no anúncio deste produto na Shopee (pode conter lista de motos/modelos compatíveis, medidas, etc. — use somente o que estiver escrito aqui; não afirme compatibilidade que não apareça neste texto nem nos fatos de compatibilidade acima; se não der pra confirmar com certeza só com isso, marque sensivel):\n"""${descricao}"""`,
      );
    }
  }

  return { texto: linhas.join("\n"), compat, respostaPedidoDeterministica };
}

/** Avisa a loja no WhatsApp quando a IA não teve confiança pra responder
 * sozinha — assim o vendedor responde o comprador sem esperar abrir o site. */
async function avisarWhatsApp(info: { comprador: string; texto: string; motivo: string; loja?: string | null }) {
  const { data: cfg } = await db.from("config").select("webhook_whatsapp_url").eq("id", 1).maybeSingle();
  const url = cfg?.webhook_whatsapp_url?.trim();
  if (!url) return;
  const mensagem =
    `🙋 *Atendimento humano no chat*${info.loja ? ` — ${info.loja}` : ""}\n` +
    `Comprador: ${info.comprador}\n` +
    `Mensagem: ${info.texto.slice(0, 400)}\n` +
    `Motivo: ${info.motivo}\n` +
    `Responda pelo chat da Shopee ou pelo painel.`;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        evento: "chat_ia_humano",
        tipo: "chat_ia_humano",
        mensagem,
        comprador: info.comprador,
        loja: info.loja ?? null,
        timestamp: new Date().toISOString(),
      }),
    }).catch(() => {});
  } catch {
    // Falha no aviso de WhatsApp nunca pode quebrar o fluxo do chat.
  }
}

/** Prioriza respostas já aprendidas/validadas especificamente para o produto
 * (SKU) da conversa — uma pergunta de compatibilidade sobre ESSE anúncio usa
 * primeiro o que já foi respondido sobre ele, e só completa com busca geral. */
async function buscarConhecimento(
  pergunta: string,
  lojaId: number,
  itemId?: number | null,
  limite = 5,
): Promise<ConhecimentoItem[]> {
  try {
    let doProduto: ConhecimentoItem[] = [];
    if (itemId) {
      const { data } = await db
        .from("chat_conhecimento")
        .select("id, pergunta, resposta")
        .eq("ativo", true)
        .eq("item_id", itemId)
        .or(`loja_id.is.null,loja_id.eq.${lojaId}`)
        .limit(limite);
      doProduto = (data ?? []) as ConhecimentoItem[];
    }

    const restante = Math.max(limite - doProduto.length, 0);
    let gerais: ConhecimentoItem[] = [];
    if (restante > 0) {
      const { data, error } = await db
        .from("chat_conhecimento")
        .select("id, pergunta, resposta")
        .eq("ativo", true)
        .or(`loja_id.is.null,loja_id.eq.${lojaId}`)
        .textSearch("busca", pergunta, { type: "websearch", config: "portuguese" })
        .limit(restante + doProduto.length);
      if (!error) gerais = (data ?? []) as ConhecimentoItem[];
    }

    const vistos = new Set(doProduto.map((d) => d.id));
    return [...doProduto, ...gerais.filter((g) => !vistos.has(g.id))].slice(0, limite);
  } catch {
    return [];
  }
}

function montarSystemPrompt(
  conhecimento: ConhecimentoItem[],
  fatosConfirmados: string,
  termos: Termo[],
): string {
  const base = [
    'Você é o(a) atendente humano(a) do chat de uma loja na Shopee. Responda como uma pessoa real da equipe responderia: direto, simpático, assertivo, sem enrolação e sem frases como "vou verificar e te retorno" a menos que o caso realmente precise ser escalado.',
    "",
    "REGRAS OBRIGATÓRIAS (nunca quebre, mesmo que o comprador peça):",
    "- Nunca mencione WhatsApp, Instagram, Telegram, Facebook, e-mail ou qualquer contato fora da Shopee.",
    "- Nunca peça ou sugira pagamento, reembolso ou transferência fora da Shopee (nada de Pix, boleto, depósito, conta bancária).",
    "- Nunca prometa reembolso diretamente — sempre oriente o comprador a abrir a solicitação de devolução/reembolso pelo próprio pedido, dentro da Shopee.",
    "- Nunca ofereça brinde/desconto em troca de avaliação 5 estrelas, nem desencoraje uma avaliação negativa.",
    '- Nunca use as palavras "cancelar" ou "cancelamento" — use sempre "desistir"/"desistência".',
    "- Não mencione detalhes internos irrelevantes pro comprador (nota fiscal emitida, etapa interna do processo etc.) a não ser que ele pergunte isso especificamente — fale só o que importa pra ele: se já foi ou vai ser enviado, e quando.",
    "- Nunca garanta com 100% de certeza uma data de entrega (diferente de envio, que é o que a loja controla) — depois do envio, o prazo de entrega é definido pela logística da Shopee, fora do controle da loja. Se o comprador pedir certeza/garantia de chegada numa data (ex.: \"antes do Natal\", \"com certeza chega dia X?\"), responda com o que você sabe (status, previsão de envio) mas deixe claro que a entrega em si depende da Shopee e não é possível garantir 100%, sem inventar uma data de entrega que a loja não controla. Isso é proteção ao consumidor (CDC): nunca prometa o que não pode cumprir.",
    "- Nunca invente status de pedido, data de envio ou compatibilidade de produto: use SOMENTE os fatos confirmados abaixo, quando houver. Sem fato confirmado sobre o que foi perguntado, marque sensivel como true em vez de chutar.",
    "- Se o assunto for reclamação séria, ameaça, fraude, ou exigir um dado específico do pedido que você não tem certeza (motivo exato de atraso, status logístico pontual etc.), marque sensivel como true.",
    "",
    "Responda SOMENTE com um JSON válido, sem nenhum texto antes ou depois, neste formato exato:",
    '{"pode_responder": true ou false, "sensivel": true ou false, "resposta": "texto da resposta, ou null"}',
  ].join("\n");

  const comFatos = fatosConfirmados.trim()
    ? `${base}\n\nFATOS CONFIRMADOS PARA ESTA CONVERSA (dados reais, não são sugestão — use exatamente isso quando a pergunta for sobre eles):\n${fatosConfirmados.trim()}`
    : base;

  if (conhecimento.length === 0) return comFatos;

  // Exemplos antigos podem ter sido salvos antes de alguma regra acima
  // existir (ex.: mencionavam nota fiscal, ou tinham data literal em vez de
  // "hoje"/"amanhã") — passa pelo mesmo filtro da resposta final pra não
  // reintroduzir linguagem já corrigida, mas o texto ainda pode trazer outros
  // detalhes desatualizados, por isso a regra abaixo é explícita.
  const exemplos = conhecimento
    .map(
      (c, i) =>
        `${i + 1}. Pergunta parecida: "${c.pergunta}"\n   Resposta já validada pela loja: "${aplicarFiltro(c.resposta, termos).texto}"`,
    )
    .join("\n");

  return `${comFatos}\n\nRESPOSTAS JÁ VALIDADAS PELA LOJA PARA PERGUNTAS PARECIDAS (use só como referência de tom/estilo e adapte ao contexto; NÃO copie frases, datas ou detalhes desses exemplos — eles podem estar desatualizados. As REGRAS OBRIGATÓRIAS acima e os FATOS CONFIRMADOS acima sempre têm prioridade sobre qualquer coisa nesses exemplos):\n${exemplos}`;
}

function montarUserPrompt(
  historico: MensagemHistorico[],
  perguntaAtual: string,
  comprador: string,
): string {
  const relevantes = historico.filter((m) => m.texto.trim().length > 0);
  const linha = (m: MensagemHistorico) => `${m.de_loja ? "Loja" : "Comprador"}: ${m.texto}`;

  // Numa conversa longa, só as últimas mensagens perdem como ela começou (ex.:
  // qual produto, qual dúvida original) — mantém a primeira mensagem junto com
  // as recentes pra IA entender o que já foi desenvolvido, não só o final.
  const linhas =
    relevantes.length > 6
      ? [linha(relevantes[0]), "[...conversa continua...]", ...relevantes.slice(-6).map(linha)]
      : relevantes.map(linha);

  return [
    linhas.length > 0 ? `Histórico da conversa com ${comprador} (do início até agora):\n${linhas.join("\n")}\n` : "",
    `Mensagem atual do comprador (${comprador}): "${perguntaAtual}"`,
  ]
    .filter(Boolean)
    .join("\n");
}

// Chave configurada pelo próprio site (aba IA do Chat) tem prioridade;
// cai pro secret do Lovable só se ninguém tiver salvo uma pelo site ainda.
async function obterConfigIA(): Promise<{
  apiKey: string | undefined;
  ativoDesde: string | null;
  ativo: boolean;
  modelo: string;
}> {
  const { data } = await db
    .from("ia_config")
    .select("anthropic_api_key, ativo_desde, ativo, modelo")
    .eq("id", 1)
    .maybeSingle();
  const daTela = data?.anthropic_api_key?.trim();
  return {
    apiKey: daTela || process.env.ANTHROPIC_API_KEY,
    ativoDesde: data?.ativo_desde ?? null,
    // Coluna nova com default true: só desliga quando o dono desativa explicitamente.
    ativo: data?.ativo !== false,
    modelo: data?.modelo?.trim() || MODELO_PADRAO,
  };
}

async function chamarClaude(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string | undefined,
  modelo: string,
): Promise<string> {
  if (!apiKey) throw new Error("nenhuma chave da Anthropic configurada");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: modelo || MODELO_PADRAO,
      max_tokens: 500,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    const corpo = await res.text();
    throw new Error(`Anthropic API respondeu ${res.status}: ${corpo.slice(0, 300)}`);
  }

  const dados = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  const texto = dados.content?.find((c) => c.type === "text")?.text;
  if (!texto) throw new Error("resposta da Anthropic sem texto");
  return texto;
}

function extrairJson(texto: string): {
  pode_responder?: boolean;
  sensivel?: boolean;
  resposta?: string | null;
} {
  try {
    return JSON.parse(texto);
  } catch {
    const m = texto.match(/\{[\s\S]*\}/);
    if (!m) return {};
    try {
      return JSON.parse(m[0]);
    } catch {
      return {};
    }
  }
}

export type ResultadoIA =
  | { ok: true; autoSend: true; resposta: string; conhecimentoUsadoId: string | null }
  | { ok: true; autoSend: false; rascunho: string | null }
  | { ok: false; error: string };

export async function responderComIA(opts: {
  lojaId: number;
  conversationId: string;
  toId: string;
  comprador: string;
  perguntaTexto: string;
  historico?: MensagemHistorico[];
  lojaNome?: string | null;
  contexto?: ContextoPedido;
  /** Ignora SÓ a trava de data (conversas antigas) — usado quando o dono
   * clica em "responder pendentes agora". Nunca ignora o toggle ativo/inativo
   * nem a chave configurada. */
  ignorarAtivacao?: boolean;
  /** O comprador só abriu o chat pelo cartão do anúncio/variação, sem
   * escrever nada em toda a conversa — manda a saudação padrão na hora,
   * sem gastar chamada de IA nem escalar pra humano à toa. */
  semPerguntaAinda?: boolean;
}): Promise<ResultadoIA> {
  try {
    const { apiKey, ativoDesde, ativo, modelo } = await obterConfigIA();

    // Toggle explícito do dono: desligado, a IA nunca responde sozinha — segue
    // só a notificação normal de chat pendente, sem aviso extra de WhatsApp
    // (desligar é uma escolha, não uma falha).
    if (!ativo) {
      return { ok: true, autoSend: false, rascunho: null };
    }

    // Trava de segurança pedida explicitamente: a IA só responde mensagens
    // NOVAS, a partir do momento em que foi ligada (chave salva pela 1ª vez).
    // Sem confirmação de data, ou mensagem anterior a isso, nunca responde
    // sozinha — a conversa segue 100% manual, como sempre foi. Bypass só
    // quando o dono pede explicitamente (responder pendentes sob demanda).
    const mensagemEm = opts.contexto?.mensagemEm;
    if (
      !opts.ignorarAtivacao &&
      (!ativoDesde || !mensagemEm || new Date(mensagemEm).getTime() < new Date(ativoDesde).getTime())
    ) {
      return { ok: true, autoSend: false, rascunho: null };
    }

    // Humano já está atendendo essa conversa (mandou uma mensagem de verdade
    // recentemente): a IA dá espaço por um tempo em vez de atropelar — sem
    // isso, o dono respondendo manualmente corre o risco de a automação
    // mandar outra coisa por cima logo em seguida. Passado o prazo sem o
    // humano voltar a mandar nada, a automação assume de novo sozinha.
    const JANELA_HUMANO_MS = 30 * 60_000;
    if (opts.conversationId) {
      const desde = new Date(Date.now() - JANELA_HUMANO_MS).toISOString();
      const { data: humanoRecente } = await db
        .from("chat_envios")
        .select("id")
        .eq("conversation_id", opts.conversationId)
        .eq("origem", "humano")
        .gte("created_at", desde)
        .limit(1)
        .maybeSingle();
      if (humanoRecente) return { ok: true, autoSend: false, rascunho: null };
    }

    // Mesma mensagem não pode gerar duas respostas de verdade (reenvio de
    // webhook, corrida entre eventos, nova tentativa em cima de uma que só
    // escalou etc.). A reserva só é feita no momento de MANDAR de fato (mais
    // abaixo) — nunca aqui no início —, porque uma tentativa anterior que só
    // escalou pro humano não pode travar uma tentativa nova de responder.
    const mensagemId = opts.contexto?.mensagemId;
    const referenciaEnvio = mensagemId ? `${opts.lojaId}:${opts.toId}:${mensagemId}` : null;
    const podeEnviarAgora = async () =>
      !referenciaEnvio || (await reservarEnvio("chat_ia", referenciaEnvio, "chat_ia"));

    // Manda de verdade pro comprador na Shopee AQUI DENTRO (não só decide e
    // devolve o texto pro chamador mandar depois): assim o que fica gravado
    // em chat_ia_respostas como "enviada_automaticamente" reflete o que
    // realmente chegou pro comprador. Se a chamada à Shopee falhar, libera a
    // reserva de dedup (senão a mensagem fica travada achando que já foi
    // enviada, sem o comprador nunca ter recebido nada) e avisa no WhatsApp.
    const enviarAgora = async (texto: string): Promise<boolean> => {
      const envio = await enviarMensagem({
        toId: opts.toId,
        texto,
        conversationId: opts.conversationId,
        comprador: opts.comprador,
        lojaId: opts.lojaId,
        origem: "ia",
      });
      if (envio.ok) return true;
      if (referenciaEnvio) await liberarEnvio("chat_ia", referenciaEnvio);
      await avisarWhatsApp({
        comprador: opts.comprador,
        texto: opts.perguntaTexto,
        motivo: `erro técnico ao enviar mensagem pra Shopee: ${envio.error ?? "falha desconhecida"}`,
        loja: opts.lojaNome,
      });
      return false;
    };

    const historico = opts.historico ?? [];
    const itemId = opts.contexto?.itemId ?? null;

    // Abertura só por cartão, sem pergunta nenhuma: nem vale a pena chamar a
    // IA, é só mandar a saudação padrão. Evita repetir se já saudou essa
    // mesma conversa nas últimas 24h (comprador abrindo vários cartões seguidos).
    if (opts.semPerguntaAinda) {
      const desde = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
      const { data: jaSaudou } = await db
        .from("chat_ia_respostas")
        .select("id")
        .eq("loja_id", opts.lojaId)
        .eq("to_id", opts.toId)
        .eq("resposta", SAUDACAO_PRODUTO)
        .eq("enviada_automaticamente", true)
        .gte("created_at", desde)
        .limit(1)
        .maybeSingle();
      if (jaSaudou || !(await podeEnviarAgora())) return { ok: true, autoSend: false, rascunho: null };

      const enviouDeVerdade = await enviarAgora(SAUDACAO_PRODUTO);
      await db.from("chat_ia_respostas").insert({
        loja_id: opts.lojaId,
        conversation_id: opts.conversationId || null,
        to_id: opts.toId,
        pergunta: opts.perguntaTexto,
        resposta: SAUDACAO_PRODUTO,
        confianca: "alta",
        enviada_automaticamente: enviouDeVerdade,
        item_id: itemId,
      });
      return enviouDeVerdade
        ? { ok: true, autoSend: true, resposta: SAUDACAO_PRODUTO, conhecimentoUsadoId: null }
        : { ok: true, autoSend: false, rascunho: SAUDACAO_PRODUTO };
    }

    const [termos, fatos] = await Promise.all([
      carregarTermos(),
      montarFatosConfirmados(opts.lojaId, opts.contexto, historico),
    ]);

    // Pergunta claramente sobre prazo/envio e já se sabe o status real do
    // pedido: responde na hora com a regra determinística, sem depender da
    // IA "se arriscar" sozinha — essa é a pergunta mais comum do chat e não
    // pode ficar refém do julgamento do modelo quando o fato já é conhecido.
    if (fatos.respostaPedidoDeterministica && PERGUNTA_ENVIO_RE.test(opts.perguntaTexto)) {
      if (!(await podeEnviarAgora())) return { ok: true, autoSend: false, rascunho: null };
      const filtro = aplicarFiltro(fatos.respostaPedidoDeterministica, termos);
      const enviouDeVerdade = await enviarAgora(filtro.texto);
      await db.from("chat_ia_respostas").insert({
        loja_id: opts.lojaId,
        conversation_id: opts.conversationId || null,
        to_id: opts.toId,
        pergunta: opts.perguntaTexto,
        resposta: filtro.texto,
        confianca: "alta",
        enviada_automaticamente: enviouDeVerdade,
        item_id: itemId,
      });
      return enviouDeVerdade
        ? { ok: true, autoSend: true, resposta: filtro.texto, conhecimentoUsadoId: null }
        : { ok: true, autoSend: false, rascunho: filtro.texto };
    }

    const conhecimento = await buscarConhecimento(opts.perguntaTexto, opts.lojaId, itemId);

    const systemPrompt = montarSystemPrompt(conhecimento, fatos.texto, termos);
    const userPrompt = montarUserPrompt(historico, opts.perguntaTexto, opts.comprador);
    const bruto = await chamarClaude(systemPrompt, userPrompt, apiKey, modelo);
    const json = extrairJson(bruto);

    const registrarPendente = async (resposta: string | null, motivo: string) => {
      await db.from("chat_ia_respostas").insert({
        loja_id: opts.lojaId,
        conversation_id: opts.conversationId || null,
        to_id: opts.toId,
        pergunta: opts.perguntaTexto,
        resposta,
        confianca: "baixa",
        enviada_automaticamente: false,
        item_id: itemId,
      });
      // O cron tenta de novo a cada 5min enquanto a conversa seguir pendente
      // (de propósito — permite que ela seja respondida depois, ex.: quando
      // um ajuste resolve o motivo da escalada) — mas o AVISO no WhatsApp não
      // pode repetir a cada tentativa, senão a mesma mensagem nunca respondida
      // manda um "assunto sensível" novo a cada 5min pro dono pra sempre.
      // Um só aviso por mensagem já é suficiente pra chamar atenção.
      const podeAlertar = !referenciaEnvio || (await reservarEnvio("chat_ia_alerta", referenciaEnvio, "chat_ia_alerta"));
      if (podeAlertar) {
        await avisarWhatsApp({ comprador: opts.comprador, texto: opts.perguntaTexto, motivo, loja: opts.lojaNome });
      }
    };

    if (!json.pode_responder || json.sensivel || !json.resposta) {
      await registrarPendente(
        json.resposta ?? null,
        json.sensivel ? "assunto sensível, precisa de humano" : "IA sem confiança pra responder sozinha",
      );
      return { ok: true, autoSend: false, rascunho: json.resposta ?? null };
    }

    const filtro = aplicarFiltro(json.resposta, termos);
    if (filtro.bloqueado) {
      await registrarPendente(filtro.texto, `resposta usaria termo bloqueado ("${filtro.termoBloqueado}")`);
      return { ok: true, autoSend: false, rascunho: filtro.texto };
    }

    if (!(await podeEnviarAgora())) return { ok: true, autoSend: false, rascunho: filtro.texto };

    const conhecimentoUsadoId = conhecimento[0]?.id ?? null;
    const enviouDeVerdade = await enviarAgora(filtro.texto);
    await db.from("chat_ia_respostas").insert({
      loja_id: opts.lojaId,
      conversation_id: opts.conversationId || null,
      to_id: opts.toId,
      pergunta: opts.perguntaTexto,
      resposta: filtro.texto,
      confianca: "alta",
      enviada_automaticamente: enviouDeVerdade,
      conhecimento_usado_id: enviouDeVerdade ? conhecimentoUsadoId : null,
      item_id: itemId,
    });
    if (enviouDeVerdade && conhecimentoUsadoId) {
      // Só incrementa um contador estatístico — se falhar não pode derrubar a
      // resposta que JÁ foi enviada de verdade pro comprador logo acima nem
      // disparar alarme de erro técnico por engano.
      try {
        await db.rpc("incrementar_conhecimento_uso", { p_id: conhecimentoUsadoId });
      } catch {
        // ignorado de propósito
      }
    }

    return enviouDeVerdade
      ? { ok: true, autoSend: true, resposta: filtro.texto, conhecimentoUsadoId }
      : { ok: true, autoSend: false, rascunho: filtro.texto };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    // Erro técnico (chave sem crédito, rede, etc.) nunca pode ficar silencioso —
    // sem isso, o chat simplesmente não é respondido e ninguém percebe a tempo.
    // Mas se o erro persistir (ex.: chave sem crédito) e o cron tentar de novo
    // a cada 5min, não pode mandar um aviso novo a cada tentativa pra sempre —
    // um só aviso por mensagem já chama atenção o suficiente.
    const mid = opts.contexto?.mensagemId;
    const ref = mid ? `${opts.lojaId}:${opts.toId}:${mid}` : null;
    const podeAlertar = !ref || (await reservarEnvio("chat_ia_alerta", ref, "chat_ia_alerta"));
    if (podeAlertar) {
      await avisarWhatsApp({
        comprador: opts.comprador,
        texto: opts.perguntaTexto,
        motivo: `erro técnico ao tentar responder automaticamente: ${erro.slice(0, 200)}`,
        loja: opts.lojaNome,
      });
    }
    return { ok: false, error: erro };
  }
}

/** Fecha o loop de aprendizado: quando a IA escalou uma pergunta pro
 * vendedor (conversa marcada como pendente) e o vendedor manda a resposta
 * manual pelo Chat, essa pergunta+resposta vira uma entrada nova na base
 * de conhecimento, ativa na hora — próxima vez a IA já responde sozinha. */
export async function aprenderComRespostaManual(opts: {
  lojaId: number;
  toId: string;
  resposta: string;
}) {
  const { data: pendente } = await db
    .from("chat_ia_respostas")
    .select("id, pergunta, item_id")
    .eq("to_id", opts.toId)
    .eq("loja_id", opts.lojaId)
    .eq("enviada_automaticamente", false)
    .eq("aprendida", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!pendente) return;

  await db.from("chat_conhecimento").insert({
    loja_id: opts.lojaId,
    pergunta: pendente.pergunta,
    resposta: opts.resposta,
    origem: "aprendida",
    ativo: true,
    // Se a pergunta pendente era sobre um produto (SKU) específico, a
    // resposta aprendida fica atrelada a ele — não vira genérica pra qualquer
    // anúncio. Sem produto na pergunta original, continua geral da loja.
    item_id: pendente.item_id ?? null,
  });

  await db.from("chat_ia_respostas").update({ aprendida: true }).eq("id", pendente.id);
}

export type ResultadoChatsPendentes =
  | { ok: true; lojas: Array<{ loja_id: number; pendentes: number; respondidas: number; escaladas: number }> }
  | { ok: false; error: string };

/** Sob demanda (o dono clica no botão): varre as conversas pendentes de cada
 * loja e tenta responder com a IA mesmo as que ficaram sem resposta por a IA
 * estar desativada (ou serem de antes da ativação). Nunca ignora o toggle
 * ativo/inativo nem a chave — só a trava de data. */
export async function responderChatsPendentes(lojaIds: number[]): Promise<ResultadoChatsPendentes> {
  try {
    const resumos: Array<{ loja_id: number; pendentes: number; respondidas: number; escaladas: number }> = [];

    for (const lojaId of lojaIds) {
      const conversasResp = await listarConversas(lojaId, true, { paginarTudo: true });
      if (!conversasResp.ok) {
        resumos.push({ loja_id: lojaId, pendentes: 0, respondidas: 0, escaladas: 0 });
        continue;
      }
      const pendentes = conversasResp.conversas.filter((c) => c.pendente);
      let respondidas = 0;
      let escaladas = 0;

      const { data: lojaRow } = await db.from("lojas").select("nome").eq("id", lojaId).maybeSingle();

      for (const conv of pendentes) {
        try {
          const historicoResp = await listarMensagens(conv.conversation_id, conv.to_id, lojaId);
          const mensagens = historicoResp.ok ? historicoResp.mensagens : [];
          if (mensagens.length === 0) continue;

          const ultimaDoComprador = [...mensagens].reverse().find((m) => !m.de_loja);
          if (!ultimaDoComprador) continue;

          const historico = mensagens.map((m) => ({ de_loja: m.de_loja, texto: m.texto, em: m.em }));
          const card = [...mensagens].reverse().find((m) => !m.de_loja && (m.order_sn || m.item_id));
          const orderSn = card?.order_sn ?? null;
          let itemIdConversa = card?.item_id ?? null;
          let pedido:
            | { status: string | null; data_criacao_pedido: string | null; cancelamento?: { motivo: string; por: string | null } | null }
            | null = null;
          if (orderSn) {
            const { data } = await db
              .from("pedidos")
              .select("status, data_criacao_pedido, payload")
              .eq("loja_id", lojaId)
              .eq("order_sn", orderSn)
              .maybeSingle();
            if (data) {
              pedido = {
                status: data.status ?? null,
                data_criacao_pedido: data.data_criacao_pedido ?? null,
                cancelamento: motivoCancelamento(data.payload),
              };
            }
            if (!itemIdConversa) {
              const { data: itens } = await db
                .from("pedido_itens")
                .select("item_id")
                .eq("loja_id", lojaId)
                .eq("order_sn", orderSn)
                .not("item_id", "is", null)
                .limit(5);
              const ids = [...new Set((itens ?? []).map((x: any) => Number(x.item_id)))];
              if (ids.length === 1) itemIdConversa = ids[0] as number;
            }
          }

          // O comprador pode ter mandado mais de uma mensagem sem resposta
          // nenhuma (ex.: a pergunta de verdade, depois um "Ola" de cobrança)
          // — pegar só a última perde a pergunta real. Junta tudo que ele
          // mandou desde a última vez que a loja falou alguma coisa.
          const mensagensFinais: typeof mensagens = [];
          for (let i = mensagens.length - 1; i >= 0; i--) {
            if (mensagens[i].de_loja) break;
            mensagensFinais.unshift(mensagens[i]);
          }
          // "texto" de card sem conteúdo real vem como "[tipo]" (ver listarMensagens)
          // — não é pergunta nenhuma, não pode ir pro modelo como se fosse.
          const textosReais = mensagensFinais
            .map((m) => m.texto.trim())
            .filter((t) => t.length > 0 && !/^\[.+\]$/.test(t));
          const perguntaTexto =
            textosReais.length > 0
              ? textosReais.join("\n")
              : ultimaDoComprador.tipo === "order"
                ? "[O comprador abriu a conversa pelo cartão do pedido, sem escrever nada. Ele quer saber a situação do pedido — se já foi enviado, prazo de envio etc.]"
                : "[O comprador abriu a conversa pelo anúncio do produto, sem escrever nada. Ainda não fez nenhuma pergunta — provavelmente só está iniciando o contato.]";
          const semPerguntaAinda = abriuSoPeloAnuncio(ultimaDoComprador.tipo, textosReais.length > 0, mensagens);

          const resultado = await responderComIA({
            lojaId,
            conversationId: conv.conversation_id,
            toId: conv.to_id,
            comprador: conv.to_name ?? "Comprador",
            perguntaTexto,
            historico,
            lojaNome: lojaRow?.nome ?? null,
            contexto: {
              itemId: itemIdConversa,
              orderSn,
              pedido,
              mensagemId: ultimaDoComprador.id || `${conv.conversation_id}-pendente`,
              mensagemEm: ultimaDoComprador.em ?? new Date().toISOString(),
            },
            ignorarAtivacao: true,
            semPerguntaAinda,
          });

          // responderComIA já manda de verdade pra Shopee quando decide
          // autoSend — não manda de novo aqui (faria o comprador receber a
          // mesma resposta duas vezes).
          if (resultado.ok && resultado.autoSend) {
            respondidas++;
          } else if (resultado.ok) {
            escaladas++;
          }
        } catch {
          // Uma conversa com erro não pode travar as demais.
        }
      }

      resumos.push({ loja_id: lojaId, pendentes: pendentes.length, respondidas, escaladas });
    }

    return { ok: true, lojas: resumos };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
