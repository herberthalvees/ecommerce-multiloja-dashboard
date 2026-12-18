import { createLazyFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImageOff, Search, Truck, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useLojaFiltro } from "@/lib/lojas-filtro-store";
import { cn } from "@/lib/utils";
import {
  COMISSAO_PADRAO_PCT,
  MARGEM_IDEAL_PCT,
  TAXA_FIXA_UNIDADE,
  lerNumeroBR,
  simularPrecificacao,
} from "@/lib/precificacao-simulador";

export const Route = createLazyFileRoute("/_authenticated/calculadora")({
  component: PrecificacaoSimuladorPage,
});

const IMPOSTO_PADRAO_PCT = 4.2;

const brl = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%";
const paraCampo = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

type ProdutoLinha = {
  id: number;
  loja_id: number;
  produto: string | null;
  variacao: string | null;
  sku: string | null;
  preco_atual: number | null;
  imagem_url: string | null;
};

function nomeProduto(p: ProdutoLinha) {
  const nome = p.produto?.trim() || p.sku?.trim() || "Produto sem nome";
  return p.variacao?.trim() ? `${nome} — ${p.variacao.trim()}` : nome;
}

async function carregarProdutos(lojaId: number | null): Promise<ProdutoLinha[]> {
  const pagina = 1000;
  const todos: ProdutoLinha[] = [];
  for (let inicio = 0; ; ) {
    let q = supabase
      .from("produtos")
      .select("id, loja_id, produto, variacao, sku, preco_atual, imagem_url")
      .order("produto", { ascending: true })
      .order("id", { ascending: true })
      .range(inicio, inicio + pagina - 1);
    if (lojaId != null) q = q.eq("loja_id", lojaId);
    const { data, error } = await q;
    if (error) throw error;
    const linhas = (data ?? []) as ProdutoLinha[];
    todos.push(...linhas);
    if (linhas.length === 0) break;
    inicio += linhas.length;
    if (linhas.length < pagina) break;
  }
  return todos;
}

function ShopeeLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label="Shopee" className={className} fill="#EE4D2D">
      <path d="M15.9414 17.9633c.229-1.879-.981-3.077-4.1758-4.0969-1.548-.528-2.277-1.22-2.26-2.1719.065-1.056 1.048-1.825 2.352-1.85a5.2898 5.2898 0 0 1 2.8838.89c.116.072.197.06.263-.039.09-.145.315-.494.39-.62.051-.081.061-.187-.068-.281-.185-.1369-.704-.4149-.983-.5319a6.4697 6.4697 0 0 0-2.5118-.514c-1.909.008-3.4129 1.215-3.5389 2.826-.082 1.1629.494 2.1078 1.73 2.8278.262.152 1.6799.716 2.2438.892 1.774.552 2.695 1.5419 2.478 2.6969-.197 1.047-1.299 1.7239-2.818 1.7439-1.2039-.046-2.2878-.537-3.1278-1.19l-.141-.11c-.104-.08-.218-.075-.287.03-.05.077-.376.547-.458.67-.077.108-.035.168.045.234.35.293.817.613 1.134.775a6.7097 6.7097 0 0 0 2.8289.727 4.9048 4.9048 0 0 0 2.0759-.354c1.095-.465 1.8029-1.394 1.9449-2.554zM11.9986 1.4009c-2.068 0-3.7539 1.95-3.8329 4.3899h7.6657c-.08-2.44-1.765-4.3899-3.8328-4.3899zm7.8516 22.5981-.08.001-15.7843-.002c-1.074-.04-1.863-.91-1.971-1.991l-.01-.195L1.298 6.2858a.459.459 0 0 1 .45-.494h4.9748C6.8448 2.568 9.1607 0 11.9996 0c2.8388 0 5.1537 2.5689 5.2757 5.7898h4.9678a.459.459 0 0 1 .458.483l-.773 15.5883-.007.131c-.094 1.094-.979 1.9769-2.0709 2.0059z" />
    </svg>
  );
}

function Miniatura({ url, className }: { url: string | null | undefined; className?: string }) {
  return url ? (
    <img src={url} alt="" loading="lazy" className={cn("shrink-0 rounded-md object-cover", className)} />
  ) : (
    <div className={cn("flex shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground", className)}>
      <ImageOff className="h-4 w-4" />
    </div>
  );
}

function CampoNumero({
  id,
  label,
  valor,
  onChange,
  tipo,
  placeholder,
  invalido,
}: {
  id: string;
  label: string;
  valor: string;
  onChange: (v: string) => void;
  tipo: "moeda" | "percentual";
  placeholder?: string;
  invalido?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        {tipo === "moeda" && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            R$
          </span>
        )}
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder ?? "0,00"}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalido || undefined}
          className={cn(
            "bg-background/50 tabular-nums",
            tipo === "moeda" ? "pl-10" : "pr-9",
            invalido && "border-destructive focus-visible:ring-destructive/40",
          )}
        />
        {tipo === "percentual" && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            %
          </span>
        )}
      </div>
    </div>
  );
}

function SeletorProduto({
  produtos,
  carregando,
  selecionado,
  onSelecionar,
}: {
  produtos: ProdutoLinha[];
  carregando: boolean;
  selecionado: ProdutoLinha | null;
  onSelecionar: (p: ProdutoLinha | null) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const caixaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent | TouchEvent) => {
      if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("touchstart", fora);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("touchstart", fora);
    };
  }, [aberto]);

  const filtrados = useMemo(() => {
    const termos = busca.toLowerCase().split(/\s+/).filter(Boolean);
    if (termos.length === 0) return produtos;
    return produtos.filter((p) => {
      const texto = `${nomeProduto(p)} ${p.sku ?? ""}`.toLowerCase();
      return termos.every((t) => texto.includes(t));
    });
  }, [produtos, busca]);

  return (
    <div className="space-y-1.5" ref={caixaRef}>
      <Label htmlFor="produto-busca">Produto</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="produto-busca"
          role="combobox"
          aria-expanded={aberto}
          aria-controls="produto-lista"
          autoComplete="off"
          placeholder="Pesquisar produto"
          value={aberto ? busca : selecionado ? nomeProduto(selecionado) : busca}
          onFocus={() => {
            setBusca("");
            setAberto(true);
          }}
          onChange={(e) => {
            setBusca(e.target.value);
            setAberto(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setAberto(false);
          }}
          className="bg-background/50 pl-9 pr-9"
        />
        {selecionado && !aberto && (
          <button
            type="button"
            aria-label="Limpar produto"
            onClick={() => onSelecionar(null)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        {aberto && (
          <ul
            id="produto-lista"
            role="listbox"
            className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-md border border-border bg-popover p-1 shadow-lg"
          >
            {carregando ? (
              <li className="space-y-2 p-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </li>
            ) : filtrados.length === 0 ? (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">Nenhum produto encontrado</li>
            ) : (
              filtrados.map((p) => (
                <li key={p.id} role="option" aria-selected={selecionado?.id === p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelecionar(p);
                      setAberto(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground",
                      selecionado?.id === p.id && "bg-accent/60",
                    )}
                  >
                    <Miniatura url={p.imagem_url} className="h-9 w-9" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 leading-snug">{nomeProduto(p)}</span>
                      {p.sku && <span className="block truncate text-xs text-muted-foreground">{p.sku}</span>}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{brl(p.preco_atual)}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

function LinhaResultado({
  rotulo,
  valor,
  detalhe,
  desconto,
}: {
  rotulo: string;
  valor: string;
  detalhe?: string | undefined;
  desconto?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2.5 text-sm">
      <span className="min-w-0 text-muted-foreground">
        {rotulo}
        {detalhe && <span className="ml-1.5 text-xs text-muted-foreground/70">({detalhe})</span>}
      </span>
      <span className={cn("font-medium tabular-nums", desconto && valor !== "—" && "text-foreground/90")}>
        {desconto && valor !== "—" ? `− ${valor}` : valor}
      </span>
    </div>
  );
}

function PrecificacaoSimuladorPage() {
  const { lojaId } = useLojaFiltro();
  const qc = useQueryClient();

  const { data: produtos, isLoading: carregandoProdutos } = useQuery({
    queryKey: ["precificacao-produtos", lojaId],
    queryFn: () => carregarProdutos(lojaId),
  });

  const { data: impostoSalvo, isLoading: carregandoImposto } = useQuery({
    queryKey: ["precificacao-imposto"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("config")
        .select("precificacao_imposto_pct")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data?.precificacao_imposto_pct == null ? IMPOSTO_PADRAO_PCT : Number(data.precificacao_imposto_pct);
    },
  });

  const [produtoId, setProdutoId] = useState<number | null>(null);
  const [comissao, setComissao] = useState(paraCampo(COMISSAO_PADRAO_PCT));
  const [custo, setCusto] = useState("");
  const [embalagem, setEmbalagem] = useState("");
  const [ads, setAds] = useState("");
  const [precoVenda, setPrecoVenda] = useState("");
  const [imposto, setImposto] = useState<string | null>(null);
  const [salvandoImposto, setSalvandoImposto] = useState(false);

  const impostoTexto = imposto ?? (impostoSalvo == null ? "" : paraCampo(impostoSalvo));
  const produto = useMemo(() => produtos?.find((p) => p.id === produtoId) ?? null, [produtos, produtoId]);

  // Se o filtro de loja mudar e o produto sair da lista, limpa a seleção.
  useEffect(() => {
    if (produtoId != null && produtos && !produtos.some((p) => p.id === produtoId)) setProdutoId(null);
  }, [produtos, produtoId]);

  function selecionarProduto(p: ProdutoLinha | null) {
    setProdutoId(p?.id ?? null);
    if (p?.preco_atual != null && Number(p.preco_atual) > 0) setPrecoVenda(paraCampo(Number(p.preco_atual)));
  }

  async function salvarImposto() {
    if (imposto == null) return;
    const num = lerNumeroBR(imposto);
    if (num == null || num >= 100) {
      toast.error("Imposto inválido", { description: "Informe um percentual entre 0 e 100." });
      return;
    }
    if (num === impostoSalvo) {
      setImposto(null);
      return;
    }
    setSalvandoImposto(true);
    const { data, error } = await supabase
      .from("config")
      .update({ precificacao_imposto_pct: num })
      .eq("id", 1)
      .select("id");
    setSalvandoImposto(false);
    if (error || !data || data.length === 0) {
      toast.error("Não foi possível salvar o imposto", {
        description: error?.message ?? "Sua conta não tem permissão para alterar esta configuração.",
      });
      return;
    }
    qc.setQueryData(["precificacao-imposto"], num);
    setImposto(null);
    toast.success("Imposto salvo", { description: `${pct(num)} será usado nas próximas precificações.` });
  }

  const nComissao = lerNumeroBR(comissao);
  const nCusto = lerNumeroBR(custo);
  const nEmbalagem = lerNumeroBR(embalagem);
  const nAds = lerNumeroBR(ads);
  const nPreco = lerNumeroBR(precoVenda);
  const nImposto = lerNumeroBR(impostoTexto);

  const pctInvalido = (texto: string, n: number | null) => texto.trim() !== "" && (n == null || n >= 100);
  const moedaInvalida = (texto: string, n: number | null) => texto.trim() !== "" && n == null;
  const invalidos = {
    comissao: comissao.trim() === "" || pctInvalido(comissao, nComissao),
    imposto: !carregandoImposto && (impostoTexto.trim() === "" || pctInvalido(impostoTexto, nImposto)),
    ads: pctInvalido(ads, nAds),
    custo: moedaInvalida(custo, nCusto),
    embalagem: moedaInvalida(embalagem, nEmbalagem),
    preco: moedaInvalida(precoVenda, nPreco),
  };
  const temInvalido = Object.values(invalidos).some(Boolean);

  const r = useMemo(
    () =>
      simularPrecificacao({
        precoVenda: temInvalido ? null : nPreco,
        custo: temInvalido ? null : nCusto,
        embalagem: nEmbalagem,
        comissaoPct: temInvalido ? null : nComissao,
        impostoPct: temInvalido ? null : nImposto,
        adsPct: nAds,
      }),
    [temInvalido, nPreco, nCusto, nEmbalagem, nComissao, nImposto, nAds],
  );

  const temPreco = !temInvalido && nPreco != null && nPreco > 0;
  const somaPct = (nComissao ?? 0) + (nImposto ?? 0) + (nAds ?? 0);
  const dePreco = (v: number | null) => (temPreco && v != null && nPreco ? pct((v / nPreco) * 100) : undefined);

  let aviso: string | null = null;
  if (temInvalido) aviso = "Confira os campos destacados para ver o resultado.";
  else if (nCusto == null) aviso = "Informe o custo do produto para ver o lucro e os preços mínimos.";
  else if (somaPct >= 100) aviso = "Comissão, imposto e Ads somam 100% ou mais: não existe preço que cubra os custos.";
  else if (somaPct + MARGEM_IDEAL_PCT >= 100)
    aviso = "Com esses percentuais não é possível chegar à margem ideal de 15%.";
  else if (!temPreco) aviso = "Informe o preço de venda para ver o lucro por venda.";

  const positivo = r.lucro != null && r.lucro >= 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-2">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Precificação</h1>
        <p className="text-sm text-muted-foreground">
          Simule o preço de venda e veja quanto sobra por unidade vendida na Shopee.
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <CardTitle className="pt-1.5 text-base">Dados do produto</CardTitle>
              <div className="w-28 space-y-1">
                <Label htmlFor="imposto" className="text-xs text-muted-foreground">
                  Imposto
                </Label>
                <div className="relative">
                  {carregandoImposto ? (
                    <Skeleton className="h-9 w-full" />
                  ) : (
                    <>
                      <Input
                        id="imposto"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={impostoTexto}
                        disabled={salvandoImposto}
                        onChange={(e) => setImposto(e.target.value)}
                        onBlur={salvarImposto}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        aria-invalid={invalidos.imposto || undefined}
                        className={cn(
                          "h-9 bg-background/50 pr-8 text-right tabular-nums",
                          invalidos.imposto && "border-destructive",
                        )}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                        %
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <SeletorProduto
              produtos={produtos ?? []}
              carregando={carregandoProdutos}
              selecionado={produto}
              onSelecionar={selecionarProduto}
            />

            <div className="space-y-1.5">
              <Label>Canal</Label>
              <div className="flex h-10 items-center gap-2 rounded-md border border-primary/60 bg-primary/10 px-3 text-sm font-medium">
                <ShopeeLogo className="h-5 w-5 shrink-0" />
                Shopee Express
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <CampoNumero
                  id="comissao"
                  label="Comissão"
                  tipo="percentual"
                  valor={comissao}
                  onChange={setComissao}
                  invalido={invalidos.comissao}
                />
                <p className="mt-1 text-xs text-muted-foreground">+ {brl(TAXA_FIXA_UNIDADE)} de taxa fixa por unidade</p>
              </div>
              <CampoNumero
                id="preco-venda"
                label="Preço de venda"
                tipo="moeda"
                valor={precoVenda}
                onChange={setPrecoVenda}
                invalido={invalidos.preco}
              />
              <CampoNumero id="custo" label="Custo" tipo="moeda" valor={custo} onChange={setCusto} invalido={invalidos.custo} />
              <CampoNumero
                id="embalagem"
                label="Embalagem"
                tipo="moeda"
                valor={embalagem}
                onChange={setEmbalagem}
                invalido={invalidos.embalagem}
              />
              <CampoNumero id="ads" label="Ads" tipo="percentual" valor={ads} onChange={setAds} invalido={invalidos.ads} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <Miniatura url={produto?.imagem_url} className="h-14 w-14" />
              <div className="min-w-0 flex-1">
                <CardTitle className="line-clamp-2 text-base leading-snug">
                  {produto ? nomeProduto(produto) : "Nenhum produto selecionado"}
                </CardTitle>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShopeeLogo className="h-3.5 w-3.5 shrink-0" />
                  Shopee Express
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y divide-border">
              <LinhaResultado rotulo="Preço de venda" valor={temPreco ? brl(nPreco) : "—"} />
              <LinhaResultado
                rotulo="Comissão e taxa fixa"
                valor={brl(r.comissaoETaxa)}
                detalhe={nComissao != null && !temInvalido ? `${pct(nComissao)} + ${brl(TAXA_FIXA_UNIDADE)}` : undefined}
                desconto
              />
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm">
                <span className="text-muted-foreground">Frete</span>
                <span className="flex items-center gap-1.5 font-medium">
                  <Truck className="h-3.5 w-3.5 text-muted-foreground" />
                  Pago pelo comprador
                </span>
              </div>
              <LinhaResultado
                rotulo="Imposto"
                valor={brl(r.imposto)}
                detalhe={nImposto != null && !temInvalido ? pct(nImposto) : undefined}
                desconto
              />
              <LinhaResultado
                rotulo="Embalagem"
                valor={temInvalido ? "—" : brl(nEmbalagem ?? 0)}
                detalhe={temInvalido ? undefined : dePreco(nEmbalagem ?? 0)}
                desconto
              />
              <LinhaResultado
                rotulo="Custo do produto"
                valor={temInvalido ? "—" : brl(nCusto)}
                detalhe={dePreco(nCusto)}
                desconto
              />
              <LinhaResultado
                rotulo="Ads"
                valor={brl(r.ads)}
                detalhe={temInvalido ? undefined : pct(nAds ?? 0)}
                desconto
              />
            </div>

            <div
              className={cn(
                "rounded-lg border p-4",
                r.lucro == null
                  ? "border-border bg-muted/30"
                  : positivo
                    ? "border-emerald-500/30 bg-emerald-500/10"
                    : "border-destructive/40 bg-destructive/10",
              )}
            >
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Sobra por venda</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span
                  data-testid="lucro"
                  className={cn(
                    "text-3xl font-bold tabular-nums",
                    r.lucro == null ? "text-muted-foreground" : positivo ? "text-emerald-500" : "text-destructive",
                  )}
                >
                  {brl(r.lucro)}
                </span>
                {r.margemPct != null && (
                  <span
                    data-testid="margem"
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums",
                      positivo ? "bg-emerald-500/20 text-emerald-500" : "bg-destructive/20 text-destructive",
                    )}
                  >
                    {pct(r.margemPct)}
                  </span>
                )}
              </div>
              {aviso && <p className="mt-2 text-xs text-muted-foreground">{aviso}</p>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Sem prejuízo a partir de</p>
                <p data-testid="sem-prejuizo" className="mt-0.5 text-lg font-semibold tabular-nums">
                  {brl(r.precoSemPrejuizo)}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Margem ideal ({MARGEM_IDEAL_PCT}%) a partir de</p>
                <p data-testid="margem-ideal" className="mt-0.5 text-lg font-semibold tabular-nums">
                  {brl(r.precoMargemIdeal)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
