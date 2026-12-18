import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/calculadora")({
  head: () => ({
    meta: [
      { title: "Precificação — Dream Ice" },
      { name: "description", content: "Simule preço, comissão, imposto, Ads e lucro por venda na Shopee." },
      { property: "og:title", content: "Precificação — Dream Ice" },
      { property: "og:description", content: "Simule preço, comissão, imposto, Ads e lucro por venda na Shopee." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
