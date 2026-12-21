import "./gildenia-rgb.css";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PlataformaLogo } from "@/components/plataforma-logo";
import { cn } from "@/lib/utils";
import { filtroLojaParaCapsulas, useLojaFiltro } from "@/lib/lojas-filtro-store";

type Loja = { id: number; nome: string };

const NOMES_EXIBICAO: Record<number, string> = {
  1: "Gildênia",
  2: "go!style",
};

/** Filtro global em cápsulas. O TikTok fica apenas como opção visual até ter uma API conectada. */
export function SeletorLoja({ className }: { className?: string }) {
  const { lojaId, setLojaId } = useLojaFiltro();

  const { data: lojas } = useQuery<Loja[]>({
    queryKey: ["lojas-ativas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lojas" as any)
        .select("id, nome")
        .eq("status", "ativa")
        .order("id");
      if (error) throw error;
      return (data ?? []) as unknown as Loja[];
    },
    staleTime: 60_000,
  });

  if (!lojas || lojas.length <= 1) return null;

  const idsLojas = lojas.map((loja) => loja.id);
  const selecionadas = lojaId == null ? idsLojas.map(String) : [String(lojaId)];

  return (
    <ToggleGroup
      type="multiple"
      variant="outline"
      size="sm"
      aria-label="Filtrar lojas"
      value={selecionadas}
      onValueChange={(valores) => {
        const proximo = filtroLojaParaCapsulas(valores.map(Number), idsLojas, lojaId);
        if (proximo !== lojaId) setLojaId(proximo);
      }}
      className={cn("flex-wrap justify-end gap-1.5", className)}
    >
      {lojas.map((loja) => {
        const nome = NOMES_EXIBICAO[loja.id] ?? loja.nome;
        return (
          <ToggleGroupItem
            key={loja.id}
            value={String(loja.id)}
            aria-label={`Filtrar por ${nome}`}
            title={`Selecionar ou remover ${nome} do filtro`}
            className={cn(
              "h-8 min-w-0 gap-1.5 rounded-md border-border bg-background/40 px-2.5 text-xs font-medium text-foreground opacity-60 shadow-none hover:bg-primary/5 hover:text-foreground data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-foreground data-[state=on]:opacity-100",
              loja.id === 1 && "gildenia-rgb",
            )}
          >
            <PlataformaLogo plataforma="shopee" className="size-4 shrink-0" />
            <span
              className={cn(
                "max-w-28 truncate sm:max-w-36",
                loja.id === 1 && "text-pink-700 dark:text-pink-400",
              )}
            >
              {nome}
            </span>
          </ToggleGroupItem>
        );
      })}
      <ToggleGroupItem
        value="tiktok"
        disabled
        aria-label="TikTok Shop, em breve"
        title="TikTok Shop: integração em breve"
        className="h-8 min-w-0 cursor-not-allowed gap-1.5 rounded-md border-border bg-background/30 px-2.5 text-xs font-medium opacity-50 shadow-none"
      >
        <PlataformaLogo plataforma="tiktok" className="size-4 shrink-0" />
        <span>TikTok Shop</span>
        <span className="text-[9px] font-normal uppercase tracking-wide text-muted-foreground">
          em breve
        </span>
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
