import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { deveAtualizarAoConectar } from "@/lib/estoque-mobile";

/** A data-free owner-scoped doorbell; all reads still use the original RLS/RPCs. */
export function useEstoqueRealtime(userId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    let conectadoAntes = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const atualizar = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("estoque-") });
      }, 250);
    };
    const channel = supabase.channel(`estoque-owner:${userId}`, { config: { private: true } })
      .on("broadcast", { event: "estoque-alterado" }, atualizar)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        const estado = qc.getQueryState(["estoque-itens"]);
        if (deveAtualizarAoConectar(conectadoAntes, estado?.dataUpdatedAt, estado?.fetchStatus === "fetching", Date.now())) atualizar();
        conectadoAntes = true;
      });
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [qc, userId]);
}