import { RenovarOferta } from "@/components/renovar-oferta";
import { ClonarOferta } from "@/components/clonar-oferta";
import { DetalhesOferta } from "@/components/detalhes-oferta";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect } from "react";
import { RefreshCw, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useLojaFiltro } from "@/lib/lojas-filtro-store";
import { consultarOfertas } from "@/lib/ofertas-relampago.functions";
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
          onClick={() => void consulta.refetch()}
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
        consulta.data.map(({ loja, ofertas, erro }) => {
          const visiveis = ofertas?.filter((o) => o.fim > agora);
          return (
            <Card key={loja.id} className="gap-0 overflow-hidden py-0">
              <h2 className="bg-muted/40 px-5 py-4 font-semibold">{loja.nome}</h2>
              {!visiveis ? (
                <p className="p-5" role="alert">
                  {erro}
                </p>
              ) : !visiveis.length ? (
                <p className="p-5 text-sm text-muted-foreground">
                  Nenhuma oferta em andamento ou agendada.
                </p>
              ) : (
                visiveis.map((o) => {
                  const ativa = o.inicio <= agora;
                  return (
                    <div
                      key={o.id}
                      className="grid items-center gap-3 border-t p-5 text-sm sm:grid-cols-2 lg:grid-cols-5"
                    >
                      <div>
                        <span
                          className={
                            ativa
                              ? "font-medium text-emerald-700 dark:text-emerald-400"
                              : "font-medium text-blue-700 dark:text-blue-400"
                          }
                        >
                          {ativa ? "Em andamento" : "Agendada"}
                        </span>
                        <p className="text-xs text-muted-foreground">#{o.id}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Início</p>
                        {dataHora.format(o.inicio * 1000)}
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Fim</p>
                        {dataHora.format(o.fim * 1000)}
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Produtos</p>
                        {o.produtos ?? "—"}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <DetalhesOferta loja={loja} ofertaId={o.id} />
                        <ClonarOferta key={loja.id + "-" + o.id} loja={loja} oferta={o} />
                      </div>
                      <RenovarOferta loja={loja.id} oferta={o.id} />
                    </div>
                  );
                })
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
