import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OpcaoProduto } from "@/components/opcao-produto";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Variacao = {
  loja_id: number;
  item_id: number;
  model_id: number;
  produto: string;
  variacao: string | null;
  sku: string | null;
  imagem_url: string | null;
  pedidos: number;
  unidades: number;
  receita: number;
  custo: number;
  taxas: number;
  imposto: number;
};

export type Produto = {
  chave: string;
  loja_id: number;
  item_id: number;
  produto: string;
  imagem_url: string | null;
  pedidos: number;
  unidades: number;
  receita: number;
  custo: number;
  taxas: number;
  imposto: number;
  adsInv: number;
  adsRec: number;
  variacoes: Variacao[];
};

type Col = "produto" | "pedidos" | "unidades" | "receita" | "preco" | "custo" | "taxas" | "imposto" | "adsInv" | "lucro";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const int = (v: number) => v.toLocaleString("pt-BR");

// Mesma conta dos cards: faturamento − tarifas − imposto − custo − Ads.
const lucroDe = (p: { receita: number; custo: number; taxas: number; imposto: number; adsInv?: number }) =>
  p.receita - p.taxas - p.imposto - p.custo - (p.adsInv ?? 0);

export function produtosVariacoesQuery(p_de: string, p_ate: string, lojaId: number | null) {
  return {
    queryKey: ["dash-produtos-variacoes", p_de, p_ate, lojaId],
    queryFn: async (): Promise<Produto[]> => {
        const { data, error } = await supabase.rpc("dashboard_produtos_variacoes" as any, {
          p_de,
          p_ate,
          p_loja_id: lojaId,
        });
        if (error) throw error;
        const mapa = new Map<string, Produto>();
        for (const r of (data as any[]) ?? []) {
          const chave = `${r.loja_id}-${r.item_id}`;
          let p = mapa.get(chave);
          if (!p) {
            p = {
              chave,
              loja_id: Number(r.loja_id),
              item_id: Number(r.item_id),
              produto: String(r.produto ?? r.sku ?? r.item_id),
              imagem_url: r.imagem_url ?? null,
              pedidos: 0,
              unidades: 0,
              receita: 0,
              custo: 0,
              taxas: 0,
              imposto: 0,
              adsInv: Number(r.ads_investimento ?? 0),
              adsRec: Number(r.ads_receita ?? 0),
              variacoes: [],
            };
            mapa.set(chave, p);
          }
          const v: Variacao = {
            loja_id: Number(r.loja_id),
            item_id: Number(r.item_id),
            model_id: Number(r.model_id),
            produto: String(r.produto ?? ""),
            variacao: r.variacao ?? null,
            sku: r.sku ?? null,
            imagem_url: r.imagem_url ?? null,
            pedidos: Number(r.pedidos ?? 0),
            unidades: Number(r.unidades ?? 0),
            receita: Number(r.receita ?? 0),
            custo: Number(r.custo ?? 0),
            taxas: Number(r.taxas ?? 0),
            imposto: Number(r.imposto ?? 0),
          };
          // pedidos do produto: soma por variação (um pedido com 2 variações conta 2)
          p.pedidos += v.pedidos;
          p.unidades += v.unidades;
          p.receita += v.receita;
          p.custo += v.custo;
          p.taxas += v.taxas;
          p.imposto += v.imposto;
          if (!p.imagem_url && v.imagem_url) p.imagem_url = v.imagem_url;
          if (v.unidades > 0 || v.pedidos > 0) p.variacoes.push(v);
        }
        return [...mapa.values()];
      },
    placeholderData: (prev: Produto[] | undefined) => prev,
    staleTime: 60_000,
  };
}

export function DashboardProdutos({
  p_de,
  p_ate,
  lojaId,
  filtro,
  setFiltro,
}: {
  p_de: string;
  p_ate: string;
  lojaId: number | null;
  filtro: string;
  setFiltro: (v: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const [vendaFiltro, setVendaFiltro] = useState<"todos" | "vendidos" | "sem_venda">("todos");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [ord, setOrd] = useState<{ col: Col; desc: boolean }>({ col: "pedidos", desc: true });

  const { data, isLoading } = useQuery(produtosVariacoesQuery(p_de, p_ate, lojaId));

  const produtos = data ?? [];
  const opcoes = useMemo(
    () => [...produtos].sort((a, b) => b.receita - a.receita),
    [produtos],
  );

  const valorCol = (p: Produto | Variacao, c: Col): number | string => {
    switch (c) {
      case "produto":
        return "variacoes" in p ? p.produto : (p.variacao ?? p.sku ?? "");
      case "preco":
        return p.unidades ? p.receita / p.unidades : 0;
      case "adsInv":
        return "adsInv" in p ? p.adsInv : 0;
      case "lucro":
        return lucroDe(p as any);
      default:
        return (p as any)[c] as number;
    }
  };
  const ordenar = <T extends Produto | Variacao>(lista: T[]) =>
    [...lista].sort((a, b) => {
      const va = valorCol(a, ord.col);
      const vb = valorCol(b, ord.col);
      const r =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), "pt-BR");
      return ord.desc ? -r : r;
    });

  const visiveis = useMemo(() => {
    let l = produtos;
    if (filtro !== "todos") l = l.filter((p) => p.chave === filtro);
    if (vendaFiltro === "vendidos") l = l.filter((p) => p.unidades > 0);
    if (vendaFiltro === "sem_venda") l = l.filter((p) => p.unidades === 0);
    const b = busca.trim().toLowerCase();
    if (b)
      l = l.filter(
        (p) =>
          p.produto.toLowerCase().includes(b) ||
          String(p.item_id).includes(b) ||
          p.variacoes.some((v) => (v.sku ?? "").toLowerCase().includes(b)),
      );
    return ordenar(l);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos, filtro, busca, ord, vendaFiltro]);

  const total = useMemo(() => {
    const t = { pedidos: 0, unidades: 0, receita: 0, custo: 0, taxas: 0, imposto: 0, adsInv: 0, adsRec: 0 };
    for (const p of visiveis) {
      t.pedidos += p.pedidos;
      t.unidades += p.unidades;
      t.receita += p.receita;
      t.custo += p.custo;
      t.taxas += p.taxas;
      t.imposto += p.imposto;
      t.adsInv += p.adsInv;
      t.adsRec += p.adsRec;
    }
    return t;
  }, [visiveis]);

  const selecionado = filtro !== "todos" ? produtos.find((p) => p.chave === filtro) : undefined;

  const toggle = (k: string) =>
    setAbertos((s) => {
      const n = new Set(s);
      n.has(k) ? n.delete(k) : n.add(k);
      return n;
    });

  const Th = ({ c, label, right = true }: { c: Col; label: string; right?: boolean }) => (
    <th className={`px-3 py-2 font-medium ${right ? "text-right" : "text-left"}`}>
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-foreground"
        onClick={() =>
          setOrd((o) => ({ col: c, desc: o.col === c ? !o.desc : c !== "produto" }))
        }
      >
        {label}
        <span className="text-[10px] opacity-60">
          {ord.col === c ? (ord.desc ? "↓" : "↑") : "↕"}
        </span>
      </button>
    </th>
  );

  const celulas = (p: Produto | Variacao, ehProduto: boolean) => {
    const lucro = lucroDe(p as any);
    return (
      <>
        <td className="px-3 py-2 text-right tabular-nums">{int(p.pedidos)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{int(p.unidades)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{brl(p.receita)}</td>
        <td className="px-3 py-2 text-right tabular-nums">
          {brl(p.unidades ? p.receita / p.unidades : 0)}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">{brl(p.custo)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{brl(p.taxas)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{brl(p.imposto)}</td>
        <td className="px-3 py-2 text-right tabular-nums">
          {ehProduto ? brl((p as Produto).adsInv) : "—"}
        </td>
        <td
          className={`px-3 py-2 text-right tabular-nums ${lucro < 0 ? "text-destructive" : ""}`}
        >
          {brl(lucro)}
        </td>
      </>
    );
  };

  return (
    <div className="space-y-4">
      {selecionado && (
        <Card className="border-primary/40">
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <div className="flex min-w-0 items-center gap-3">
              {selecionado.imagem_url && (
                <img
                  src={selecionado.imagem_url}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded object-cover"
                />
              )}
              <div className="min-w-0">
                <CardTitle className="truncate text-base">{selecionado.produto}</CardTitle>
                <div className="text-xs text-muted-foreground">
                  Visão geral do produto no período · ID {selecionado.item_id}
                </div>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setFiltro("todos")}>
              <X className="mr-1 h-4 w-4" /> Limpar
            </Button>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-9">
            {[
              ["Pedidos", int(selecionado.pedidos)],
              ["Unidades", int(selecionado.unidades)],
              ["Faturamento", brl(selecionado.receita)],
              [
                "Preço médio",
                brl(selecionado.unidades ? selecionado.receita / selecionado.unidades : 0),
              ],
              ["Custo (CMV)", brl(selecionado.custo)],
              ["Investimento Ads", brl(selecionado.adsInv)],
              [
                "ROAS Ads",
                selecionado.adsInv > 0
                  ? (selecionado.adsRec / selecionado.adsInv).toFixed(2).replace(".", ",")
                  : "—",
              ],
              ["Tarifas + imposto", brl(selecionado.taxas + selecionado.imposto)],
              ["Lucro com Ads", brl(lucroDe(selecionado))],
            ].map(([l, v]) => (
              <div key={l} className="rounded-md border border-border p-3">
                <div className="text-[11px] text-muted-foreground">{l}</div>
                <div className="mt-1 font-semibold tabular-nums">{v}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Vendas por produto</CardTitle>
            <div className="text-xs text-muted-foreground">
              Clique no produto para ver as variações. Sem pedidos não pagos, cancelados e
              devolvidos. Lucro = faturamento − tarifas − imposto − custo − Ads (mesma conta dos cards). Nas variações, lucro antes de Ads.
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              placeholder="Buscar produto, ID ou SKU"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-9 sm:w-56"
            />
            <Select value={vendaFiltro} onValueChange={(v) => setVendaFiltro(v as any)}>
              <SelectTrigger className="h-9 sm:w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Vendidos e sem venda</SelectItem>
                <SelectItem value="vendidos">Só vendidos</SelectItem>
                <SelectItem value="sem_venda">Ads sem venda</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filtro} onValueChange={setFiltro}>
              <SelectTrigger className="h-9 sm:w-72">
                <SelectValue placeholder="Filtrar produto" />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value="todos">Todos os produtos</SelectItem>
                {opcoes.map((p) => (
                  <SelectItem key={p.chave} value={p.chave}>
                    <OpcaoProduto imagem={p.imagem_url} nome={p.produto} max={60} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[...Array(6)].map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : visiveis.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Nenhum produto neste filtro.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    <Th c="produto" label="Produto" right={false} />
                    <Th c="pedidos" label="Pedidos" />
                    <Th c="unidades" label="Unidades" />
                    <Th c="receita" label="Faturamento" />
                    <Th c="preco" label="Preço médio" />
                    <Th c="custo" label="Custo" />
                    <Th c="taxas" label="Tarifas" />
                    <Th c="imposto" label="Imposto" />
                    <Th c="adsInv" label="Ads" />
                    <Th c="lucro" label="Lucro" />
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border bg-muted/40 font-semibold">
                    <td className="px-3 py-2">Resumo ({visiveis.length} produtos)</td>
                    {celulas(total as any as Produto, true)}
                  </tr>
                  {visiveis.map((p) => {
                    const aberto = abertos.has(p.chave) || filtro === p.chave;
                    return (
                      <Fragment key={p.chave}>
                        <tr
                          className="cursor-pointer border-b border-border hover:bg-muted/30"
                          onClick={() => toggle(p.chave)}
                        >
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              {aberto ? (
                                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                              )}
                              {p.imagem_url ? (
                                <img
                                  src={p.imagem_url}
                                  alt=""
                                  className="h-9 w-9 shrink-0 rounded object-cover"
                                />
                              ) : (
                                <div className="h-9 w-9 shrink-0 rounded bg-muted" />
                              )}
                              <div className="min-w-0">
                                <div className="max-w-[340px] truncate" title={p.produto}>
                                  {p.produto}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  ID {p.item_id} ·{" "}
                                  {p.unidades > 0 ? `${p.variacoes.length} variação(ões)` : "gastou Ads sem vender"}
                                </div>
                              </div>
                            </div>
                          </td>
                          {celulas(p, true)}
                        </tr>
                        {aberto &&
                          ordenar(p.variacoes).map((v) => (
                            <tr
                              key={`${p.chave}-${v.model_id}`}
                              className="border-b border-border bg-muted/20 text-xs"
                            >
                              <td className="py-2 pl-14 pr-3">
                                <div className="font-medium">
                                  {v.variacao || "Sem variação"}
                                </div>
                                <div className="text-muted-foreground">{v.sku ?? "—"}</div>
                              </td>
                              {celulas(v, false)}
                            </tr>
                          ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
