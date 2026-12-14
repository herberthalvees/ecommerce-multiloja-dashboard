import { createFileRoute } from "@tanstack/react-router";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const TIPOS_EVENTO: Record<number, string> = {
  1: "autorizacao_loja",
  2: "desautorizacao_loja",
  3: "atualizacao_status_pedido",
  4: "codigo_rastreio",
  5: "atualizacao_loja",
  6: "item_banido",
  7: "promocao_item",
  8: "alteracao_estoque_reservado",
  9: "atualizacao_promocao",
  10: "webchat",
  12: "expiracao_autorizacao",
  15: "atualizacao_rastreio",
};

function ok() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function handlePush(request: Request) {
  // IMPORTANTE: esta rota SEMPRE responde 200, mesmo em erro.
  // A Shopee desativa o push automaticamente apos falhas repetidas.
  try {
    // O corpo precisa ser lido como texto bruto.
    // Fazer parse e serializar de novo quebra a assinatura.
    const corpoBruto = await request.text();
    const assinaturaRecebida = (request.headers.get("authorization") ?? "").trim();

    const pushUrl = process.env.SHOPEE_PUSH_URL;
    if (!pushUrl) {
      console.error("secrets ausentes no webhook");
      return ok();
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(corpoBruto);
    } catch {
      payload = { corpo_nao_json: corpoBruto };
    }

    const code = Number(payload.code ?? 0);
    const shopId = payload.shop_id ? Number(payload.shop_id) : null;

    // A Shopee assina cada push com o partner_key do app dono daquela loja
    // (cada loja pode ter um app diferente) — resolve pelo shop_id do payload.
    const { verifyWebhookSignatureForShop } = await import("@/lib/shopee.server");
    const assinaturaValida = shopId
      ? await verifyWebhookSignatureForShop(shopId, pushUrl, corpoBruto, assinaturaRecebida)
      : false;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error: erroBanco } = await (supabaseAdmin.from("eventos_log") as any).insert({
      code,
      tipo_evento: TIPOS_EVENTO[code] ?? `desconhecido_${code}`,
      shop_id: shopId,
      payload,
      assinatura_valida: assinaturaValida,
    });

    if (erroBanco) {
      console.error("falha ao gravar evento", erroBanco.message);
    }

    if (!assinaturaValida) {
      console.warn("push com assinatura invalida", {
        code,
        shop_id: shopId,
        tinha_header: assinaturaRecebida.length > 0,
      });
    } else {
      console.log("push recebido", { code, shop_id: shopId });

      // code 10 = webchat: notifica quando o comprador inicia/envia mensagem.
      if (code === 10) {
        try {
          const d = (payload["data"] ?? {}) as Record<string, any>;
          const conteudo = (d["content"] ?? {}) as Record<string, any>;
          const deLoja =
            Number(d["from_shop_id"] ?? conteudo["from_shop_id"] ?? 0) > 0 ||
            String(d["from_id"] ?? "") === String(shopId ?? "");
          const tipoMsg = String(d["message_type"] ?? "").toLowerCase();
          // O chat pode começar de várias formas: texto, cartão de produto/variação
          // (comprador abriu pelo anúncio) ou cartão de pedido (abriu perguntando
          // sobre um pedido). Os três passam pela IA — ela sabe a situação real do
          // pedido, então nunca "chuta" se já foi enviado ou não.
          const ehCardContexto = ["product", "variation_card", "order"].includes(tipoMsg);
          if (!deLoja) {
            const textoReal = typeof conteudo["text"] === "string" ? conteudo["text"] : typeof d["content"] === "string" ? d["content"] : "";
            const referencia = String(
              d["message_id"] ??
                conteudo["message_id"] ??
                `${d["conversation_id"] ?? d["from_id"] ?? "chat"}-${d["created_timestamp"] ?? Date.now()}`,
            );
            const comprador = d["from_user_name"] ?? d["from_name"] ?? null;
            const conversationId = d["conversation_id"] ? String(d["conversation_id"]) : null;
            const toId = d["from_id"] ? String(d["from_id"]) : null;
            const ehTexto = tipoMsg === "text" || typeof conteudo["text"] === "string";
            const texto = textoReal.trim() ? textoReal : tipoMsg ? `[${tipoMsg}]` : "";
            const processavel = ehTexto ? textoReal.trim().length > 0 : ehCardContexto;

            // Tenta o agente de IA primeiro — só cai pra notificação (humano
            // responde manualmente) se ele não tiver confiança pra responder
            // sozinho. Qualquer falha aqui não pode quebrar o webhook.
            let respondidaPelaIa = false;
            if (shopId && toId && processavel) {
              try {
                const { lojaIdPorShopId } = await import("@/lib/lojas.server");
                const lojaId = await lojaIdPorShopId(shopId);
                if (lojaId) {
                  const { listarMensagens, enviarMensagem, nanoParaIso } = await import("@/lib/chat.server");
                  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
                  const historicoResp = conversationId
                    ? await listarMensagens(conversationId, toId, lojaId)
                    : null;
                  const mensagens = historicoResp && historicoResp.ok ? historicoResp.mensagens : [];
                  const historico = mensagens.map((m) => ({ de_loja: m.de_loja, texto: m.texto, em: m.em }));

                  // Último cartão de produto/pedido da conversa (contexto real,
                  // nunca "chutado") para a IA não perguntar o que já se sabe.
                  const card = [...mensagens].reverse().find((m) => m.de_loja === false && (m.order_sn || m.item_id));
                  const orderSn = card?.order_sn ?? null;
                  let itemId = card?.item_id ?? null;
                  let pedido:
                    | { status: string | null; data_criacao_pedido: string | null; cancelamento?: { motivo: string; por: string | null } | null }
                    | null = null;
                  if (orderSn) {
                    const { data } = await (supabaseAdmin.from("pedidos") as any)
                      .select("status, data_criacao_pedido, payload")
                      .eq("loja_id", lojaId)
                      .eq("order_sn", orderSn)
                      .maybeSingle();
                    if (data) {
                      const { motivoCancelamento } = await import("@/lib/chat-auto");
                      pedido = {
                        status: data.status ?? null,
                        data_criacao_pedido: data.data_criacao_pedido ?? null,
                        cancelamento: motivoCancelamento(data.payload),
                      };
                    }
                    if (!itemId) {
                      const { data: itens } = await (supabaseAdmin.from("pedido_itens") as any)
                        .select("item_id")
                        .eq("loja_id", lojaId)
                        .eq("order_sn", orderSn)
                        .not("item_id", "is", null)
                        .limit(5);
                      const ids = [...new Set((itens ?? []).map((x: any) => Number(x.item_id)))];
                      if (ids.length === 1) itemId = ids[0] as number;
                    }
                  }
                  const { data: lojaRow } = await (supabaseAdmin.from("lojas") as any)
                    .select("nome")
                    .eq("id", lojaId)
                    .maybeSingle();

                  // O comprador pode ter mandado mais de uma mensagem sem resposta
                  // (ex.: a pergunta de verdade, depois um "Ola" de cobrança) — pegar
                  // só a mensagem que disparou esse evento perderia a pergunta real.
                  const mensagensFinais: typeof mensagens = [];
                  for (let i = mensagens.length - 1; i >= 0; i--) {
                    if (mensagens[i].de_loja) break;
                    mensagensFinais.unshift(mensagens[i]);
                  }
                  const textosReais = mensagensFinais
                    .map((m) => m.texto.trim())
                    .filter((t) => t.length > 0 && !/^\[.+\]$/.test(t));

                  // Sem texto (comprador só abriu pelo cartão): sintetiza a pergunta
                  // implícita, pra IA usar a situação real do pedido já carregada acima
                  // em vez de deixar a conversa sem tratamento nenhum.
                  const perguntaTexto =
                    textosReais.length > 0
                      ? textosReais.join("\n")
                      : ehTexto && textoReal.trim()
                        ? textoReal
                        : tipoMsg === "order"
                          ? "[O comprador abriu a conversa pelo cartão do pedido, sem escrever nada. Ele quer saber a situação do pedido — se já foi enviado, prazo de envio etc.]"
                          : "[O comprador abriu a conversa pelo anúncio do produto, sem escrever nada. Ainda não fez nenhuma pergunta — provavelmente só está iniciando o contato.]";

                  const { abriuSoPeloAnuncio } = await import("@/lib/chat-auto");
                  const semPerguntaAinda = abriuSoPeloAnuncio(
                    tipoMsg,
                    ehTexto,
                    mensagens.map((m) => ({ de_loja: m.de_loja, texto: m.texto })),
                  );

                  const { responderComIA } = await import("@/lib/chat-ia.server");
                  const resultado = await responderComIA({
                    lojaId,
                    conversationId: conversationId ?? "",
                    toId,
                    comprador: comprador ?? "Comprador",
                    perguntaTexto,
                    historico,
                    lojaNome: lojaRow?.nome ?? null,
                    contexto: {
                      itemId,
                      orderSn,
                      pedido,
                      mensagemId: referencia,
                      mensagemEm: nanoParaIso(d["created_timestamp"]) ?? new Date().toISOString(),
                    },
                    semPerguntaAinda,
                  });

                  if (resultado.ok && resultado.autoSend) {
                    const envio = await enviarMensagem({
                      toId,
                      texto: resultado.resposta,
                      conversationId: conversationId ?? undefined,
                      comprador: comprador ?? undefined,
                      lojaId,
                      origem: "ia",
                    });
                    respondidaPelaIa = envio.ok;
                  }
                }
              } catch (e) {
                console.error("[webhook] falha no agente de IA do chat", String(e));
              }
            }

            if (!respondidaPelaIa) {
              const { notificarNovoChat } = await import("@/lib/push.server");
              await notificarNovoChat({ referencia, comprador, texto });
            }
          }
        } catch (e) {
          console.error("[webhook] push chat", String(e));
        }
      }
    }

    return ok();
  } catch (erro) {
    console.error("erro no webhook", String(erro));
    return ok();
  }
}

export const Route = createFileRoute("/api/public/shopee/webhook")({
  server: {
    handlers: {
      OPTIONS: async () => new Response("ok", { headers: corsHeaders }),
      GET: async ({ request }) => handlePush(request),
      POST: async ({ request }) => handlePush(request),
    },
  },
});
