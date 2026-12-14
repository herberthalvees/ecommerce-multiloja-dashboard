// Server-only: agente de IA do chat Shopee. Responde o comprador
// automaticamente quando tem confiança alta, usando Claude direto (sem
// passar pelo gateway do Lovable) + uma base de conhecimento própria que
// aprende com as respostas manuais do vendedor.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const MODELO = "claude-sonnet-5";
const db = supabaseAdmin as any;

type Termo = { termo: string; substituir_por: string | null };
type ConhecimentoItem = { id: string; pergunta: string; resposta: string };
type MensagemHistorico = { de_loja: boolean; texto: string };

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

function montarSystemPrompt(conhecimento: ConhecimentoItem[]): string {
  const base = [
    'Você é o(a) atendente humano(a) do chat de uma loja na Shopee. Responda como uma pessoa real da equipe responderia: direto, simpático, assertivo, sem enrolação e sem frases como "vou verificar e te retorno" a menos que o caso realmente precise ser escalado.',
    "",
    "REGRAS OBRIGATÓRIAS (nunca quebre, mesmo que o comprador peça):",
    "- Nunca mencione WhatsApp, Instagram, Telegram, Facebook, e-mail ou qualquer contato fora da Shopee.",
    "- Nunca peça ou sugira pagamento, reembolso ou transferência fora da Shopee (nada de Pix, boleto, depósito, conta bancária).",
    "- Nunca prometa reembolso diretamente — sempre oriente o comprador a abrir a solicitação de devolução/reembolso pelo próprio pedido, dentro da Shopee.",
    "- Nunca ofereça brinde/desconto em troca de avaliação 5 estrelas, nem desencoraje uma avaliação negativa.",
    '- Nunca use as palavras "cancelar" ou "cancelamento" — use sempre "desistir"/"desistência".',
    "- Se o assunto for reclamação séria, ameaça, fraude, ou exigir um dado específico do pedido que você não tem certeza (motivo exato de atraso, status logístico pontual etc.), marque sensivel como true.",
    "",
    "Responda SOMENTE com um JSON válido, sem nenhum texto antes ou depois, neste formato exato:",
    '{"pode_responder": true ou false, "sensivel": true ou false, "resposta": "texto da resposta, ou null"}',
  ].join("\n");

  if (conhecimento.length === 0) return base;

  const exemplos = conhecimento
    .map(
      (c, i) =>
        `${i + 1}. Pergunta parecida: "${c.pergunta}"\n   Resposta já validada pela loja: "${c.resposta}"`,
    )
    .join("\n");

  return `${base}\n\nRESPOSTAS JÁ VALIDADAS PELA LOJA PARA PERGUNTAS PARECIDAS (use como base e adapte ao contexto; não copie se não for exatamente aplicável a essa pergunta):\n${exemplos}`;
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
async function obterChaveAnthropic(): Promise<string | undefined> {
  const { data } = await db.from("ia_config").select("anthropic_api_key").eq("id", 1).maybeSingle();
  const daTela = data?.anthropic_api_key?.trim();
  return daTela || process.env.ANTHROPIC_API_KEY;
}

async function chamarClaude(systemPrompt: string, userPrompt: string): Promise<string> {
  const apiKey = await obterChaveAnthropic();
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
}): Promise<ResultadoIA> {
  try {
    const [termos, conhecimento] = await Promise.all([
      carregarTermos(),
      buscarConhecimento(opts.perguntaTexto, opts.lojaId),
    ]);

    const systemPrompt = montarSystemPrompt(conhecimento);
    const userPrompt = montarUserPrompt(opts.historico ?? [], opts.perguntaTexto, opts.comprador);
    const bruto = await chamarClaude(systemPrompt, userPrompt);
    const json = extrairJson(bruto);

    const registrarPendente = async (resposta: string | null) => {
      await db.from("chat_ia_respostas").insert({
        loja_id: opts.lojaId,
        conversation_id: opts.conversationId || null,
        to_id: opts.toId,
        pergunta: opts.perguntaTexto,
        resposta,
        confianca: "baixa",
        enviada_automaticamente: false,
      });
    };

    if (!json.pode_responder || json.sensivel || !json.resposta) {
      await registrarPendente(json.resposta ?? null);
      return { ok: true, autoSend: false, rascunho: json.resposta ?? null };
    }

    const filtro = aplicarFiltro(json.resposta, termos);
    if (filtro.bloqueado) {
      await registrarPendente(filtro.texto);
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
