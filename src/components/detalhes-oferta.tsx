import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Package } from "lucide-react";
import { consultarItensOferta } from "@/lib/ofertas-relampago.functions";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogTrigger,
} from "./ui/dialog";

const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const percentual = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

export function DetalhesOferta({
  loja,
  ofertaId,
}: {
  loja: { id: number; nome: string };
  ofertaId: string;
}) {
  const [aberto, abrir] = useState(false);
  const consultar = useServerFn(consultarItensOferta);
  const consulta = useQuery({
    queryKey: ["itens-oferta", loja.id, ofertaId],
    queryFn: () => consultar({ data: { lojaId: loja.id, ofertaId } }),
    enabled: aberto,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  return (
    <Dialog open={aberto} onOpenChange={abrir}>
      <DialogTrigger asChild>
        <Button className="h-10 rounded-lg bg-orange-600 px-4 text-white hover:bg-orange-700 dark:bg-[#fb641a] dark:hover:bg-orange-600" aria-label={"Ver detalhes da oferta " + ofertaId}>
          Ver detalhes
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Produtos da oferta</DialogTitle>
          <DialogDescription>
            {loja.nome} · #{ofertaId}
          </DialogDescription>
        </DialogHeader>
        {consulta.isFetching ? (
          <p role="status">Carregando produtos…</p>
        ) : consulta.isError || consulta.data?.erro ? (
          <div role="alert" className="space-y-3">
            <p>{consulta.data?.erro ?? "Não foi possível carregar os produtos desta oferta."}</p>
            <Button onClick={() => void consulta.refetch()}>Tentar novamente</Button>
          </div>
        ) : !consulta.data?.produtos.length ? (
          <p>Nenhum produto retornado para esta oferta.</p>
        ) : (
          <>
            {consulta.data.incompleto && (
              <p role="status">Alguns dados do catálogo estão indisponíveis.</p>
            )}
            {consulta.data.produtos.map((p) => (
              <section key={p.id} className="min-w-0 divide-y rounded-xl border">
                <div className="flex items-center gap-3 bg-muted/30 p-4">
                  {p.imagem ? (
                    <img
                      src={p.imagem}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="size-14 rounded-md object-cover"
                    />
                  ) : (
                    <Package aria-hidden className="size-8 shrink-0 text-muted-foreground" />
                  )}
                  <h3 className="min-w-0 break-words font-semibold">{p.nome}</h3>
                </div>
                {p.variacoes.map((v) => (
                  <div key={v.id} className="space-y-3 p-4 text-sm">
                    <div className="break-words">
                      <strong>{v.nome}</strong>
                      {v.inativa && " · Inativa"}
                      <p className="text-muted-foreground">SKU {v.sku ?? "—"}</p>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <dt className="text-muted-foreground">Original</dt>
                        <dd>{v.original == null ? "—" : reais.format(v.original)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Promocional</dt>
                        <dd className="font-semibold text-primary">
                          {v.preco == null ? "—" : reais.format(v.preco)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Desconto</dt>
                        <dd>{v.desconto == null ? "—" : percentual.format(v.desconto) + "%"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Qtd. na oferta</dt>
                        <dd>{v.quantidade ?? "—"}</dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </section>
            ))}
            <p className="text-xs text-muted-foreground">
              Preço promocional informado pelo vendedor. O traço indica dado indisponível.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
