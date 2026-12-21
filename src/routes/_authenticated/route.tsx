import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { SeletorLoja } from "@/components/seletor-loja";
import { consultarEhDemo, rotaBloqueadaDemo, useEhDemo } from "@/lib/demo";
import { lojaFiltroStore } from "@/lib/lojas-filtro-store";
import { useTabelasOrdenaveis } from "@/lib/tabelas-ordenaveis";
import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BotaoTema } from "@/components/botao-tema";
import { EstoqueMobileShell } from "@/components/estoque-mobile-shell";
import { ehEstoqueMobile } from "@/lib/estoque-mobile";

function BotaoOcultar() {
  const [oculto, setOculto] = useState(false);
  useEffect(() => {
    setOculto(localStorage.getItem("ocultar-valores") === "1");
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("ocultar-valores", oculto);
    localStorage.setItem("ocultar-valores", oculto ? "1" : "0");
  }, [oculto]);
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setOculto((o) => !o)}
      title={oculto ? "Mostrar valores" : "Ocultar valores"}
      aria-label={oculto ? "Mostrar valores" : "Ocultar valores"}
    >
      {oculto ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </Button>
  );
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) throw redirect({ to: ehEstoqueMobile(location.pathname) ? "/estoque-mobile/login" : "/auth" });
    const ehDemo = await consultarEhDemo();
    if (ehDemo) {
      if (lojaFiltroStore.get() !== null) lojaFiltroStore.set(null);
      if (rotaBloqueadaDemo(location.pathname)) throw redirect({ to: "/dashboard" });
    }
    return { user: data.session.user, ehDemo };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const ehDemo = useEhDemo();
  const { pathname } = useLocation();
  useTabelasOrdenaveis();
  if (ehEstoqueMobile(pathname)) return <EstoqueMobileShell />;
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          {ehDemo && (
            <div className="bg-primary text-primary-foreground text-xs sm:text-sm font-medium text-center px-3 py-1.5">
              Modo demonstração — todos os dados são fictícios. Envios e configurações estão desativados.
            </div>
          )}
          <header className="sticky top-0 z-10 grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 border-b bg-background/60 px-2 py-2 backdrop-blur sm:flex sm:h-14 sm:gap-3 sm:px-4 sm:py-0">
            <SidebarTrigger />
            <span className="min-w-0 truncate text-sm font-medium text-muted-foreground">
              {ehDemo ? "Painel · Demo" : "Painel"}
            </span>
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
              <BotaoTema />
              <BotaoOcultar />
            </div>
            {!ehDemo && <SeletorLoja className="col-span-3 w-full sm:col-span-auto sm:w-auto" />}
          </header>
          <main className="flex-1 p-4 md:p-6 lg:p-8 min-w-0">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
