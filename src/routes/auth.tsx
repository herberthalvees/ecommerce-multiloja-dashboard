import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { destinoEntrada } from "@/lib/auth-entrada";
import { AberturaPainel } from "@/components/abertura-painel";
import { AuthPage } from "@/components/auth-page";

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const destino = await destinoEntrada(() => supabase.auth.getSession());
    if (destino === "/dashboard") throw redirect({ to: destino, replace: true });
  },
  pendingComponent: AberturaPainel,
  pendingMs: 0,
  pendingMinMs: 0,
  head: () => ({
    meta: [
      { title: "Entrar — Dream Ice" },
      { name: "description", content: "Entre ou crie sua conta para acessar o painel privado Dream Ice." },
      { property: "og:title", content: "Entrar — Dream Ice" },
      { property: "og:description", content: "Entre ou crie sua conta para acessar o painel privado Dream Ice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

