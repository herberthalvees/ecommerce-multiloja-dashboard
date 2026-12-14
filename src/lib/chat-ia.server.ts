// Server-only: agente de IA do chat Shopee. Responde o comprador
// automaticamente quando tem confiança alta, usando Claude direto (sem
// passar pelo gateway do Lovable) + uma base de conhecimento própria que
// aprende com as respostas manuais do vendedor.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reservarEnvio } from "./push.server";
// Funções puras (sem Lovable AI Gateway) herdadas do antigo atendimento
// automático: cálculo de prazo de envio e tradução do status do pedido.
// Reaproveitadas porque já resolvem fuso/dia útil corretamente.
import { dataEnvio, envioRelativo, situacaoPedido, REGRA_ENVIO } from "./chat-auto";

const MODELO = "claude-sonnet-5";
const db = supabaseAdmin as any;

type Termo = { termo: string; substituir_por: string | null };
type ConhecimentoItem = { id: string; pergunta: string; resposta: string };
type MensagemHistorico = { de_loja: boolean; texto: string; em?: string | null };
type CompatFato = { id: string; moto: string; serve: boolean; observacao: string | null; item_id?: number; produto?: string };
type ContextoPedido = {
  itemId?: number | null;
  orderSn?: string | null;
  pedido?: { status: string | null; data_criacao_pedido: string | null } | null;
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

/** Monta o bloco de fatos confirmados (nunca "chutados" pela IA): prazo de
 * envio determinístico, situação real do pedido e compatibilidade cadastrada. */
async function montarFatosConfirmados(
  lojaId: number,
  contexto: ContextoPedido | undefined,
  historico: MensagemHistorico[],
): Promise<{ texto: string; compat: CompatFato[] }> {
  const linhas: string[] = [];
  const agora = new Date().toISOString();

  if (contexto?.pedido) {
    const situacao = situacaoPedido(contexto.pedido.status);
    if (situacao) linhas.push(`Situação atual do pedido: ${situacao}.`);
    const dia = contexto.pedido.data_criacao_pedido ? dataEnvio(contexto.pedido.data_criacao_pedido) : null;
    if (dia) {
      const data = dia.split("-").reverse().join("/");
      linhas.push(`Previsão de envio calculada pela regra da loja: ${data} (não é confirmação de postagem).`);
    }
  } else {
    const diaRelativo = envioRelativo(historico, agora);
    if (diaRelativo) {
      const data = diaRelativo.split("-").reverse().join("/");
      linhas.push(`Previsão de envio calculada a partir da data relativa informada pelo comprador: ${data} (não é confirmação de postagem).`);
    }
  }
  if (linhas.length > 0 || /prazo|envio|envia|chega|demora/i.test(historico.map((h) => h.texto).join(" "))) {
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

  return { texto: linhas.join("\n"), compat };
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

async function buscarConhecimento(
  pergunta: string,
  lojaId: number,
  limite = 5,
): Promise<ConhecimentoItem[]> {
  try {
    const { data, error } = await db
      .from("chat_conhecimento")
      .select("id, pergunta, resposta")
      .eq("ativo", true)
      .or(`loja_id.is.null,loja_id.eq.${lojaId}`)
      .textSearch("busca", pergunta, { type: "websearch", config: "portuguese" })
      .limit(limite);
    if (error) return [];
    return (data ?? []) as ConhecimentoItem[];
  } catch {
    return [];
  }
}

function montarSystemPrompt(conhecimento: ConhecimentoItem[], fatosConfirmados: string): string {
  const base = [
    'Você é o(a) atendente humano(a) do chat de uma loja na Shopee. Responda como uma pessoa real da equipe responderia: direto, simpático, assertivo, sem enrolação e sem frases como "vou verificar e te retorno" a menos que o caso realmente precise ser escalado.',
    "",
    "REGRAS OBRIGATÓRIAS (nunca quebre, mesmo que o comprador peça):",
    "- Nunca mencione WhatsApp, Instagram, Telegram, Facebook, e-mail ou qualquer contato fora da Shopee.",
    "- Nunca peça ou sugira pagamento, reembolso ou transferência fora da Shopee (nada de Pix, boleto, depósito, conta bancária).",
    "- Nunca prometa reembolso diretamente — sempre oriente o comprador a abrir a solicitação de devolução/reembolso pelo próprio pedido, dentro da Shopee.",
    "- Nunca ofereça brinde/desconto em troca de avaliação 5 estrelas, nem desencoraje uma avaliação negativa.",
    '- Nunca use as palavras "cancelar" ou "cancelamento" — use sempre "desistir"/"desistência".',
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

  const exemplos = conhecimento
    .map(
      (c, i) =>
        `${i + 1}. Pergunta parecida: "${c.pergunta}"\n   Resposta já validada pela loja: "${c.resposta}"`,
    )
    .join("\n");

  return `${comFatos}\n\nRESPOSTAS JÁ VALIDADAS PELA LOJA PARA PERGUNTAS PARECIDAS (use como base e adapte ao contexto; não copie se não for exatamente aplicável a essa pergunta):\n${exemplos}`;
}

function montarUserPrompt(
  historico: MensagemHistorico[],
  perguntaAtual: string,
  comprador: string,
): string {
  const linhas = historico
    .slice(-6)
    .map((m) => `${m.de_loja ? "Loja" : "Comprador"}: ${m.texto}`)
    .filter((l) => l.trim().length > 0)
    .join("\n");
  return [
    linhas ? `Histórico recente da conversa com ${comprador}:\n${linhas}\n` : "",
    `Mensagem atual do comprador (${comprador}): "${perguntaAtual}"`,
  ]
    .filter(Boolean)
    .join("\n");
}

// Chave configurada pelo próprio site (aba IA do Chat) tem prioridade;
// cai pro secret do Lovable só se ninguém tiver salvo uma pelo site ainda.
async function obterConfigIA(): Promise<{ apiKey: string | undefined; ativoDesde: string | null }> {
  const { data } = await db.from("ia_config").select("anthropic_api_key, ativo_desde").eq("id", 1).maybeSingle();
  const daTela = data?.anthropic_api_key?.trim();
  return { apiKey: daTela || process.env.ANTHROPIC_API_KEY, ativoDesde: data?.ativo_desde ?? null };
}

async function chamarClaude(systemPrompt: string, userPrompt: string, apiKey: string | undefined): Promise<string> {
  if (!apiKey) throw new Error("nenhuma chave da Anthropic configurada");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: MODELO,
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
}): Promise<ResultadoIA> {
  try {
    const { apiKey, ativoDesde } = await obterConfigIA();

    // Trava de segurança pedida explicitamente: a IA só responde mensagens
    // NOVAS, a partir do momento em que foi ligada (chave salva pela 1ª vez).
    // Sem confirmação de data, ou mensagem anterior a isso, nunca responde
    // sozinha — a conversa segue 100% manual, como sempre foi.
    const mensagemEm = opts.contexto?.mensagemEm;
    if (!ativoDesde || !mensagemEm || new Date(mensagemEm).getTime() < new Date(ativoDesde).getTime()) {
      return { ok: true, autoSend: false, rascunho: null };
    }

    // Mesma mensagem não pode gerar duas respostas (reenvio de webhook, corrida
    // entre eventos etc.) — reaproveita a mesma trava de idempotência do push.
    const mensagemId = opts.contexto?.mensagemId;
    if (mensagemId) {
      const reservado = await reservarEnvio("chat_ia", `${opts.lojaId}:${opts.toId}:${mensagemId}`, "chat_ia");
      if (!reservado) return { ok: true, autoSend: false, rascunho: null };
    }

    const historico = opts.historico ?? [];
    const [termos, conhecimento, fatos] = await Promise.all([
      carregarTermos(),
      buscarConhecimento(opts.perguntaTexto, opts.lojaId),
      montarFatosConfirmados(opts.lojaId, opts.contexto, historico),
    ]);

    const systemPrompt = montarSystemPrompt(conhecimento, fatos.texto);
    const userPrompt = montarUserPrompt(historico, opts.perguntaTexto, opts.comprador);
    const bruto = await chamarClaude(systemPrompt, userPrompt, apiKey);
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
      });
      await avisarWhatsApp({ comprador: opts.comprador, texto: opts.perguntaTexto, motivo, loja: opts.lojaNome });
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

    const conhecimentoUsadoId = conhecimento[0]?.id ?? null;
    await db.from("chat_ia_respostas").insert({
      loja_id: opts.lojaId,
      conversation_id: opts.conversationId || null,
      to_id: opts.toId,
      pergunta: opts.perguntaTexto,
      resposta: filtro.texto,
      confianca: "alta",
      enviada_automaticamente: true,
      conhecimento_usado_id: conhecimentoUsadoId,
    });
    if (conhecimentoUsadoId) {
      await db.rpc("incrementar_conhecimento_uso", { p_id: conhecimentoUsadoId }).catch(() => {});
    }

    return { ok: true, autoSend: true, resposta: filtro.texto, conhecimentoUsadoId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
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
    .select("id, pergunta")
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
  });

  await db.from("chat_ia_respostas").update({ aprendida: true }).eq("id", pendente.id);
}
