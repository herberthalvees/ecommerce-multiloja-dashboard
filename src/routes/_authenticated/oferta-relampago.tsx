import { RenovarOferta } from "@/components/renovar-oferta";
import { ClonarOferta } from "@/components/clonar-oferta";
import { DetalhesOferta } from "@/components/detalhes-oferta";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect } from "react";
import { RefreshCw, Zap, Store, CalendarClock, Package, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { separarOfertas, type Oferta } from "@/lib/ofertas-relampago";
import { useLojaFiltro } from "@/lib/lojas-filtro-store";
import { consultarOfertas, consultarFinalizadas } from "@/lib/ofertas-relampago.functions";
import { useEhDemo } from "@/lib/demo";

export const Route = createFileRoute("/_authenticated/oferta-relampago")({
  head: () => ({ meta: [{ title: "Oferta Relâmpago — Dream Ice" }] }),
  component: Ofertas,
});

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

function Ofertas() {
  const { lojaId } = useLojaFiltro();
  const demo = useEhDemo();
  const cache = useQueryClient();
  const consultar = useServerFn(consultarOfertas);
  const consulta = useQuery({
    queryKey: ["ofertas-relampago", lojaId],
    queryFn: () => consultar({ data: lojaId }),
    enabled: !demo,
    retry: false,
    gcTime: 0,
  });
  const [agora, setAgora] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = window.setInterval(() => setAgora(Date.now() / 1000), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (demo) return <p>Ofertas indisponíveis na conta de demonstração.</p>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Zap className="text-primary" />
            Oferta Relâmpago
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ofertas da Shopee · Horário de Brasília
          </p>
        </div>
        <Button
          variant="outline"
          disabled={consulta.isFetching}
          onClick={() => {
            void consulta.refetch();
            void cache.invalidateQueries({ queryKey: ["historico-ofertas"] });
          }}
        >
          <RefreshCw className={consulta.isFetching ? "animate-spin" : ""} />
          Atualizar
        </Button>
      </div>
      {consulta.isPending ? (
        <p role="status">Consultando ofertas…</p>
      ) : consulta.isError ? (
        <p role="alert">Não foi possível consultar as ofertas. Tente atualizar.</p>
      ) : !consulta.data.length ? (
        <p>Nenhuma loja ativa nesta seleção.</p>
      ) : (
        consulta.data.map(({ loja, ofertas, erro }) => (
          <OfertasLoja
            key={loja.id}
            loja={loja}
            ofertas={ofertas ?? []}
            erro={erro}
            agora={agora}
          />
        ))
      )}
    </div>
  );
}

const filtros = ["Todos", "Em andamento", "Agendadas", "Finalizadas"] as const;
const cores = {
  Agendada: "border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  "Em andamento": "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  Finalizada: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400",
};

function OfertasLoja({
  loja,
  ofertas,
  erro,
  agora,
}: {
  loja: { id: number; nome: string };
  ofertas: Oferta[];
  erro: string | null;
  agora: number;
}) {
  const [filtro, filtrar] = useState<(typeof filtros)[number]>("Todos");
  const buscar = useServerFn(consultarFinalizadas);
  const incluirHistorico = filtro === "Finalizadas";
  const historico = useInfiniteQuery({
    queryKey: ["historico-ofertas", loja.id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => buscar({ data: { loja: loja.id, offset: pageParam } }),
    getNextPageParam: (p) => p.proximo ?? undefined,
    enabled: incluirHistorico,
    retry: false,
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });
  const lista = separarOfertas(
    ofertas,
    historico.data?.pages.flatMap((p) => p.ofertas) ?? [],
    agora,
  )[filtro];
  const erroAtual = erro && filtro !== "Finalizadas" ? erro : null;
  return (
    <section aria-label={loja.nome} className="@container">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border bg-muted/40 p-4 @2xl:p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <Store className="size-4" /> {loja.nome}
        </h2>
        <div
          role="group"
          aria-label={"Filtrar ofertas de " + loja.nome}
          className="grid w-full grid-cols-2 gap-1 rounded-xl border bg-background/30 p-1 @xl:flex @xl:w-auto"
        >
          {filtros.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtro === f}
              onClick={() => filtrar(f)}
              className={
                "cursor-pointer rounded-lg px-3 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-primary " +
                (f === filtro
                  ? "bg-foreground/10 font-semibold text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      <div className="-mt-px! space-y-2">
        {lista.map((o, i) => {
          const status =
            o.fim <= agora ? "Finalizada" : o.inicio <= agora ? "Em andamento" : "Agendada";
          return (
            <article
              key={o.id}
              className={
                "grid grid-cols-[1fr_1fr_minmax(3rem,auto)] items-center gap-x-2 gap-y-2 border bg-card px-3 py-2.5 text-xs @min-[620px]:grid-cols-[1.1fr_1.15fr_1.15fr_.8fr_auto] @min-[760px]:px-5 @min-[760px]:text-sm " +
                (i ? "rounded-2xl" : "rounded-b-2xl")
              }
            >
              <div className="col-span-full col-start-1 row-start-1 min-w-0 pr-36 @min-[620px]:col-span-1 @min-[620px]:pr-0">
                <span
                  className={
                    "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium " +
                    cores[status]
                  }
                >
                  {status}
                </span>
                <p className="mt-0.5 break-all text-[11px] text-muted-foreground">#{o.id}</p>
              </div>
              {(
                [
                  ["Início", o.inicio],
                  ["Fim", o.fim],
                ] as const
              ).map(([rotulo, seg]) => (
                <div key={rotulo} className="space-y-0.5">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarClock className="size-3.5" />
                    {rotulo}
                  </p>
                  <time
                    className="block tabular-nums"
                    dateTime={new Date(seg * 1000).toISOString()}
                  >
                    {dataHora.format(seg * 1000)}
                  </time>
                </div>
              ))}
              <div className="space-y-0.5">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Package className="size-3.5" />
                  Produtos
                </p>
                <p>{o.produtos ?? "—"}</p>
              </div>
              <div className="col-start-2 col-end-4 row-start-1 flex w-max items-center justify-self-end gap-1.5 @min-[620px]:col-start-5 @min-[620px]:col-end-6 @min-[760px]:gap-2.5 [&>button:first-child]:h-9 [&>button:first-child]:px-2.5 [&>button:first-child]:text-xs @min-[760px]:[&>button:first-child]:px-3 @min-[760px]:[&>button:first-child]:text-sm [&_button:last-child:not(:first-child)]:size-9">
                <DetalhesOferta loja={loja} ofertaId={o.id} />
                {status === "Finalizada" ? (
                  <span title="A clonagem está disponível para ofertas em andamento ou agendadas">
                    <Button
                      disabled
                      size="icon"
                      variant="outline"
                      className="size-9 rounded-lg"
                      aria-label="Clonagem indisponível para ofertas finalizadas"
                    >
                      <Copy />
                    </Button>
                  </span>
                ) : (
                  <ClonarOferta loja={loja} oferta={o} />
                )}
              </div>
              {status !== "Finalizada" && <RenovarOferta loja={loja.id} oferta={o.id} />}
            </article>
          );
        })}
        {erroAtual && (
          <p role="alert" className="p-4 text-sm">
            {erroAtual}
          </p>
        )}
        {incluirHistorico && historico.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-2 p-4 text-sm">
            Não foi possível consultar as finalizadas.
            <Button variant="outline" size="sm" onClick={() => void historico.refetch()}>
              Tentar novamente
            </Button>
          </div>
        )}
        {!lista.length && !erroAtual && !(incluirHistorico && historico.isError) && (
          <p
            role="status"
            className="rounded-b-2xl border bg-card p-5 text-sm text-muted-foreground"
          >
            {incluirHistorico && historico.isPending
              ? "Consultando histórico…"
              : "Nenhuma oferta neste filtro."}
          </p>
        )}
        {incluirHistorico && historico.hasNextPage && (
          <Button
            variant="outline"
            className="mx-auto flex"
            disabled={historico.isFetching}
            onClick={() => void historico.fetchNextPage()}
          >
            {historico.isFetching ? "Carregando…" : "Ver mais finalizadas"}
          </Button>
        )}
      </div>
    </section>
  );
}
