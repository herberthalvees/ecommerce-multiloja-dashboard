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

const reais = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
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
        <Button
          className="h-10 rounded-lg bg-orange-600 px-4 text-white hover:bg-orange-700 dark:bg-[#fb641a] dark:hover:bg-orange-600"
          aria-label={"Ver detalhes da oferta " + ofertaId}
        >
          Ver detalhes
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] gap-2 overflow-y-auto p-3 sm:max-w-[min(96vw,1060px)] sm:p-4">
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
            <div className="min-w-0 overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[700px] text-right text-sm tabular-nums dark:text-white [&_td]:px-3 [&_td]:py-1 [&_th]:px-3">
                {consulta.data.produtos.map((p, index) => (
                  <tbody key={p.id} className="divide-y border-b last:border-0">
                    <tr>
                      <th scope="rowgroup" colSpan={6} className="bg-muted/30 py-1.5 text-left">
                        <div className="flex items-center gap-2">
                          {p.imagem ? (
                            <img
                              src={p.imagem}
                              alt=""
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="size-8 shrink-0 rounded-md object-cover"
                            />
                          ) : (
                            <Package
                              aria-hidden
                              className="size-8 shrink-0 text-muted-foreground"
                            />
                          )}
                          <span title={p.nome} className="w-0 flex-1 truncate font-semibold">
                            {p.nome}
                          </span>
                        </div>
                      </th>
                    </tr>
                    {index === 0 && (
                      <tr className="bg-muted/60 text-xs text-muted-foreground [&_th]:py-1.5 [&_th]:font-medium">
                        <th scope="col" className="text-left">
                          Variação
                        </th>
                        <th scope="col">Original</th>
                        <th scope="col">Promocional</th>
                        <th scope="col" className="text-center">
                          Desconto
                        </th>
                        <th scope="col">Qtd. na oferta</th>
                        <th scope="col">Estoque</th>
                      </tr>
                    )}
                    {p.variacoes.map((v) => (
                      <tr key={v.id} className="whitespace-nowrap">
                        <th
                          scope="row"
                          className="max-w-56 truncate text-left font-normal"
                          title={v.nome + (v.sku ? " · SKU " + v.sku : "")}
                        >
                          {v.nome}
                          <span className="sr-only">
                            {v.ativa ? " Ativa" : v.inativa ? " Inativa" : ""}
                          </span>
                        </th>
                        <td>{v.original == null ? "—" : reais.format(v.original)}</td>
                        <td>
                          <span className="block rounded-md border px-2 py-0.5">
                            {v.preco == null ? "—" : reais.format(v.preco)}
                          </span>
                        </td>
                        <td className="relative">
                          <span className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            ou
                          </span>
                          <span className="flex items-center justify-between gap-1 rounded-md border px-2 py-0.5">
                            {v.desconto == null ? (
                              "—"
                            ) : (
                              <span
                                className={
                                  v.ativa
                                    ? "flex w-full justify-between gap-1 text-orange-700 dark:text-[#ff8848]"
                                    : "flex w-full justify-between gap-1"
                                }
                              >
                                {percentual.format(v.desconto)}
                                <span className="rounded bg-muted/50 px-1 text-xs leading-5">
                                  % OFF
                                </span>
                              </span>
                            )}
                          </span>
                        </td>
                        <td>
                          <span className="block rounded-md border px-2 py-0.5">
                            {v.quantidade ?? "—"}
                          </span>
                        </td>
                        <td>{v.estoque ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Preço promocional informado pelo vendedor. O traço indica dado indisponível.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
