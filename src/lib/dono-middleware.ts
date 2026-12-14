import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Bloqueia qualquer ação de servidor para quem não é dono do painel
// (inclui a conta demo e contas cadastradas sem papel).
export const exigirDono = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const { data, error } = await context.supabase.rpc("eh_owner");
    if (error || data !== true) {
      throw new Response("Ação indisponível para esta conta", { status: 403 });
    }
    return next();
  });
