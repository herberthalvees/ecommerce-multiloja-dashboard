import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/shopee/renovar-ofertas")({
  server: {
    handlers: {
      POST: async ({request}) => {
        const { timingSafeEqual } = await import("node:crypto");
        const segredo = process.env.CRON_SECRET;
        if (!segredo) return new Response(null,{status:503});
        const recebido = Buffer.from(request.headers.get("authorization") ?? "");
        const esperado = Buffer.from("Bearer " + segredo);
        if (recebido.length !== esperado.length || !timingSafeEqual(recebido,esperado))
          return new Response(null,{status:401});
        try {
          const { renovarPendentes } = await import("@/lib/renovar.server");
          await renovarPendentes();
          return new Response(null,{status:204});
        } catch {
          return new Response(null,{status:500});
        }
      },
    },
  },
});
