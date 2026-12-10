import { Outlet, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, RefreshCw } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { BotaoTema } from "@/components/botao-tema";
import { SeletorLoja } from "@/components/seletor-loja";
import markUrl from "@/assets/dreamice-mark.png";

export function EstoqueMobileShell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [atualizando, setAtualizando] = useState(false);
  async function sair() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/estoque-mobile/login", replace: true });
  }
  return (
    <div className="min-h-dvh bg-background pb-[env(safe-area-inset-bottom)]">
      <header className="sticky top-0 z-10 border-b bg-background pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-3 py-2">
          <img src={markUrl} alt="Dream Ice" className="h-9 w-20 object-contain" />
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="icon" title="Atualizar estoque" aria-label="Atualizar estoque" disabled={atualizando} onClick={async () => {
              setAtualizando(true);
              try { await qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("estoque-") }); }
              finally { setAtualizando(false); }
            }}><RefreshCw className={atualizando ? "size-4 animate-spin" : "size-4"} /></Button>
            <BotaoTema />
            <Button variant="ghost" size="icon" title="Sair" aria-label="Sair" onClick={sair}><LogOut className="size-4" /></Button>
          </div>
        </div>
        <div className="mx-auto flex max-w-2xl justify-end px-3 pb-2"><SeletorLoja /></div>
      </header>
      <main className="mx-auto w-full max-w-2xl p-3"><Outlet /></main>
    </div>
  );
}