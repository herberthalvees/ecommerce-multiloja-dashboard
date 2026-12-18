import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/precificacao")({
  beforeLoad: () => {
    throw redirect({ to: "/calculadora", replace: true, statusCode: 301 });
  },
});
