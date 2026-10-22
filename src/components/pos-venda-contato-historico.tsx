import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Package, Loader2 } from "lucide-react";
import { HoverCard, HoverCardTrigger, HoverCardContent } from "@/components/ui/hover-card";
import { Button } from "@/components/ui/button";
import { listarPedidosContatoPosVenda, type ContatoDetalhe } from "@/lib/pos-venda.functions";
import { resumirPedidosContato } from "@/lib/pos-venda-historico";

export function FotoProdutoContato({ url, nome }: { url?: string | null; nome: string }) {
  const [falhou, setFalhou] = useState(false);
  return url && !falhou ? (
    <img src={url} alt={nome} loading="lazy" onError={() => setFalhou(true)}
      className="size-10 shrink-0 rounded border border-border bg-background object-contain" />
  ) : (
    <span className="flex size-10 shrink-0 items-center justify-center rounded border border-border bg-muted text-muted-foreground">
      <Package className="size-5" aria-label="Produto sem foto" />
    </span>
  );
}

const moeda = (valor: number | null) => new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL",
}).format(valor ?? 0);
const dataPedido = (data: string | null) => data ? new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
}).format(new Date(data)) : "—";
const status: Record<string, string> = {
  UNPAID: "Não pago", CANCELLED: "Cancelado", TO_RETURN: "Devolução",
  COMPLETED: "Concluído", SHIPPED: "Enviado", READY_TO_SHIP: "A enviar",
  PROCESSED: "Processado", TO_CONFIRM_RECEIVE: "Aguardando recebimento",
};

export function LinhaContatoHistorico({ contato, children }: {
  contato: ContatoDetalhe; children: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const listar = useServerFn(listarPedidosContatoPosVenda);
  const pedidos = useQuery({
    queryKey: ["pv-contato-pedidos", contato.loja_id, contato.to_id],
    queryFn: () => {
      if (contato.loja_id == null) return Promise.resolve([]);
      return listar({ data: { lojaId: contato.loja_id, toId: contato.to_id } });
    },
    enabled: aberto && contato.loja_id != null,
    staleTime: 300_000,
  });
  const resumo = pedidos.data ? resumirPedidosContato(pedidos.data) : null;
  return (
    <HoverCard open={aberto} onOpenChange={setAberto} openDelay={300} closeDelay={200}>
      <HoverCardTrigger asChild>
        <tr className="border-t hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          tabIndex={0} aria-label={`Pedidos e produtos de ${contato.comprador ?? contato.to_id}`}
          onFocus={() => setAberto(true)} onBlur={() => setAberto(false)}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("button")) return;
            setAberto((valor) => !valor);
          }}>
          {children}
        </tr>
      </HoverCardTrigger>
      <HoverCardContent side="top" align="end" collisionPadding={12} role="tooltip"
        className="w-[520px] max-w-[calc(100vw-24px)] p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="font-semibold">{contato.comprador ?? contato.to_id}</p>
          <p className="text-xs text-muted-foreground">{contato.loja_nome} · Histórico de pedidos{resumo ? ` (${resumo.total})` : ""}</p>
          {resumo && <p className="mt-1 text-xs text-muted-foreground">
            {resumo.validos} compras válidas
            {resumo.cancelados > 0 && ` · ${resumo.cancelados} cancelado${resumo.cancelados > 1 ? "s" : ""}`}
            {resumo.naoPagos > 0 && ` · ${resumo.naoPagos} não pago${resumo.naoPagos > 1 ? "s" : ""}`}
            {resumo.devolucoes > 0 && ` · ${resumo.devolucoes} em devolução`}
          </p>}
        </div>
        <div className="max-h-[min(440px,60vh)] overflow-y-auto overscroll-contain p-4">
          {pedidos.isPending ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Carregando pedidos…</div> :
            pedidos.isError ? <div className="space-y-2 text-sm"><p>Não foi possível carregar os pedidos.</p><Button size="sm" variant="outline" onClick={() => void pedidos.refetch()}>Tentar novamente</Button></div> :
            pedidos.data.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum pedido encontrado nesta loja.</p> :
            <div className="space-y-4">{pedidos.data.map((pedido) => (
              <section key={pedido.order_sn} className="space-y-2 border-b border-border pb-4 last:border-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div><p className="font-medium">Pedido {pedido.order_sn}</p><p className="text-muted-foreground">{dataPedido(pedido.data)} · {status[pedido.status ?? ""] ?? pedido.status ?? "—"}</p></div>
                  <span className="font-medium tabular-nums">{moeda(pedido.valor_total)}</span>
                </div>
                {pedido.produtos.length === 0 ? <p className="text-xs text-muted-foreground">Itens ainda não disponíveis.</p> : pedido.produtos.map((produto, i) => (
                  <div key={`${produto.item_id}-${produto.model_id}-${i}`} className="flex items-start gap-3">
                    <FotoProdutoContato url={produto.imagem_url} nome={produto.produto} />
                    <div className="min-w-0 text-xs"><p className="break-words leading-relaxed">{produto.produto}</p><p className="mt-1 break-words text-muted-foreground">{[produto.variacao, produto.sku].filter(Boolean).join(" · ")} · {produto.quantidade} un.</p></div>
                  </div>
                ))}
              </section>
            ))}</div>}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}