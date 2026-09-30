import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Telas totalmente bloqueadas para a conta demo.
export const ROTAS_BLOQUEADAS_DEMO = [
  "/configuracoes",
  "/notificacoes",
  "/lojas",
  "/chat",
  "/pos-venda",
  "/estoque",
];

export function rotaBloqueadaDemo(pathname: string) {
  return ROTAS_BLOQUEADAS_DEMO.some((r) => pathname === r || pathname.startsWith(r + "/"));
}

export async function consultarEhDemo(): Promise<boolean> {
  const { data } = await supabase.rpc("eh_demo" as never);
  return data === true;
}

export function useEhDemo() {
  const { data } = useQuery({ queryKey: ["eh-demo"], queryFn: consultarEhDemo, staleTime: Infinity });
  return data === true;
}
