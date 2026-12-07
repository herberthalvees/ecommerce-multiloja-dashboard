import { createLazyFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { EstoqueEntrada } from "@/components/estoque-entrada";
import { EstoqueHistoricoGlobal } from "@/components/estoque-historico-global";
import { itemCadastroSchema, quantidadeCadastroSchema, imagemCadastroSchema } from "@/lib/estoque-cadastro";
import { fatorEstoqueSchema, variacaoVinculadaNoItem } from "@/lib/estoque-vinculos";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Boxes,
  ChevronDown,
  ImageOff,
  Link2,
  Package,
  PackagePlus,
  PackageOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
  History,
  AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  agruparProdutosEstoque,
  converterCaixasParaUnidades,
  calcularValorEstoque,
  custosPorProdutoEstoque,
  fatorDoSku,
  ordenarEstoquePorSaldo,
  resolverSkuReferenciaEstoque,
  type GrupoProdutoEstoque,
} from "@/lib/estoque-calculo";

export const Route = createLazyFileRoute("/_authenticated/estoque")({
  component: EstoquePage,
});

function ResumoTexto({ children, className, title }: { children: string | number; className: string; title?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const element = ref.current;
    const text = element?.firstElementChild;
    if (!element || !(text instanceof HTMLElement)) return;
    const ajustar = () => {
      text.style.removeProperty("font-size");
      const tamanho = parseFloat(getComputedStyle(text).fontSize);
      const largura = text.getBoundingClientRect().width;
      if (largura > element.clientWidth && largura > 0) {
        text.style.fontSize = `${tamanho * element.clientWidth / largura}px`;
      }
    };
    const observer = new ResizeObserver(ajustar);
    observer.observe(element);
    ajustar();
    return () => observer.disconnect();
  }, [children]);
  return <p ref={ref} className={cn("text-center leading-snug", className)} title={title}><span className="inline-block whitespace-nowrap">{children}</span></p>;
}

type Vinculo = {
  id: string;
  marketplace: string;
  item_id: number;
  model_id: number;
  fator: number;
  ativo: boolean;
  produto: string | null;
  variacao: string | null;
  sku: string | null;
  imagem_url: string | null;
};

type ItemEstoque = {
  id: string;
  nome: string;
  descricao: string | null;
  imagem_url: string | null;
  unidade: string;
  saldo: number;
  estoque_minimo: number;
  unidades_por_caixa: number | null;
  ativo: boolean;
  sku_referencia: string | null;
  vinculos: Vinculo[];
  vendidos_30d: number;
};

type ProdutoRef = {
  item_id: number;
  model_id: number;
  marketplace: string;
  loja_id: number;
  produto: string | null;
  variacao: string | null;
  sku: string | null;
  imagem_url: string | null;
};

const nf = (v: number) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Tenta adivinhar quantas unidades do estoque saem por venda a partir da variação. */
export function sugerirFator(texto: string | null | undefined): number {
  if (!texto) return 1;
  const t = texto.toLowerCase();
  const pares = t.match(/(\d+)\s*(pares?)/);
  if (pares) return Number(pares[1]) * 2;
  const un = t.match(/(\d+)\s*(un\b|unid|unidades?|pe(c|ç)as?|pcs)/);
  if (un) return Number(un[1]);
  const kit = t.match(/kit\s*(\d+)/);
  if (kit) return Number(kit[1]);
  const primeiro = t.match(/(\d+)/);
  if (primeiro) return Number(primeiro[1]);
  return 1;
}

function Miniatura({ url, alt, className }: { url: string | null; alt: string; className?: string }) {
  if (!url) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-md border border-border/60 bg-muted/40 text-muted-foreground",
          className,
        )}
      >
        <ImageOff className="size-4" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      className={cn("rounded-md border border-border/60 object-cover", className)}
    />
  );
}

function EstoquePage() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<ItemEstoque | "novo" | null>(null);
  const [criandoDeProduto, setCriandoDeProduto] = useState(false);
  const [entradaAberta, setEntradaAberta] = useState(false);
  const [vinculando, setVinculando] = useState<ItemEstoque | null>(null);
  const [historico, setHistorico] = useState<ItemEstoque | null>(null);

  const { data: itens, isLoading } = useQuery({
    queryKey: ["estoque-itens"],
    // Releia o título compartilhado em dispositivos abertos, sem consultar abas ocultas.
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("estoque_listar_v3" as any);
      if (error) throw error;
      return ((data as any[]) ?? []).map((r) => ({
        id: String(r.id),
        nome: r.nome ?? "",
        descricao: r.descricao ?? null,
        imagem_url: r.imagem_url ?? null,
        unidade: r.unidade ?? "un",
        saldo: Number(r.saldo ?? 0),
        estoque_minimo: Number(r.estoque_minimo ?? 0),
        unidades_por_caixa:
          r.unidades_por_caixa == null ? null : Number(r.unidades_por_caixa),
        ativo: Boolean(r.ativo),
        sku_referencia: r.sku_referencia ?? null,
        vendidos_30d: Number(r.vendidos_30d ?? 0),
        vinculos: ((r.vinculos as any[]) ?? []).map((v) => ({
          id: String(v.id),
          marketplace: v.marketplace ?? "shopee",
          item_id: Number(v.item_id ?? 0),
          model_id: Number(v.model_id ?? 0),
          fator: Number(v.fator ?? 1),
          ativo: Boolean(v.ativo),
          produto: v.produto ?? null,
          variacao: v.variacao ?? null,
          sku: v.sku ?? null,
          imagem_url: v.imagem_url ?? null,
        })),
      })) as ItemEstoque[];
    },
  });

  const { data: produtos } = useQuery({
    queryKey: ["estoque-produtos-ref"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("produtos" as any)
        .select("item_id, model_id, marketplace, loja_id, produto, variacao, sku, imagem_url")
        .neq("loja_id", 999)
        .order("produto", { ascending: true });
      if (error) throw error;
      return ((data as any[]) ?? []).map((p) => ({
        item_id: Number(p.item_id),
        model_id: Number(p.model_id ?? 0),
        marketplace: p.marketplace ?? "shopee",
        loja_id: Number(p.loja_id ?? 0),
        produto: p.produto ?? null,
        variacao: p.variacao ?? null,
        sku: p.sku ?? null,
        imagem_url: p.imagem_url ?? null,
      })) as ProdutoRef[];
    },
  });

  const vinculadosSet = useMemo(() => {
    const s = new Set<string>();
    for (const i of itens ?? []) {
      for (const v of i.vinculos) s.add(`${v.marketplace}:${v.item_id}:${v.model_id}`);
    }
    return s;
  }, [itens]);

  const { data: custos, isLoading: carregandoCustos, isError: erroCustos } = useQuery({
    queryKey: ["estoque-custos-compra"],
    staleTime: 60_000,
    queryFn: async () => {
      const [{ data, error }, principal] = await Promise.all([
        supabase.from("produto_custos" as any)
          .select("loja_id, item_id, model_id, custo_unitario").is("vigencia_fim", null),
        supabase.from("lojas").select("id").eq("status", "ativa").order("id").limit(1).maybeSingle(),
      ]);
      if (error) throw error;
      if (principal.error) throw principal.error;
      return {
        lojaPrincipal: principal.data?.id ?? null,
        linhas: ((data ?? []) as any[]).map((c) => ({
          loja_id: Number(c.loja_id), item_id: Number(c.item_id), model_id: Number(c.model_id),
          custo_unitario: c.custo_unitario == null ? null : Number(c.custo_unitario),
        })),
      };
    },
  });

  const valoresEstoque = useMemo(() => {
    const porProduto = custosPorProdutoEstoque(produtos ?? [], custos?.linhas ?? [], custos?.lojaPrincipal ?? null);
    const custoProduto = (p: ProdutoRef) => porProduto.get(`${p.loja_id}:${p.item_id}:${p.model_id}`) ?? null;
    return (itens ?? []).map((item) => {
    const ativos = item.vinculos.filter((v) => v.ativo);
    const skuBase = (sku: string) => sku.trim().toUpperCase().replace(/-\d+UN$/i, "");
    const skuManual = resolverSkuReferenciaEstoque(item.nome, item.descricao, item.sku_referencia) ?? "";
    const candidatos = ativos.length > 0
      ? ativos.flatMap((v) => (produtos ?? [])
          .filter((p) => p.marketplace === v.marketplace && p.item_id === v.item_id && p.model_id === v.model_id)
          .map((p) => ({ custo: custoProduto(p), fator: v.fator })))
      : (produtos ?? []).filter((p) => p.sku && skuBase(p.sku) === skuBase(skuManual))
        .map((p) => ({
          custo: custoProduto(p),
          fator: fatorDoSku(p.sku),
        }));
    return calcularValorEstoque(item.saldo, candidatos);
    });
  }, [itens, produtos, custos]);

  const lista = useMemo(() => {
    let base = itens ?? [];
    const b = busca.trim().toLowerCase();
    if (b) {
      base = base.filter(
        (i) =>
          i.nome.toLowerCase().includes(b) ||
          (i.descricao ?? "").toLowerCase().includes(b) ||
          i.vinculos.some(
            (v) =>
              (v.produto ?? "").toLowerCase().includes(b) ||
              (v.sku ?? "").toLowerCase().includes(b),
          ),
      );
    }
    return ordenarEstoquePorSaldo(base);
  }, [itens, busca]);

  const recarregar = () => qc.invalidateQueries({ queryKey: ["estoque-itens"] });

  const totalUnidades = (itens ?? []).reduce((a, i) => a + i.saldo, 0);
  const emAlerta = (itens ?? []).filter((i) => i.saldo <= i.estoque_minimo).length;
  const valorEstoque = valoresEstoque.reduce<number>((total, valor) => total + (valor ?? 0), 0);
  const semCusto = valoresEstoque.filter((valor) => valor == null).length;

  return (
    <TooltipProvider>
      <div className="space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Boxes className="size-6 text-primary" />
            Estoque real
          </h1>
          <EstoqueHistoricoGlobal />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          <Card className="min-w-0 rounded-lg sm:rounded-xl">
            <CardContent className="space-y-1 p-3">
              <ResumoTexto className="text-sm text-muted-foreground sm:text-xs">Cadastrados</ResumoTexto>
              <ResumoTexto className="text-2xl font-semibold tabular-nums sm:text-xl">{(itens ?? []).length}</ResumoTexto>
            </CardContent>
          </Card>
          <Card className="min-w-0 rounded-lg sm:rounded-xl">
            <CardContent className="space-y-1 p-3">
              <ResumoTexto className="text-sm text-muted-foreground sm:text-xs">Estoque</ResumoTexto>
              <ResumoTexto className="text-2xl font-semibold tabular-nums text-stock-total sm:text-xl">{nf(totalUnidades)}</ResumoTexto>
            </CardContent>
          </Card>
          <Card className="min-w-0 rounded-lg sm:rounded-xl">
            <CardContent className="space-y-1 p-3">
              <ResumoTexto className="text-sm text-muted-foreground sm:text-xs">Estoque baixo</ResumoTexto>
              <ResumoTexto className="text-2xl font-semibold tabular-nums text-destructive sm:text-xl">
                {emAlerta}
              </ResumoTexto>
            </CardContent>
          </Card>
          <Card className="min-w-0 rounded-lg sm:rounded-xl">
            <CardContent className="space-y-1 p-3">
              <ResumoTexto className="text-sm text-muted-foreground sm:text-xs">Valor Estoque</ResumoTexto>
              <ResumoTexto className="text-xl font-semibold tabular-nums text-success" title={semCusto > 0 ? `${semCusto} item(ns) sem custo de compra definido` : "Valor Estoque"}>
                {isLoading || carregandoCustos || !produtos ? "—" : erroCustos ? "Indisponível" : moeda(valorEstoque)}
              </ResumoTexto>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar item, produto ou SKU"
              className="pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button variant="outline" onClick={() => setCriandoDeProduto(true)}>
              <PackagePlus className="size-4" /> Novo item
            </Button>
            <Button onClick={() => setEntradaAberta(true)} disabled={isLoading}>
              <PackageOpen className="size-4" /> Entrada
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
        ) : lista.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Boxes className="size-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Nenhum item de estoque ainda. Escolha um produto da aba Produtos e informe apenas a
                quantidade que você tem — a variação, o SKU e a imagem já vêm prontos.
              </p>
              <Button onClick={() => setCriandoDeProduto(true)}>
                <Plus className="size-4" /> Criar a partir de um produto
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2 sm:space-y-3">
            {lista.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                onEditar={() => setEditando(item)}
                onVincular={() => setVinculando(item)}
                onHistorico={() => setHistorico(item)}
                onMudou={recarregar}
              />
            ))}
          </div>
        )}
      </div>

      {entradaAberta && <EstoqueEntrada itens={itens ?? []} onClose={() => setEntradaAberta(false)} onSalvo={recarregar} />}
      <DialogItem
        alvo={editando}
        onClose={() => setEditando(null)}
        onSalvo={() => {
          setEditando(null);
          recarregar();
        }}
      />
      <DialogNovoDeProduto
        aberto={criandoDeProduto}
        produtos={produtos ?? []}
        jaVinculados={vinculadosSet}
        onClose={() => setCriandoDeProduto(false)}
        onSalvo={recarregar}
        onManual={() => {
          setCriandoDeProduto(false);
          setEditando("novo");
        }}
      />
      <DialogVincular
        item={vinculando ? itens?.find((i) => i.id === vinculando.id) ?? vinculando : null}
        produtos={produtos ?? []}
        jaVinculados={vinculadosSet}
        onClose={() => setVinculando(null)}
        onSalvo={recarregar}
      />
      <SheetHistorico item={historico} onClose={() => setHistorico(null)} />
    </TooltipProvider>
  );
}

function ItemCard({
  item,
  onEditar,
  onVincular,
  onHistorico,
  onMudou,
}: {
  item: ItemEstoque;
  onEditar: () => void;
  onVincular: () => void;
  onHistorico: () => void;
  onMudou: () => void;
}) {
  const baixo = item.saldo <= item.estoque_minimo;
  const [variacoesAbertas, setVariacoesAbertas] = useState(false);

  async function removerVinculo(id: string) {
    const { error } = await supabase.from("estoque_vinculos" as any).delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Vínculo removido");
    onMudou();
  }

  async function excluirItem() {
    if (!confirm(`Excluir "${item.nome}" e todo o histórico dele?`)) return;
    const { error } = await supabase.from("estoque_itens" as any).delete().eq("id", item.id);
    if (error) return toast.error(error.message);
    toast.success("Item excluído");
    onMudou();
  }

  return (
    <Card className={cn("min-w-0 rounded-lg sm:rounded-xl", !item.ativo && "opacity-60")}>
      <CardContent className="min-w-0 space-y-2 p-3 sm:space-y-3 sm:p-4">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 sm:gap-3">
          <Miniatura url={item.imagem_url} alt={item.nome} className="size-10 shrink-0 sm:size-16" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-start gap-1">
              <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <div className="min-w-0">
                <p className="line-clamp-2 break-words text-sm font-medium sm:text-base [overflow-wrap:anywhere]" title={item.nome}>
                  {item.nome}
                </p>
                </div>
                <span className="shrink-0 rounded-md border border-border bg-card px-2 py-1 text-center text-base font-semibold leading-snug tabular-nums text-primary sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-xl" aria-label={`Saldo: ${nf(item.saldo)}`}>
                  {nf(item.saldo)}
                </span>
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-9 shrink-0 sm:size-7" onClick={onEditar} aria-label="Editar título do produto">
                    <Pencil className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Editar título do produto</TooltipContent>
              </Tooltip>
            </div>
            <div className="flex flex-wrap items-center gap-2 empty:hidden">
              {baixo && (
                <Badge variant="destructive" className="gap-1">
                  <AlertTriangle className="size-3" /> estoque baixo
                </Badge>
              )}
              {!item.ativo && <Badge variant="secondary">inativo</Badge>}
            </div>
            {item.descricao && (
              <p className="hidden text-xs text-muted-foreground sm:line-clamp-2">{item.descricao}</p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Mínimo {nf(item.estoque_minimo)} {item.unidade} · saíram {nf(item.vendidos_30d)}<span className="sm:hidden"> em 30d</span><span className="hidden sm:inline"> nos últimos 30 dias</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-1 sm:flex sm:flex-wrap sm:gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" className="size-9 shrink-0 p-0 sm:h-8 sm:w-auto sm:px-3" onClick={onVincular} aria-label="Vincular produtos">
                <Link2 className="size-4" /><span className="hidden sm:inline">Vincular produtos</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Vincular produtos</TooltipContent>
          </Tooltip>
          {item.vinculos.length > 0 ? (
            <Button variant="ghost" size="sm" className="h-9 min-w-0 justify-start px-2 sm:hidden" aria-expanded={variacoesAbertas} aria-controls={`variacoes-${item.id}`} onClick={() => setVariacoesAbertas((abertas) => !abertas)}>
              <span className="truncate">Variações ({item.vinculos.length})</span>
              <ChevronDown className={cn("size-4 shrink-0", variacoesAbertas && "rotate-180")} />
            </Button>
          ) : <span className="min-w-0 sm:hidden" />}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="sm" className="size-9 shrink-0 p-0 sm:h-8 sm:w-auto sm:px-3" onClick={onHistorico} aria-label="Histórico">
                <History className="size-4" /><span className="hidden sm:inline">Histórico</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Histórico</TooltipContent>
          </Tooltip>
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={onEditar}>
            <Pencil className="size-4" /> Editar
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="sm" className="size-9 shrink-0 p-0 text-destructive hover:text-destructive sm:h-8 sm:w-auto sm:px-3" onClick={excluirItem} aria-label="Excluir item">
                <Trash2 className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Excluir item</TooltipContent>
          </Tooltip>
        </div>

        {item.vinculos.length === 0 ? (
          <p className="text-xs text-muted-foreground sm:rounded-md sm:border sm:border-dashed sm:border-border/70 sm:p-3">
            Nenhum produto vinculado — as vendas ainda não abatem deste item.
          </p>
        ) : (
          <div className="min-w-0 space-y-2 empty:hidden">
            <Button
              variant="ghost"
              size="sm"
              className="hidden w-full justify-between sm:inline-flex"
              aria-expanded={variacoesAbertas}
              aria-controls={`variacoes-${item.id}`}
              onClick={() => setVariacoesAbertas((abertas) => !abertas)}
            >
              Variações ({item.vinculos.length})
              <ChevronDown className={cn("size-4 shrink-0", variacoesAbertas && "rotate-180")} />
            </Button>
            {variacoesAbertas && (
          <div id={`variacoes-${item.id}`} className="grid min-w-0 gap-2 sm:grid-cols-2">
            {item.vinculos.map((v) => (
              <div
                key={v.id}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-md border border-border/60 bg-muted/20 p-2 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
              >
                <Miniatura
                  url={v.imagem_url}
                  alt={v.produto ?? "produto"}
                  className="hidden size-10 shrink-0 sm:block"
                />
                <div className="min-w-0 flex-1">
                  <p className="hidden truncate text-xs font-medium sm:block">
                    {v.produto ?? `item ${v.item_id}`}
                  </p>
                  <p className="truncate text-xs font-medium sm:hidden" title={`${v.sku ?? `Item ${v.item_id}`} · ${v.variacao ?? ""}`}>
                    {v.sku ?? `Item ${v.item_id}`}
                  </p>
                  <p className="hidden truncate text-[11px] text-muted-foreground sm:block">
                    {v.variacao ?? "—"} {v.sku ? `· ${v.sku}` : ""}
                  </p>
                </div>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge variant="outline" className="shrink-0 tabular-nums">
                      ×{nf(v.fator)}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>
                    Cada unidade vendida abate {nf(v.fator)} {item.unidade}
                  </TooltipContent>
                </Tooltip>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => removerVinculo(v.id)}
                  aria-label="Remover vínculo"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DialogItem({
  alvo,
  onClose,
  onSalvo,
}: {
  alvo: ItemEstoque | "novo" | null;
  onClose: () => void;
  onSalvo: () => void;
}) {
  const novo = alvo === "novo";
  const item = novo ? null : alvo;
  const [form, setForm] = useState({
    nome: "",
    descricao: "",
    imagem_url: "",
    unidade: "un",
    estoque_minimo: "0",
    unidades_por_caixa: "",
    saldo: "0",
    ativo: true,
  });
  const [chave, setChave] = useState<string | null>(null);
  const chaveAtual = novo ? "novo" : (item?.id ?? null);
  if (alvo && chave !== chaveAtual) {
    setChave(chaveAtual);
    setForm({
      nome: item?.nome ?? "",
      descricao: item?.descricao ?? "",
      imagem_url: item?.imagem_url ?? "",
      unidade: item?.unidade ?? "un",
      estoque_minimo: String(item?.estoque_minimo ?? 0),
      unidades_por_caixa:
        item?.unidades_por_caixa == null ? "" : String(item.unidades_por_caixa),
      saldo: item ? String(item.saldo) : "",
      ativo: item?.ativo ?? true,
    });
  }

  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const cadastro = novo ? itemCadastroSchema.safeParse(form) : null;
    if (cadastro && !cadastro.success) return toast.error(cadastro.error.issues[0]?.message ?? "Preencha todos os campos");
    if (!form.nome.trim()) return toast.error("Informe o nome do item");
    if (
      form.unidades_por_caixa.trim() &&
      (!Number.isFinite(Number(form.unidades_por_caixa)) ||
        Number(form.unidades_por_caixa) <= 0)
    ) {
      return toast.error("A quantidade por caixa deve ser maior que zero");
    }
    setSalvando(true);
    try {
      const base = {
        nome: form.nome.trim(),
        descricao: form.descricao.trim() || null,
        imagem_url: form.imagem_url.trim() || null,
        unidade: form.unidade.trim() || "un",
        estoque_minimo: Number(form.estoque_minimo) || 0,
        unidades_por_caixa: form.unidades_por_caixa.trim()
          ? Number(form.unidades_por_caixa)
          : null,
        ativo: form.ativo,
      };
      if (novo && cadastro?.success) {
        const { error } = await supabase
          .from("estoque_itens" as any)
          .insert({
            ...cadastro.data,
            sku_referencia: cadastro.data.nome,
          });
        if (error) throw error;
        toast.success("Item criado");
      } else if (item) {
        const { error } = await supabase.from("estoque_itens" as any).update(base).eq("id", item.id);
        if (error) throw error;
        const novoSaldo = Number(form.saldo);
        if (!Number.isNaN(novoSaldo) && novoSaldo !== item.saldo) {
          const { error: e2 } = await supabase.rpc("estoque_movimentar" as any, {
            p_estoque_item_id: item.id,
            p_quantidade: novoSaldo,
            p_tipo: "saldo",
            p_observacao: "saldo definido na edição",
          });
          if (e2) throw e2;
        }
        toast.success("Item atualizado");
      }
      onSalvo();
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao salvar");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={alvo !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{novo ? "Novo item de estoque" : "Editar item"}</DialogTitle>
          <DialogDescription>
            O item representa o que você realmente tem guardado — depois vincule as variações de
            cada canal.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="estoque-titulo">{novo ? "SKU do Produto" : "Título do produto"}</Label>
            <Input
              id="estoque-titulo"
              required={novo}
              maxLength={200}
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder={novo ? "Ex.: ANTENA-CROMADA-1UN" : "Ex.: Antena corta pipa cromada"}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="estoque-descricao">Descrição (opcional)</Label>
            <Textarea
              id="estoque-descricao"
              maxLength={2000}
              rows={2}
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="estoque-imagem">URL da imagem (opcional)</Label>
            <Input
              id="estoque-imagem"
              maxLength={2048}
              value={form.imagem_url}
              onChange={(e) => setForm({ ...form, imagem_url: e.target.value })}
              placeholder="https://..."
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="estoque-unidade">Unidade</Label>
              <Input
                id="estoque-unidade"
                required={novo}
                maxLength={20}
                value={form.unidade}
                onChange={(e) => setForm({ ...form, unidade: e.target.value })}
                placeholder="un"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="estoque-saldo">Estoque atual</Label>
              <Input
                id="estoque-saldo"
                required={novo}
                min="0"
                step="any"
                type="number"
                value={form.saldo}
                onChange={(e) => setForm({ ...form, saldo: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="estoque-minimo">Estoque mínimo</Label>
              <Input
                id="estoque-minimo"
                type="number"
                readOnly={novo}
                value={novo ? form.unidades_por_caixa : form.estoque_minimo}
                onChange={(e) => setForm({ ...form, estoque_minimo: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="estoque-caixa">{novo ? "Quantidade por caixa" : "Quantidade por caixa (opcional)"}</Label>
            <Input
              id="estoque-caixa"
              required={novo}
              type="number"
              min="0.01"
              step="any"
              value={form.unidades_por_caixa}
              onChange={(e) => setForm({ ...form, unidades_por_caixa: e.target.value })}
              placeholder="Ex.: 100"
            />
            <p className="text-xs text-muted-foreground">
              Usado para converter futuras entradas de caixas em unidades.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="ativo"
              checked={form.ativo}
              onCheckedChange={(v) => setForm({ ...form, ativo: v })}
            />
            <Label htmlFor="ativo">Item ativo</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={salvando}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DialogNovoDeProduto({
  aberto,
  produtos,
  jaVinculados,
  onClose,
  onSalvo,
  onManual,
}: {
  aberto: boolean;
  produtos: ProdutoRef[];
  jaVinculados: Set<string>;
  onClose: () => void;
  onSalvo: () => void;
  onManual: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [selecionado, setSelecionado] = useState<GrupoProdutoEstoque | null>(null);
  const [quantidade, setQuantidade] = useState("");
  const [forma, setForma] = useState("unidade");
  const [porCaixa, setPorCaixa] = useState("");
  const [imagem, setImagem] = useState("");
  const [fatores, setFatores] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  const grupos = useMemo(() => agruparProdutosEstoque(produtos), [produtos]);
  const filtrados = useMemo(() => {
    const b = busca.trim().toLowerCase();
    const base = b
      ? grupos.filter(
          (g) =>
            g.produto.toLowerCase().includes(b) ||
            g.variacoes.some(
              (v) =>
                (v.variacao ?? "").toLowerCase().includes(b) ||
                (v.sku ?? "").toLowerCase().includes(b),
            ),
        )
      : grupos;
    return base.slice(0, 60);
  }, [grupos, busca]);

  const totalPrevisto =
    quantidade.trim() && Number.isFinite(Number(quantidade))
      ? forma === "caixa"
        ? Number(quantidade) * Number(porCaixa)
        : Number(quantidade)
      : null;

  function selecionar(grupo: GrupoProdutoEstoque) {
    setSelecionado(grupo);
    setQuantidade("");
    setForma("unidade");
    setPorCaixa("");
    setImagem(grupo.imagem_url ?? "");
    setFatores({});
  }

  function fechar() {
    setSelecionado(null);
    onClose();
  }

  async function criar() {
    if (!selecionado) return;
    const validacao = quantidadeCadastroSchema.safeParse({ saldo: quantidade, unidades_por_caixa: porCaixa });
    if (!validacao.success) return toast.error(validacao.error.issues[0]?.message ?? "Preencha todos os campos");
    const imagemValidada = imagemCadastroSchema.safeParse(imagem);
    if (!imagemValidada.success) return toast.error(imagemValidada.error.issues[0]?.message ?? "Informe a imagem");
    const qtd = validacao.data.saldo;

    let total = qtd;
    const unidadesPorCaixa = validacao.data.unidades_por_caixa;
    try {
      if (forma === "caixa") {
        total = converterCaixasParaUnidades(qtd, unidadesPorCaixa);
      }

      const fatoresJson = Object.fromEntries(
        selecionado.variacoes.map((v) => {
          const fator = Number(fatores[String(v.model_id)] ?? sugerirFator(v.variacao));
          if (!Number.isFinite(fator) || fator <= 0) {
            throw new Error(`Informe um fator válido para ${v.variacao ?? v.sku ?? "a variação"}`);
          }
          return [String(v.model_id), fator];
        }),
      );

      setSalvando(true);
      const { error } = await supabase.rpc("estoque_cadastrar_produto" as any, {
        p_marketplace: selecionado.marketplace,
        p_item_id: selecionado.item_id,
        p_nome: selecionado.produto,
        p_imagem_url: imagemValidada.data,
        p_quantidade: total,
        p_unidades_por_caixa: unidadesPorCaixa,
        p_fatores: fatoresJson,
      });
      if (error) throw error;

      toast.success(
        `${nf(total)} un cadastradas · ${selecionado.variacoes.length} variações usam o mesmo saldo`,
      );
      setSelecionado(null);
      setQuantidade("");
      onSalvo();
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao criar item");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Novo item de estoque</DialogTitle>
          <DialogDescription>
            Cadastre o produto uma única vez. Todas as variações usarão o mesmo saldo total e
            descontarão dele conforme o fator.
          </DialogDescription>
        </DialogHeader>

        {selecionado ? (
          <div className="space-y-5">
            <Button variant="ghost" size="sm" onClick={() => setSelecionado(null)}>
              ← Escolher outro produto
            </Button>
            <div className="flex items-center gap-3 rounded-md border border-border/60 p-3">
              <Miniatura
                url={selecionado.imagem_url}
                alt={selecionado.produto}
                className="size-14 shrink-0"
              />
              <div className="min-w-0">
                <p className="line-clamp-2 text-sm font-medium">{selecionado.produto}</p>
                <p className="text-xs text-muted-foreground">
                  {selecionado.variacoes.length} variações · um único saldo
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="produto-estoque-imagem">URL da imagem</Label>
              <Input id="produto-estoque-imagem" required maxLength={2048} value={imagem} onChange={(e) => setImagem(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Informar saldo em</Label>
                <Select value={forma} onValueChange={setForma}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unidade">Unidades</SelectItem>
                    <SelectItem value="caixa">Caixas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="produto-estoque-atual">{forma === "caixa" ? "Quantidade de caixas" : "Estoque atual"}</Label>
                <Input
                  id="produto-estoque-atual"
                  required
                  type="number"
                  min="0"
                  step="any"
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                  placeholder={forma === "caixa" ? "Ex.: 3" : "Ex.: 300"}
                />
              </div>
                <div className="space-y-1.5">
                  <Label htmlFor="produto-estoque-caixa">Quantidade por caixa</Label>
                  <Input
                    id="produto-estoque-caixa"
                    required
                    type="number"
                    min="1"
                    step="any"
                    value={porCaixa}
                    onChange={(e) => setPorCaixa(e.target.value)}
                    placeholder="Ex.: 100"
                  />
                </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="produto-estoque-minimo">Estoque mínimo</Label>
              <Input id="produto-estoque-minimo" readOnly value={porCaixa} />
            </div>
            {totalPrevisto !== null && Number.isFinite(totalPrevisto) && (
              <p className="rounded-md bg-muted/40 p-3 text-sm">
                Saldo inicial: <strong>{nf(totalPrevisto)} unidades</strong>
                {forma === "caixa" &&
                  ` (${nf(Number(quantidade))} caixas × ${nf(Number(porCaixa))} unidades)`}
              </p>
            )}

            <div className="space-y-2">
              <div>
                <Label>Fatores das variações</Label>
                <p className="text-xs text-muted-foreground">
                  Não informe estoque aqui. O fator só define quanto sai do saldo total por venda.
                </p>
              </div>
              {selecionado.variacoes.map((v) => (
                <div
                  key={v.model_id}
                  className="flex items-center gap-3 rounded-md border border-border/60 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{v.sku ?? `Modelo ${v.model_id}`}</p>
                    <p className="truncate text-xs text-muted-foreground">{v.variacao ?? "—"}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs text-muted-foreground">abate</span>
                    <Input
                      type="number"
                      min="0.01"
                      step="any"
                      className="w-20"
                      value={fatores[String(v.model_id)] ?? String(sugerirFator(v.variacao))}
                      onChange={(e) =>
                        setFatores({ ...fatores, [String(v.model_id)]: e.target.value })
                      }
                      aria-label={`Fator de ${v.variacao ?? v.sku ?? v.model_id}`}
                    />
                    <span className="text-xs text-muted-foreground">un</span>
                  </div>
                </div>
              ))}
            </div>
            <Button className="w-full" onClick={criar} disabled={salvando}>
              {salvando ? "Cadastrando..." : "Cadastrar produto e todas as variações"}
            </Button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar produto, variação ou SKU"
                className="pl-9"
              />
            </div>
            <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
              {filtrados.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum produto encontrado.
                </p>
              )}
              {filtrados.map((grupo) => {
                const usado = grupo.variacoes.some((v) =>
                  jaVinculados.has(`${v.marketplace}:${v.item_id}:${v.model_id}`),
                );
                return (
                  <div
                    key={grupo.chave}
                    className="flex items-center gap-3 rounded-md border border-border/60 p-2.5"
                  >
                    <Miniatura
                      url={grupo.imagem_url}
                      alt={grupo.produto}
                      className="size-12 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium">{grupo.produto}</p>
                      <p className="text-xs text-muted-foreground">
                        {grupo.variacoes.length} variações · saldo único
                        {usado && " · possui vínculos"}
                      </p>
                    </div>
                    <Button size="sm" onClick={() => selecionar(grupo)}>
                      Selecionar
                    </Button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" size="sm" onClick={onManual}>
            Criar item manual (agrupar vários produtos)
          </Button>
          <Button variant="outline" onClick={fechar}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DialogVincular({
  item,
  produtos,
  jaVinculados,
  onClose,
  onSalvo,
}: {
  item: ItemEstoque | null;
  produtos: ProdutoRef[];
  jaVinculados: Set<string>;
  onClose: () => void;
  onSalvo: () => Promise<unknown>;
}) {
  const [busca, setBusca] = useState("");
  const [fatores, setFatores] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  const filtrados = useMemo(() => {
    const b = busca.trim().toLowerCase();
    const base = b
      ? produtos.filter(
          (p) =>
            (p.produto ?? "").toLowerCase().includes(b) ||
            (p.variacao ?? "").toLowerCase().includes(b) ||
            (p.sku ?? "").toLowerCase().includes(b),
        )
      : produtos;
    return base.slice(0, 60);
  }, [produtos, busca]);

  async function vincular(p: ProdutoRef) {
    if (!item || salvando) return;
    if (variacaoVinculadaNoItem(item.vinculos, p)) return toast.error("Esta variação já está vinculada a este estoque");
    const chave = `${p.marketplace}:${p.item_id}:${p.model_id}`;
    const validacao = fatorEstoqueSchema.safeParse(fatores[chave] ?? sugerirFator(p.variacao));
    if (!validacao.success) return toast.error("Informe um fator maior que zero");
    setSalvando(true);
    try {
      const { error } = await supabase.from("estoque_vinculos" as any).insert({
        estoque_item_id: item.id,
        marketplace: p.marketplace,
        item_id: p.item_id,
        model_id: p.model_id,
        fator: validacao.data,
      });
      if (error) {
        toast.error(error.code === "23505" ? "Esta variação já está vinculada a este estoque" : error.message);
        return;
      }
      await onSalvo();
      toast.success(`Vinculado (×${validacao.data})`);
    } finally {
      setSalvando(false);
    }
  }

  const vinculadosDoItem = new Set(
    (item?.vinculos ?? []).map((v) => `${v.marketplace}:${v.item_id}:${v.model_id}`),
  );

  return (
    <Dialog open={item !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Vincular produtos a “{item?.nome}”</DialogTitle>
          <DialogDescription>
            O fator é quantas unidades saem do estoque por unidade vendida — sugerido pela variação
            (ex.: “4 Unidades” → ×4, “1 par” → ×2). Ajuste se precisar.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto, variação ou SKU"
            className="pl-9"
          />
        </div>
        <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
          {filtrados.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhum produto encontrado.
            </p>
          )}
          {filtrados.map((p) => {
            const chave = `${p.marketplace}:${p.item_id}:${p.model_id}`;
            const jaNesse = vinculadosDoItem.has(chave);
            const jaEmOutro = !jaNesse && jaVinculados.has(chave);
            return (
              <div
                key={chave}
                className="flex items-center gap-2 rounded-md border border-border/60 p-2"
              >
                <Miniatura
                  url={p.imagem_url}
                  alt={p.produto ?? "produto"}
                  className="size-11 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.produto ?? `item ${p.item_id}`}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.variacao ?? "—"} {p.sku ? `· ${p.sku}` : ""}
                    {jaEmOutro && " · já vinculado a outro item"}
                  </p>
                </div>
                <Input
                  type="number"
                  min="0.01"
                  step="any"
                  className="w-16 shrink-0"
                  disabled={salvando || jaNesse}
                  value={fatores[chave] ?? String(sugerirFator(p.variacao))}
                  onChange={(e) => setFatores({ ...fatores, [chave]: e.target.value })}
                  aria-label="Fator"
                />
                <Button
                  size="sm"
                  variant={jaNesse ? "secondary" : "default"}
                  disabled={jaNesse || salvando}
                  onClick={() => vincular(p)}
                >
                  {jaNesse ? "Vinculado" : "Vincular"}
                </Button>
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SheetHistorico({ item, onClose }: { item: ItemEstoque | null; onClose: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ["estoque-movimentos", item?.id],
    enabled: !!item,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("estoque_movimentos" as any)
        .select("id, tipo, quantidade, saldo_apos, origem, order_sn, observacao, created_at")
        .eq("estoque_item_id", item!.id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data as any[]) ?? [];
    },
  });

  return (
    <Sheet open={item !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Histórico · {item?.nome}</SheetTitle>
        </SheetHeader>
        <div className="space-y-2 p-4 pt-0">
          {isLoading && <Skeleton className="h-24 w-full" />}
          {!isLoading && (data ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground">Sem movimentos ainda.</p>
          )}
          {(data ?? []).map((m) => {
            const q = Number(m.quantidade ?? 0);
            return (
              <div
                key={m.id}
                className="flex items-start gap-3 rounded-md border border-border/60 p-2.5"
              >
                <Package className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    <span className={q < 0 ? "text-destructive" : "text-primary"}>
                      {q > 0 ? "+" : ""}
                      {nf(q)}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      ·{" "}
                      {m.origem === "venda"
                        ? "venda"
                        : m.origem === "cancelamento"
                          ? "cancelamento"
                          : m.tipo}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.created_at ? format(new Date(m.created_at), "dd/MM/yyyy HH:mm") : "—"}
                    {m.order_sn ? ` · pedido ${m.order_sn}` : ""}
                    {m.observacao ? ` · ${m.observacao}` : ""}
                  </p>
                </div>
                {m.saldo_apos != null && (
                  <Badge variant="outline" className="shrink-0 tabular-nums">
                    {nf(Number(m.saldo_apos))}
                  </Badge>
                )}
              </div>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}