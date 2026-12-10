import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AuthPage } from "@/components/auth-page";
import { AberturaPainel } from "@/components/abertura-painel";

export const Route = createFileRoute("/estoque-mobile_/login")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getSession();
    if (!error && data.session?.user) throw redirect({ to: "/estoque-mobile", replace: true });
  },
  pendingComponent: AberturaPainel,
  pendingMs: 0,
  pendingMinMs: 0,
  head: () => ({ meta: [
    { title: "Entrar no estoque — Dream Ice" },
    { name: "description", content: "Entre com sua conta para acessar exclusivamente o estoque Dream Ice." },
    { property: "og:title", content: "Entrar no estoque — Dream Ice" },
    { property: "og:description", content: "Acesso seguro ao estoque Dream Ice." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "apple-mobile-web-app-title", content: "Estoque" },
  ] }),
  component: LoginEstoque,
});

function LoginEstoque() { return <AuthPage somenteEstoque />; }