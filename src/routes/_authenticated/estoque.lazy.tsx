import { createLazyFileRoute } from "@tanstack/react-router";
import { EstoquePage } from "@/components/estoque-page";

export const Route = createLazyFileRoute("/_authenticated/estoque")({
  component: EstoquePage,
});
