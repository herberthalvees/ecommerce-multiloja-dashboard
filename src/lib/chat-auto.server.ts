// Server-only: atendimento automático do chat Shopee.
// Responde só com respostas já cadastradas; o resto vai para humano com aviso no grupo do WhatsApp.
import { streamResponse, GatewayError } from "@lovable.dev/ai-gateway";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enviarMensagem, listarMensagens, type Conversa } from "./chat.server";
import {
  decidir,
  lerClassificacao,
  soTexto,
  MENSAGEM_HUMANO,
  SILENCIO_APOS_HUMANO_MS,
  ASSUNTO_COMPAT,
  type AssuntoAuto,
  type Classificacao,
  type CompatAuto,
} from "./chat-auto";

export async function chatAutoAtivo() {
  const { data } = await supabaseAdmin.from("config").select("chat_auto_ativo").eq("id", 1).maybeSingle();
  return Boolean((data as { chat_auto_ativo?: boolean } | null)?.chat_auto_ativo);
}

async function regrasDono() {
  const { data } = await supabaseAdmin.from("config").select("chat_auto_regras").eq("id", 1).maybeSingle();
  return ((data as { chat_auto_regras?: string } | null)?.chat_auto_regras ?? "").trim().slice(0, 4000);
}

export async function compatAtivo() {
  const { data } = await supabaseAdmin.from("config").select("chat_auto_compat_ativo").eq("id", 1).maybeSingle();
  return (data as { chat_auto_compat_ativo?: boolean } | null)?.chat_auto_compat_ativo !== false;
}

/** Fatos ativos de compatibilidade do anúncio, sempre da mesma loja. */
export async function carregarCompat(lojaId: number, itemId: number): Promise<CompatAuto[]> {
  const { data, error } = await supabaseAdmin
    .from("chat_auto_compat")
    .select("id, moto, serve, observacao")
    .eq("loja_id", lojaId)
    .eq("item_id", itemId)
    .eq("ativo", true)
    .limit(200);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function carregarAssuntos(): Promise<AssuntoAuto[]> {
  const { data, error } = await supabaseAdmin
    .from("chat_auto_assuntos")
    .select("id, titulo, quando_usar, resposta")
    .eq("ativo", true)
    .order("ordem");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function classificar(
  historico: { de_loja: boolean; texto: string; tipo: string }[],
  assuntos: AssuntoAuto[],
  compat: CompatAuto[] | null,
): Promise<Classificacao | null> {
  const lista = assuntos.map((a) => ({ id: a.id, assunto: a.titulo, quando_usar: a.quando_usar }));
  if (compat) {
    lista.push({
      id: ASSUNTO_COMPAT,
      assunto: "Compatibilidade com moto",
      quando_usar: "O comprador pergunta se o produto serve, encaixa ou funciona em uma moto específica.",
    });
  }
  const conversa = historico
    .slice(-10)
    .map((m) => `${m.de_loja ? "LOJA" : "COMPRADOR"}: ${m.tipo === "item" ? "[abriu o chat pelo anúncio]" : m.texto}`)
    .join("\n");
  const regras = await regrasDono();
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    instructions:
      "Você classifica mensagens de compradores da Shopee em UM dos assuntos cadastrados. " +
      "Escolha um assunto só quando a resposta pronta dele responde por completo as últimas mensagens do COMPRADOR. " +
      "Se o comprador perguntar algo fora da lista, fizer mais de uma pergunta de assuntos diferentes, pedir informação técnica do produto, " +
      "ou houver qualquer dúvida, use assunto_id null. certeza vai de 0 a 1. " +
      `Para "${ASSUNTO_COMPAT}": compat_id é o id da moto da lista de compatibilidade que é a MESMA moto perguntada ` +
      "(mesma marca, modelo e cilindrada; se o comprador disse o ano, o cadastro precisa valer para esse ano). " +
      "Se a moto não estiver na lista ou não der para ter certeza, use compat_id null. Fora desse assunto, compat_id null." +
      (regras ? `\n\nRegras do dono da loja (seguir sempre, mas nunca escrever texto novo):\n${regras}` : ""),
    input: [
      {
        role: "user",
        content: `Assuntos:\n${JSON.stringify(lista)}\n\n${compat ? `Compatibilidade cadastrada deste anúncio:\n${JSON.stringify(compat.map((f) => ({ id: f.id, moto: f.moto, serve: f.serve })))}\n\n` : ""}Conversa (mais recente por último):\n${conversa}`,
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "classificacao",
        strict: true,
        schema: {
          type: "object",
          properties: {
            assunto_id: { type: ["string", "null"] },
            certeza: { type: "number" },
            compat_id: { type: ["string", "null"] },
          },
          required: ["assunto_id", "certeza", "compat_id"],
          additionalProperties: false,
        },
      },
    },
  });
  let texto = "";
  for await (const ev of stream) {
    if (ev.type === "response.output_text.delta") texto += ev.delta;
  }
  return lerClassificacao(texto);
}

async function avisarGrupo(info: { loja?: string; comprador: string; texto: string; motivo: string }) {
  const { data: cfg } = await supabaseAdmin.from("config").select("webhook_whatsapp_url").eq("id", 1).maybeSingle();
  const url = cfg?.webhook_whatsapp_url?.trim();
  if (!url) return "webhook do WhatsApp não configurado";
  const mensagem =
    `🙋 *Atendimento humano no chat*${info.loja ? ` — ${info.loja}` : ""}\n` +
    `Comprador: ${info.comprador}\n` +
    `Mensagem: ${info.texto.slice(0, 400)}\n` +
    `Motivo: ${info.motivo}\n` +
    `Responda pelo chat da Shopee ou pelo painel.`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evento: "chat_atendimento_humano", tipo: "chat_atendimento_humano", mensagem, comprador: info.comprador, loja: info.loja ?? null, timestamp: new Date().toISOString() }),
    });
    return res.ok ? null : `WhatsApp HTTP ${res.status}`;
  } catch (e) {
    return `WhatsApp: ${(e as Error).message}`;
  }
}

/** Trata uma conversa pendente. Nunca responde duas vezes a mesma mensagem. */
export async function atenderConversa(c: Conversa, lojaId: number, lojaNome: string | undefined, assuntos: AssuntoAuto[]) {
  const hist = await listarMensagens(c.conversation_id, c.to_id, lojaId);
  if (!hist.ok) return "erro";
  const msgs = hist.mensagens;
  if (msgs.length === 0 || msgs[msgs.length - 1].de_loja) return "ignorado";

  // Últimas mensagens seguidas do comprador (ele pode mandar várias de uma vez).
  let i = msgs.length - 1;
  while (i > 0 && !msgs[i - 1].de_loja) i--;
  const doCliente = msgs.slice(i);
  const ultima = doCliente[doCliente.length - 1];
  const textoCliente = doCliente.filter((m) => m.tipo !== "item").map((m) => m.texto).join("\n");

  // Conversa já entregue para humano recentemente: o robô não se mete.
  const desde = new Date(Date.now() - SILENCIO_APOS_HUMANO_MS).toISOString();
  const { data: humanoRecente } = await supabaseAdmin
    .from("chat_auto_registros")
    .select("id")
    .eq("loja_id", lojaId)
    .eq("conversation_id", c.conversation_id)
    .eq("decisao", "humano")
    .gte("created_at", desde)
    .limit(1);
  if (humanoRecente && humanoRecente.length > 0) return "aguardando humano";

  // Reserva a mensagem (chave única) antes de agir.
  const { data: reserva, error: errReserva } = await supabaseAdmin
    .from("chat_auto_registros")
    .insert({ loja_id: lojaId, conversation_id: c.conversation_id, mensagem_id: ultima.id || String(ultima.em), comprador: c.to_name, texto_cliente: textoCliente.slice(0, 2000) })
    .select("id")
    .maybeSingle();
  if (errReserva || !reserva) return "já tratado";

  let classif: Classificacao | null = null;
  let erroIa: string | null = null;
  let compatCarregado: CompatAuto[] = [];
  // Anúncio da conversa: o card mais recente (o comprador abre o chat pelo produto).
  const itemId = [...msgs].reverse().find((m) => m.item_id)?.item_id ?? null;
  if (soTexto(doCliente) && (assuntos.length > 0 || itemId)) {
    try {
      const compat = itemId && (await compatAtivo()) ? await carregarCompat(lojaId, itemId) : null;
      classif = await classificar(msgs, assuntos, compat);
      if (classif) compatCarregado = compat ?? [];
    } catch (e) {
      erroIa = e instanceof GatewayError ? `IA: ${e.code}` : `IA: ${(e as Error).message}`;
    }
  }
  const decisao = soTexto(doCliente) ? decidir(classif, assuntos, compatCarregado) : { tipo: "humano" as const, motivo: "cliente mandou foto, vídeo ou outro anexo" };

  if (decisao.tipo === "responder") {
    const env = await enviarMensagem({ toId: c.to_id, texto: decisao.assunto.resposta, conversationId: c.conversation_id, comprador: c.to_name, lojaId });
    if (env.ok) {
      await supabaseAdmin.from("chat_auto_registros").update({ decisao: "respondido", assunto_id: decisao.assunto.id, assunto_titulo: decisao.assunto.titulo, resposta: decisao.assunto.resposta }).eq("id", reserva.id);
      return "respondido";
    }
    // Falhou o envio: chama humano para não deixar o cliente sem resposta.
    return await encaminhar(reserva.id, c, lojaId, lojaNome, textoCliente, `falha ao enviar resposta automática (${env.error})`);
  }
  if (decisao.tipo === "compat") {
    const env = await enviarMensagem({ toId: c.to_id, texto: decisao.texto, conversationId: c.conversation_id, comprador: c.to_name, lojaId });
    if (env.ok) {
      await supabaseAdmin.from("chat_auto_registros").update({ decisao: "respondido", assunto_titulo: `Compatibilidade: ${decisao.fato.moto}`, resposta: decisao.texto }).eq("id", reserva.id);
      return "respondido";
    }
    return await encaminhar(reserva.id, c, lojaId, lojaNome, textoCliente, `falha ao enviar resposta automática (${env.error})`);
  }
  return await encaminhar(reserva.id, c, lojaId, lojaNome, textoCliente, erroIa ?? decisao.motivo);
}

async function encaminhar(registroId: string, c: Conversa, lojaId: number, lojaNome: string | undefined, texto: string, motivo: string) {
  const env = await enviarMensagem({ toId: c.to_id, texto: MENSAGEM_HUMANO, conversationId: c.conversation_id, comprador: c.to_name, lojaId });
  const erroWhats = await avisarGrupo({ loja: lojaNome, comprador: c.to_name || "Comprador", texto, motivo });
  const erros = [env.ok ? null : `chat: ${env.error}`, erroWhats].filter(Boolean).join("; ");
  await supabaseAdmin.from("chat_auto_registros").update({ decisao: "humano", resposta: env.ok ? MENSAGEM_HUMANO : null, erro: erros ? `${motivo} | ${erros}` : motivo }).eq("id", registroId);
  return "humano";
}
