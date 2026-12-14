// Server-only: importa o histórico real de conversas do chat da Shopee pra
// base de conhecimento da IA (chat_conhecimento). A loja já respondeu
// milhares de perguntas de verdade — isso aproveita essas respostas em vez
// de a IA começar do zero.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { comRetry } from "./chat.server";
import { getConversationList, getChatMessages } from "./shopee.server";

const db = supabaseAdmin as any;

// Tempo máximo entre a pergunta do comprador e a resposta da loja pra
// considerar que uma respondeu a outra (perguntas muito antigas sem
// resposta nesse intervalo não viram par).
const JANELA_RESPOSTA_MS = 6 * 60 * 60_000;
const MAX_PAGINAS_CONVERSAS = 15;
const MAX_CONVERSAS_POR_LOJA = 300;
const MAX_PARES_POR_LOJA = 400;

type ParQA = { pergunta: string; resposta: string };
type ResumoLoja = {
  loja_id: number;
  conversas_analisadas: number;
  pares_encontrados: number;
  inseridos: number;
  duplicados: number;
};

/** Busca TODAS as conversas da loja (não só as 25 mais recentes), paginando
 * pelo cursor de tempo da Shopee, até um limite seguro de páginas. */
async function listarTodasConversas(lojaId: number): Promise<{ conversation_id: string; to_id: string }[]> {
  const vistas: { conversation_id: string; to_id: string }[] = [];
  let cursor: string | undefined;
  for (let pagina = 0; pagina < MAX_PAGINAS_CONVERSAS; pagina++) {
    const r = await comRetry(
      (c, id) => getConversationList(c.access_token, c.shop_id, id, { pageSize: 25, nextTimestampNano: cursor }),
      lojaId,
    );
    if (!r.ok) break;
    const resp = (r.data as any)?.response ?? {};
    const lista = (resp.conversations ?? []) as any[];
    for (const c of lista) {
      const conversation_id = String(c.conversation_id ?? "");
      const to_id = String(c.to_id ?? "");
      if (conversation_id && to_id) vistas.push({ conversation_id, to_id });
    }
    if (vistas.length >= MAX_CONVERSAS_POR_LOJA) break;
    const proximoCursor = resp.next_timestamp_nano ? String(resp.next_timestamp_nano) : null;
    if (!resp.more || !proximoCursor || lista.length === 0) break;
    cursor = proximoCursor;
  }
  return vistas.slice(0, MAX_CONVERSAS_POR_LOJA);
}

/** Busca as mensagens da conversa (a API da Shopee pra chat não pagina pra
 * trás nessa rota, só devolve as mais recentes até o page_size pedido). */
async function listarMensagensCompletas(lojaId: number, conversationId: string): Promise<any[]> {
  let shopId = 0;
  const r = await comRetry((c, id) => {
    shopId = c.shop_id;
    return getChatMessages(c.access_token, c.shop_id, id, conversationId, 100);
  }, lojaId);
  if (!r.ok) return [];
  const brutas = ((r.data as any)?.response?.messages ?? []) as any[];
  return brutas.map((m) => ({ ...m, __shop_id: shopId }));
}

/** Extrai pares pergunta (comprador) -> resposta (loja) de uma conversa,
 * exigindo texto de verdade dos dois lados dentro da janela de tempo. */
function extrairPares(mensagensBrutas: any[], shopId: number): ParQA[] {
  const msgs = mensagensBrutas
    .map((m) => {
      const from = String(m.from_id ?? "");
      const deLoja = !!(from && Number(from) === shopId);
      const texto = typeof m.content?.text === "string" ? m.content.text.trim() : "";
      const em = Number(m.created_timestamp ?? 0);
      return { deLoja, texto, em, tipo: String(m.message_type ?? "") };
    })
    .filter((m) => m.tipo === "text" && m.texto.length > 0)
    .sort((a, b) => a.em - b.em);

  const pares: ParQA[] = [];
  let perguntaPendente: { texto: string; em: number } | null = null;
  for (const m of msgs) {
    if (!m.deLoja) {
      // Comprador escreveu de novo antes da loja responder: fica só a última.
      perguntaPendente = { texto: m.texto, em: m.em };
      continue;
    }
    if (perguntaPendente) {
      const diffMs = Math.abs(m.em - perguntaPendente.em) / 1e6; // nanossegundos -> ms
      if (diffMs <= JANELA_RESPOSTA_MS && m.texto.length >= 8 && m.texto.length <= 2000) {
        pares.push({ pergunta: perguntaPendente.texto.slice(0, 500), resposta: m.texto });
      }
      perguntaPendente = null;
    }
  }
  return pares;
}

export type ResultadoImportacao = { ok: true; lojas: ResumoLoja[] } | { ok: false; error: string };

/** Varre o histórico real do chat da Shopee e transforma pergunta+resposta
 * já trocadas de verdade em conhecimento ativo pra IA — idempotente, pode
 * rodar de novo sem duplicar (compara pelo texto da resposta). */
export async function importarHistoricoChat(lojaIds: number[]): Promise<ResultadoImportacao> {
  try {
    const resultados: ResumoLoja[] = [];

    for (const lojaId of lojaIds) {
      const { data: existentes } = await db
        .from("chat_conhecimento")
        .select("resposta")
        .or(`loja_id.is.null,loja_id.eq.${lojaId}`);
      const jaExiste = new Set<string>((existentes ?? []).map((e: any) => String(e.resposta ?? "").trim()));

      const conversas = await listarTodasConversas(lojaId);
      let paresEncontrados = 0;
      let inseridos = 0;
      let duplicados = 0;

      for (const conv of conversas) {
        if (inseridos >= MAX_PARES_POR_LOJA) break;
        let brutas: any[] = [];
        try {
          brutas = await listarMensagensCompletas(lojaId, conv.conversation_id);
        } catch {
          continue;
        }
        if (brutas.length === 0) continue;
        const shopId = Number(brutas[0]?.__shop_id ?? 0);
        if (!shopId) continue;
        const pares = extrairPares(brutas, shopId);
        paresEncontrados += pares.length;

        for (const par of pares) {
          if (inseridos >= MAX_PARES_POR_LOJA) break;
          const chave = par.resposta.trim();
          if (jaExiste.has(chave)) {
            duplicados++;
            continue;
          }
          jaExiste.add(chave);
          const { error } = await db.from("chat_conhecimento").insert({
            loja_id: lojaId,
            pergunta: par.pergunta,
            resposta: par.resposta,
            categoria: "histórico",
            origem: "aprendida",
            ativo: true,
          });
          if (!error) inseridos++;
        }
      }

      resultados.push({
        loja_id: lojaId,
        conversas_analisadas: conversas.length,
        pares_encontrados: paresEncontrados,
        inseridos,
        duplicados,
      });
    }

    return { ok: true, lojas: resultados };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
