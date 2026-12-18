import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/precificacao")({
  head: () => ({
    meta: [
      { title: "Análise de margem — Dream Ice" },
      { name: "description", content: "Calculadora de preço mínimo, margem e análise de custo por SKU." },
      { property: "og:title", content: "Análise de margem — Dream Ice" },
      { property: "og:description", content: "Calculadora de preço mínimo, margem e análise de custo por SKU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});