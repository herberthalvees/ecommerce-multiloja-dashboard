import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { destinoEntrada } from "@/lib/auth-entrada";
import { AberturaPainel } from "@/components/abertura-painel";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    const destino = await destinoEntrada(() => supabase.auth.getSession());
    throw redirect({ to: destino, replace: true });
  },
  pendingComponent: AberturaPainel,
  pendingMs: 0,
  pendingMinMs: 0,
  head: () => ({
    meta: [
      { title: "Dream Ice — Redirecionando" },
      { name: "description", content: "Acesso ao painel privado Dream Ice para gestão da loja Shopee." },
      { property: "og:title", content: "Dream Ice — Redirecionando" },
      { property: "og:description", content: "Acesso ao painel privado Dream Ice para gestão da loja Shopee." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AberturaPainel />,
});
