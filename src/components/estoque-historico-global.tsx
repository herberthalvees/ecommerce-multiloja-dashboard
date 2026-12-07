import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine, History, ImageOff, RefreshCw } from "lucide-react";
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
              Saídas por vendas e entradas por cancelamento ou devolução, das mais recentes às mais antigas.
            </SheetDescription>
          </SheetHeader>
          <div className="flex items-center justify-between border-b border-border/60 px-4 py-2">
            <p className="text-xs text-muted-foreground">
              {lojaId == null ? "Todas as lojas" : "Loja selecionada"}
              {movimentos.length > 0 ? ` · ${movimentos.length} registro${movimentos.length === 1 ? "" : "s"}` : ""}
            </p>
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
          <div className="flex-1 space-y-2 overflow-y-auto p-3 sm:p-4">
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
                  className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-lg border border-border/60 bg-card p-3 sm:grid-cols-[auto_minmax(0,1.4fr)_minmax(150px,0.9fr)_80px_104px] sm:items-center sm:gap-3"
                >
                  {movimento.imagem_url ? (
                    <img
                      src={movimento.imagem_url}
                      alt={movimento.produto ?? movimento.sku}
                      loading="lazy"
                      className="row-span-4 size-14 rounded-md border border-border/60 object-cover sm:row-span-1 sm:size-12"
                    />
                  ) : (
                    <div className="row-span-4 flex size-14 items-center justify-center rounded-md border border-border/60 bg-muted/40 text-muted-foreground sm:row-span-1 sm:size-12">
                      <ImageOff className="size-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">SKU</p>
                    <p className="break-words text-sm font-semibold [overflow-wrap:anywhere]" title={movimento.sku}>
                      {movimento.sku}
                    </p>
                    {movimento.variacao && <p className="truncate text-xs text-muted-foreground">{movimento.variacao}</p>}
                  </div>
                  <div className="col-start-2 min-w-0 sm:col-start-auto">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Pedido</p>
                    <p className="break-all font-mono text-xs sm:text-sm">{movimento.order_sn ?? "—"}</p>
                  </div>
                  <div className="col-start-2 sm:col-start-auto sm:text-right">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:text-center">Quantidade</p>
                    <p className="text-base font-semibold tabular-nums sm:text-center">
                      {quantidade.format(apresentacao.quantidade)}
                    </p>
                  </div>
                  <div className="col-start-2 flex items-center gap-2 sm:col-start-auto sm:justify-end">
                    <Badge variant={entrada ? "default" : "destructive"} className="w-full justify-center gap-1.5 sm:w-auto">
                      {entrada ? <ArrowDownToLine className="size-3.5" /> : <ArrowUpFromLine className="size-3.5" />}
                      {entrada ? "Entrada" : "Saída"}
                    </Badge>
                  </div>
                  <p className="col-span-2 text-[11px] text-muted-foreground sm:col-span-5 sm:-mt-1 sm:pl-15">
                    {dataHora.format(new Date(movimento.criado_em))}
                    {lojaId == null && movimento.loja_nome ? ` · ${movimento.loja_nome}` : ""}
                    {movimento.origem === "cancelamento" ? " · cancelamento/devolução" : ""}
                  </p>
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
