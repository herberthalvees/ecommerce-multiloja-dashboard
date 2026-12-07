import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ArrowDownToLine, ArrowUpFromLine, History, ImageOff, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { apresentarMovimentoEstoque } from "@/lib/estoque-historico";
import { useLojaFiltro } from "@/lib/lojas-filtro-store";

const TAMANHO_PAGINA = 100;
const quantidade = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function EstoqueHistoricoGlobal() {
  const [aberto, setAberto] = useState(false);
  const { lojaId } = useLojaFiltro();
  const {
    data,
    isLoading,
    isError,
    isFetching,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["estoque-historico-vendas", lojaId],
    enabled: aberto,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data: linhas, error } = await supabase.rpc("estoque_historico_vendas", {
        ...(lojaId == null ? {} : { p_loja_id: lojaId }),
        p_limite: TAMANHO_PAGINA,
        p_offset: pageParam,
      });
      if (error) throw error;
      return linhas;
    },
    getNextPageParam: (ultimaPagina, _paginas, offsetAtual) =>
      ultimaPagina.length === TAMANHO_PAGINA ? offsetAtual + TAMANHO_PAGINA : undefined,
    refetchInterval: aberto ? 15_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
  });

  const queryClient = useQueryClient();
  const limpar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("estoque_historico_limpar", lojaId == null ? {} : { p_loja_id: lojaId });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Histórico limpo");
      await queryClient.invalidateQueries({ queryKey: ["estoque-historico-vendas"] });
    },
    onError: () => toast.error("Não foi possível limpar o histórico."),
  });

  const movimentos = data?.pages.flat() ?? [];

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setAberto(true)}
        title="Histórico do estoque"
        aria-label="Histórico do estoque"
      >
        <History className="size-4" />
      </Button>
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl" aria-describedby="descricao-historico-estoque">
          <SheetHeader className="border-b border-border px-4 py-4 pr-12 text-left">
            <SheetTitle className="flex items-center gap-2">
              <History className="size-5 text-primary" /> Histórico do estoque
            </SheetTitle>
            <SheetDescription id="descricao-historico-estoque">
              Vendas e devoluções, da mais recente para a mais antiga.
            </SheetDescription>
          </SheetHeader>
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-2">
            <p className="text-xs text-muted-foreground">
              {lojaId == null ? "Todas as lojas" : "Loja selecionada"}
              {movimentos.length > 0 ? ` · ${movimentos.length} registro${movimentos.length === 1 ? "" : "s"}` : ""}
            </p>
            <div className="flex items-center gap-1">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-destructive hover:text-destructive" disabled={limpar.isPending || movimentos.length === 0}>
                  <Trash2 className="size-3.5" />
                  Limpar
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Limpar histórico?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Os registros atuais {lojaId == null ? "de todas as lojas" : "da loja selecionada"} deixarão de aparecer aqui. O saldo do estoque não muda e novas vendas continuarão aparecendo.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={() => limpar.mutate()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    Limpar histórico
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5"
              onClick={() => void refetch()}
              disabled={isFetching}
              aria-label="Atualizar histórico do estoque"
            >
              <RefreshCw className={isFetching ? "size-3.5 animate-spin" : "size-3.5"} />
              Atualizar
            </Button>
            </div>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2 sm:p-3">
            {isLoading && Array.from({ length: 6 }, (_, indice) => (
              <Skeleton key={indice} className="h-28 w-full sm:h-20" />
            ))}
            {isError && (
              <div className="flex flex-col items-center gap-3 py-12 text-center">
                <p className="text-sm text-muted-foreground">Não foi possível carregar o histórico.</p>
                <Button variant="outline" onClick={() => void refetch()}>Tentar novamente</Button>
              </div>
            )}
            {!isLoading && !isError && movimentos.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-16 text-center">
                <History className="size-8 text-muted-foreground" />
                <p className="text-sm font-medium">Nenhuma movimentação de venda ainda</p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  As baixas e os estornos por cancelamento aparecerão aqui automaticamente.
                </p>
              </div>
            )}
            {movimentos.map((movimento) => {
              const apresentacao = apresentarMovimentoEstoque(Number(movimento.quantidade));
              const entrada = apresentacao.direcao === "entrada";
              return (
                <article
                  key={movimento.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)_88px_auto_auto] items-center gap-2 rounded-md border border-border/60 bg-card p-2 sm:grid-cols-[auto_minmax(0,1.4fr)_minmax(150px,0.9fr)_64px_90px] sm:gap-3"
                >
                  {movimento.imagem_url ? (
                    <img
                      src={movimento.imagem_url}
                      alt={movimento.produto ?? movimento.sku}
                      loading="lazy"
                      className="size-10 rounded-md border border-border/60 object-cover"
                    />
                  ) : (
                    <div className="flex size-10 items-center justify-center rounded-md border border-border/60 bg-muted/40 text-muted-foreground">
                      <ImageOff className="size-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <span className="sr-only">SKU: </span>
                    <p className="break-all text-[11px] font-semibold leading-tight sm:truncate sm:text-sm" title={movimento.sku}>
                      {movimento.sku}
                    </p>
                    {movimento.variacao && (
                      <p className="hidden truncate text-[11px] text-muted-foreground sm:block">{movimento.variacao}</p>
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="sr-only">Pedido: </span>
                    <p className="break-all font-mono text-[10px] leading-tight sm:text-xs">{movimento.order_sn ?? "—"}</p>
                    <p className="mt-0.5 truncate text-[9px] text-muted-foreground sm:text-[10px]">
                      {dataHora.format(new Date(movimento.criado_em))}
                      {lojaId == null && movimento.loja_nome ? ` · ${movimento.loja_nome}` : ""}
                      {movimento.origem === "cancelamento" ? " · devolução" : ""}
                    </p>
                  </div>
                  <p className="text-center text-sm font-semibold tabular-nums" aria-label={`Quantidade: ${quantidade.format(apresentacao.quantidade)}`}>
                    {quantidade.format(apresentacao.quantidade)}
                  </p>
                  <Badge variant={entrada ? "default" : "destructive"} className="justify-center gap-1 px-2 text-[10px]">
                    {entrada ? <ArrowDownToLine className="hidden size-3 sm:block" /> : <ArrowUpFromLine className="hidden size-3 sm:block" />}
                    {entrada ? "Entrada" : "Saída"}
                  </Badge>
                </article>
              );
            })}
            {hasNextPage && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => void fetchNextPage()}
                disabled={isFetchingNextPage}
              >
                {isFetchingNextPage ? "Carregando..." : "Carregar movimentações anteriores"}
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
