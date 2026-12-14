import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";

const DEMO_EMAIL = "demo@dreamice.shop";

// Login da conta de demonstração (portfólio). Garante que a conta exista
// apenas com o papel "demo" (só enxerga a Loja Demo) e devolve a sessão.
export const entrarDemo = createServerFn({ method: "POST" }).handler(async () => {
  const senha = process.env["DEMO_PASSWORD"];
  if (!senha) throw new Error("Demo indisponível");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: lista } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
  let user = lista?.users.find((u) => u.email === DEMO_EMAIL);
  if (!user) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: DEMO_EMAIL,
      password: senha,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error("Falha ao preparar demo");
    user = data.user;
  }
  // Nunca pode ter papéis de dono/admin.
  await supabaseAdmin.from("user_roles").delete().eq("user_id", user.id);
  await supabaseAdmin
    .from("usuarios_papeis")
    .upsert({ user_id: user.id, papel: "demo", nome: "Visitante demo" }, { onConflict: "user_id" });

  const pub = createClient(process.env["SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  let { data: sessao, error } = await pub.auth.signInWithPassword({ email: DEMO_EMAIL, password: senha });
  if (error) {
    await supabaseAdmin.auth.admin.updateUserById(user.id, { password: senha });
    ({ data: sessao, error } = await pub.auth.signInWithPassword({ email: DEMO_EMAIL, password: senha }));
  }
  if (error || !sessao.session) throw new Error("Falha ao entrar na demo");
  return {
    access_token: sessao.session.access_token,
    refresh_token: sessao.session.refresh_token,
  };
});
