import { createFileRoute } from "@tanstack/react-router";
import { checkCronSecret } from "@/lib/cron-auth.server";
import { listarLojasAtivas } from "@/lib/lojas.server";

function responder(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo, null, 2), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Até aqui, responder chats pendentes com a IA só acontecia quando o dono
// clicava o botão manual na tela — não existia nenhum gatilho automático de
// verdade rodando isso. O webhook em tempo real da Shopee nunca chega
// (eventos_log nunca recebeu um evento de chat), então sem esse cron o chat
// só é respondido quando alguém lembra de clicar. Mesma função que o botão
// "Responder chats sem resposta" usa, só que chamada sozinha de tempos em
// tempos.
async function handler({ request }: { request: Request }) {
  const unauth = checkCronSecret(request);
  if (unauth) return unauth;

  try {
    const { responderChatsPendentes } = await import("@/lib/chat-ia.server");
    const lojas = await listarLojasAtivas();
    if (lojas.length === 0) {
      return responder({ ok: false, erro: "nenhuma loja ativa cadastrada" }, 400);
    }
    const resultado = await responderChatsPendentes(lojas.map((l) => l.id));
    return responder(resultado, resultado.ok ? 200 : 500);
  } catch (erro) {
    console.error("erro no responder-chats", String(erro));
    const detalhe = erro instanceof Error ? `${erro.name}: ${erro.message}` : String(erro);
    return responder({ ok: false, erro: "erro interno", detalhe: detalhe.slice(0, 400) }, 500);
  }
}

export const Route = createFileRoute("/api/public/shopee/responder-chats")({
  server: {
    handlers: {
      GET: handler,
      POST: handler,
    },
  },
});
