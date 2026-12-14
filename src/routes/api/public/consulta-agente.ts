import { createFileRoute } from "@tanstack/react-router";
import { responderAgente } from "@/lib/agente-consulta";

export const Route = createFileRoute("/api/public/consulta-agente")({
  server: {
    handlers: {
      GET: async ({ request }) => responderAgente(request, process.env["AGENT_READ_SECRET"], async (p, colunas) => {
        // Privileged client is loaded only AFTER the header and all parameters have been verified.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (p.view === "vw_agente_vendas_diario" && p.inicio && p.fim) {
          // Date-bounded RPC: the view aggregates every order before filtering and times out.
          const { data, error } = await supabaseAdmin.rpc("agente_vendas_diario", { p_inicio: p.inicio, p_fim: p.fim });
          if (error) throw new Error("Consulta indisponível");
          return ((data ?? []) as unknown as Record<string, unknown>[]).slice(0, p.limite);
        }
        if (p.view === "vw_agente_ads_diario" && p.inicio && p.fim) {
          // The view joins the all-orders sales view (slow); the RPC bounds sales to the period.
          const { data, error } = await supabaseAdmin.rpc("agente_ads_diario", { p_inicio: p.inicio, p_fim: p.fim });
          if (error) throw new Error("Consulta indisponível");
          return ((data ?? []) as unknown as Record<string, unknown>[]).slice(0, p.limite);
        }
        const linhas: Record<string, unknown>[] = [];
        // Data API may cap each response at 1000; read two bounded pages for limits up to 2000.
        for (let offset = 0; offset < p.limite; offset += 1000) {
          let consulta = supabaseAdmin.from(p.view).select(colunas.join(",")).order("loja_id");
          if (p.inicio && p.fim) consulta = consulta.gte("dia", p.inicio).lte("dia", p.fim).order("dia");
          if (p.view === "vw_agente_ads_campanha" || p.view === "vw_agente_ads_config" || p.view === "vw_agente_ads_mudancas") consulta = consulta.order("campaign_id");
          if (p.view === "vw_agente_produtos" || p.view === "vw_agente_produto_diario") consulta = consulta.order("item_id").order("model_id");
          const { data, error } = await consulta.range(offset, Math.min(offset + 999, p.limite - 1));
          if (error) throw new Error("Consulta indisponível");
          const pagina = (data ?? []) as unknown as Record<string, unknown>[];
          linhas.push(...pagina);
          if (pagina.length < Math.min(1000, p.limite - offset)) break;
        }
        return linhas;
      }),
    },
  },
});