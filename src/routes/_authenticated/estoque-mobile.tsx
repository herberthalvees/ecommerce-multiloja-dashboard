import { createFileRoute } from "@tanstack/react-router";
import { EstoquePage } from "@/components/estoque-page";
import { useEstoqueRealtime } from "@/lib/estoque-realtime";

export const Route = createFileRoute("/_authenticated/estoque-mobile")({
  head: () => ({ meta: [
    { title: "Estoque no celular — Dream Ice" },
    { name: "description", content: "Seu estoque Dream Ice com entradas, vínculos e histórico em um acesso exclusivo." },
    { property: "og:title", content: "Estoque no celular — Dream Ice" },
    { property: "og:description", content: "Acesso privado ao estoque Dream Ice no celular." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "apple-mobile-web-app-title", content: "Estoque" },
  ] }),
  component: EstoqueMobilePage,
});

function EstoqueMobilePage() {
  const { user } = Route.useRouteContext();
  useEstoqueRealtime(user.id);
  return <EstoquePage />;
}