import { createFileRoute } from "@tanstack/react-router";
import { checkCronSecret } from "@/lib/cron-auth.server";

function responder(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo, null, 2), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function executar(request: Request) {
  const negado = checkCronSecret(request);
  if (negado) return negado;

  const { enviarResumoDiario, ontemSaoPaulo } = await import("@/lib/resumo-diario.server");
  const url = new URL(request.url);
  const dataParam = url.searchParams.get("data") ?? undefined;
  const forcar = url.searchParams.get("forcar") === "1";
  const parcial = url.searchParams.get("parcial") === "1";

  // Respeita os horários configurados em Configurações: qualquer chamada fora
  // de um horário ativo é ignorada (inclusive agendadores antigos/externos).
  if (!forcar) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: horarios } = await supabaseAdmin
      .from("resumo_horarios")
      .select("tipo, hora, minuto, ativo")
      .eq("ativo", true)
      .eq("tipo", parcial ? "parcial" : "fechamento");
    const partes = new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const agora =
      Number(partes.find((p) => p.type === "hour")?.value ?? 0) * 60 +
      Number(partes.find((p) => p.type === "minute")?.value ?? 0);
    const permitido = (horarios ?? []).some((h: any) => {
      const alvo = Number(h.hora) * 60 + Number(h.minuto);
      const diff = Math.min(Math.abs(agora - alvo), 1440 - Math.abs(agora - alvo));
      return diff <= 20;
    });
    if (!permitido) {
      console.log("resumo ignorado: fora dos horarios configurados", { parcial, agora });
      return responder({ ok: true, enviado: false, ignorado: "fora dos horarios configurados" });
    }
  }

  try {
    const r = await enviarResumoDiario({ dataRef: dataParam, ignorarToggle: forcar, parcial });
    const { mensagem: _omitida, ...resto } = r;
    console.log("resumo diario processado", {
      data_referencia: r.data_referencia,
      enviado: r.enviado,
    });
    return responder(resto);
  } catch (e) {
    console.error("erro no resumo diario", String(e));
    return responder(
      {
        ok: false,
        data_referencia: dataParam ?? ontemSaoPaulo(),
        enviado: false,
        erro: (e as Error).message,
      },
      500,
    );
  }
}

export const Route = createFileRoute("/api/public/shopee/resumo-diario")({
  server: {
    handlers: {
      GET: async ({ request }) => executar(request),
      POST: async ({ request }) => executar(request),
    },
  },
});
