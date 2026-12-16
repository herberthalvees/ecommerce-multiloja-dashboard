import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { exigirDono } from "@/lib/dono-middleware";

function validarLojaId(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export const listarConversasShopee = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data?: { lojaId?: number }) => ({ lojaId: validarLojaId(data?.lojaId) }))
  .handler(async ({ data }) => {
    try {
      const { listarConversas } = await import("./chat.server");
      return await listarConversas(data.lojaId);
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
    }
  });

export const listarMensagensShopee = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { conversationId: string; buyerId?: string; lojaId?: number }) => {
    const id = String(data?.conversationId ?? "").trim();
    if (!/^\d{1,32}$/.test(id)) throw new Error("conversa inválida");
    const buyerId = String(data?.buyerId ?? "").trim();
    return {
      conversationId: id,
      buyerId: /^\d{1,32}$/.test(buyerId) ? buyerId : undefined,
      lojaId: validarLojaId(data?.lojaId),
    };
  })
  .handler(async ({ data }) => {
    const { listarMensagens } = await import("./chat.server");
    return await listarMensagens(data.conversationId, data.buyerId, data.lojaId);
  });

export const enviarMensagemShopee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator(
    (data: {
      toId: string;
      texto: string;
      conversationId?: string;
      comprador?: string;
      lojaId?: number;
    }) => {
      const toId = String(data?.toId ?? "").trim();
      const texto = String(data?.texto ?? "").trim();
      if (!/^\d{1,32}$/.test(toId)) throw new Error("destinatário inválido");
      if (texto.length < 1 || texto.length > 2000)
        throw new Error("mensagem deve ter entre 1 e 2000 caracteres");
      const conversationId = String(data?.conversationId ?? "").trim();
      return {
        toId,
        texto,
        conversationId: /^\d{1,32}$/.test(conversationId) ? conversationId : undefined,
        comprador: typeof data?.comprador === "string" ? data.comprador.slice(0, 120) : undefined,
        lojaId: validarLojaId(data?.lojaId),
      };
    },
  )
  .handler(async ({ data }) => {
    const { enviarMensagem } = await import("./chat.server");
    return await enviarMensagem(data);
  });

// Chave da Anthropic usada pelo agente de IA do chat, configurável pelo
// próprio site em vez de secret do Lovable — assim trocar é só colar e
// salvar de novo, sem precisar publicar nada. Nunca volta pro cliente
// depois de salva: só dá pra saber se está ou não configurada.
export const statusChaveAnthropic = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data } = await db
      .from("ia_config")
      .select("anthropic_api_key, ativo, modelo")
      .eq("id", 1)
      .maybeSingle();
    return {
      configurada: Boolean(data?.anthropic_api_key?.trim()),
      // Coluna nova com default true: só conta como desligada se setada explicitamente false.
      ativo: data?.ativo !== false,
      modelo: data?.modelo?.trim() || "claude-sonnet-5",
    };
  });

// Deixa o dono trocar o modelo da Anthropic usado nas respostas automáticas
// sem precisar publicar nada — ex.: testar o Haiku (mais barato) e voltar
// pro Sonnet se a qualidade das respostas cair.
// Mesma lista de src/lib/chat-ia.server.ts (MODELOS_DISPONIVEIS) — duplicada
// aqui só com os valores aceitos, pra não precisar de import assíncrono
// dentro do validador síncrono do createServerFn.
const MODELOS_IA_VALIDOS = ["claude-sonnet-5", "claude-haiku-5-5", "claude-opus-5-5"];

export const definirModeloIA = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { modelo: string }) => {
    const modelo = String(data?.modelo ?? "").trim();
    if (!MODELOS_IA_VALIDOS.includes(modelo)) throw new Error("modelo inválido");
    return { modelo };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { error } = await db.from("ia_config").upsert({ id: 1, modelo: data.modelo }, { onConflict: "id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Liga/desliga a IA do chat sem apagar a chave salva — útil pra pausar sem
// perder a configuração nem o histórico aprendido.
export const definirIaAtiva = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { ativo: boolean }) => ({ ativo: Boolean(data?.ativo) }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { error } = await db.from("ia_config").upsert({ id: 1, ativo: data.ativo }, { onConflict: "id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Sob demanda (o dono clica): responde agora as conversas pendentes que a IA
// não respondeu sozinha — por exemplo, porque estava desativada, ou porque
// são de antes da data de ativação. Ignora só a trava de data; nunca manda
// nada se a IA estiver desligada ou sem chave configurada.
export const responderChatsPendentesIA = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .handler(async () => {
    const { listarLojasAtivas } = await import("./lojas.server");
    const { responderChatsPendentes } = await import("./chat-ia.server");
    const lojas = await listarLojasAtivas();
    if (lojas.length === 0) return { ok: false as const, error: "nenhuma loja ativa cadastrada" };
    return await responderChatsPendentes(lojas.map((l) => l.id));
  });

// Importa o histórico real de conversas do chat (perguntas do comprador que
// já foram respondidas de verdade por um humano) pra base de conhecimento
// da IA. Botão manual, pra rodar de novo quando quiser (ex.: pegar mais
// conversas além do limite de segurança por execução) — é idempotente.
export const importarHistoricoChatIA = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .handler(async () => {
    const { listarLojasAtivas } = await import("./lojas.server");
    const { importarHistoricoChat } = await import("./chat-historico.server");
    const lojas = await listarLojasAtivas();
    if (lojas.length === 0) return { ok: false as const, error: "nenhuma loja ativa cadastrada" };
    return await importarHistoricoChat(lojas.map((l) => l.id));
  });

// Roda a importação de histórico sozinha, só na 1ª vez (controlado por
// ia_config.historico_importado_em) — chamado ao abrir a aba Automático,
// sem precisar de nenhum clique. Nas vezes seguintes só confirma que já
// rodou e retorna na hora.
export const garantirHistoricoImportado = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: atual } = await db.from("ia_config").select("historico_importado_em").eq("id", 1).maybeSingle();
    if (atual?.historico_importado_em) return { ok: true as const, jaRodou: true as const };

    const { listarLojasAtivas } = await import("./lojas.server");
    const { importarHistoricoChat } = await import("./chat-historico.server");
    const lojas = await listarLojasAtivas();
    const resultado = lojas.length > 0 ? await importarHistoricoChat(lojas.map((l) => l.id)) : { ok: true as const, lojas: [] };

    // Marca como feito mesmo se der erro parcial — nunca reprocessa sozinho
    // de novo; se precisar repetir, o botão manual continua disponível.
    await db.from("ia_config").upsert({ id: 1, historico_importado_em: new Date().toISOString() }, { onConflict: "id" });

    return { ok: true as const, jaRodou: false as const, resultado };
  });

export const salvarChaveAnthropic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { chave: string }) => ({ chave: String(data?.chave ?? "").trim() }))
  .handler(async ({ data }) => {
    if (!data.chave) throw new Error("informe a chave");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    // "ativo_desde" marca a primeira ativação: a partir daqui a IA nunca
    // responde mensagem anterior a esse instante. Só é definido uma vez —
    // trocar a chave depois não empurra essa data pra frente.
    const { data: atual } = await db.from("ia_config").select("ativo_desde").eq("id", 1).maybeSingle();
    const payload: Record<string, unknown> = { id: 1, anthropic_api_key: data.chave };
    if (!atual?.ativo_desde) payload.ativo_desde = new Date().toISOString();
    const { error } = await db.from("ia_config").upsert(payload, { onConflict: "id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
