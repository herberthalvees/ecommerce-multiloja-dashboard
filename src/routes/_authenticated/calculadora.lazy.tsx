import { createLazyFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  COMISSAO_PADRAO_PCT,
  MARGEM_IDEAL_PCT,
  CANAIS_PRECIFICACAO,
  type CanalPrecificacao,
  faixaMargem,
  compararCanais,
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

function ShopeeLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label="Shopee" className={className} fill="#EE4D2D">
      <path d="M15.9414 17.9633c.229-1.879-.981-3.077-4.1758-4.0969-1.548-.528-2.277-1.22-2.26-2.1719.065-1.056 1.048-1.825 2.352-1.85a5.2898 5.2898 0 0 1 2.8838.89c.116.072.197.06.263-.039.09-.145.315-.494.39-.62.051-.081.061-.187-.068-.281-.185-.1369-.704-.4149-.983-.5319a6.4697 6.4697 0 0 0-2.5118-.514c-1.909.008-3.4129 1.215-3.5389 2.826-.082 1.1629.494 2.1078 1.73 2.8278.262.152 1.6799.716 2.2438.892 1.774.552 2.695 1.5419 2.478 2.6969-.197 1.047-1.299 1.7239-2.818 1.7439-1.2039-.046-2.2878-.537-3.1278-1.19l-.141-.11c-.104-.08-.218-.075-.287.03-.05.077-.376.547-.458.67-.077.108-.035.168.045.234.35.293.817.613 1.134.775a6.7097 6.7097 0 0 0 2.8289.727 4.9048 4.9048 0 0 0 2.0759-.354c1.095-.465 1.8029-1.394 1.9449-2.554zM11.9986 1.4009c-2.068 0-3.7539 1.95-3.8329 4.3899h7.6657c-.08-2.44-1.765-4.3899-3.8328-4.3899zm7.8516 22.5981-.08.001-15.7843-.002c-1.074-.04-1.863-.91-1.971-1.991l-.01-.195L1.298 6.2858a.459.459 0 0 1 .45-.494h4.9748C6.8448 2.568 9.1607 0 11.9996 0c2.8388 0 5.1537 2.5689 5.2757 5.7898h4.9678a.459.459 0 0 1 .458.483l-.773 15.5883-.007.131c-.094 1.094-.979 1.9769-2.0709 2.0059z" />
    </svg>
  );
}

function CanalLogo({ canal, className }: { canal: CanalPrecificacao; className?: string }) {
  if (canal === "shopee") return <ShopeeLogo {...(className ? { className } : {})} />;
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label="TikTok Shop" fill="currentColor" className={className}>
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
    </svg>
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
    <div className="min-w-0 space-y-1.5">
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
            "h-10 rounded-lg bg-background/50 tabular-nums",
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
  const qc = useQueryClient();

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

  const [canal, setCanal] = useState<CanalPrecificacao>("shopee");
  const canalAtual = CANAIS_PRECIFICACAO[canal];
  const taxaFixa = canalAtual.taxaFixa;
  const [comissao, setComissao] = useState(paraCampo(COMISSAO_PADRAO_PCT));
  const [custo, setCusto] = useState("");
  const [embalagem, setEmbalagem] = useState("");
  const [ads, setAds] = useState("");
  const [precoVenda, setPrecoVenda] = useState("");
  const [imposto, setImposto] = useState<string | null>(null);
  const [salvandoImposto, setSalvandoImposto] = useState(false);

  const impostoTexto = imposto ?? (impostoSalvo == null ? "" : paraCampo(impostoSalvo));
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
        taxaFixa,
      }),
    [temInvalido, nPreco, nCusto, nEmbalagem, nComissao, nImposto, nAds, taxaFixa],
  );

  const temPreco = !temInvalido && nPreco != null && nPreco > 0;
  const comparacao = compararCanais({
    precoVenda: temInvalido ? null : nPreco,
    custo: temInvalido ? null : nCusto,
    embalagem: nEmbalagem,
    impostoPct: temInvalido ? null : nImposto,
    adsPct: nAds,
  });
  const somaPct = (nComissao ?? 0) + (nImposto ?? 0) + (nAds ?? 0);
  const dePreco = (v: number | null) => (temPreco && v != null && nPreco ? pct((v / nPreco) * 100) : undefined);

  let aviso: string | null = null;
  if (temInvalido) aviso = "Confira os campos destacados para ver o resultado.";
  else if (nCusto == null) aviso = "Informe o custo do produto para ver o lucro e os preços mínimos.";
  else if (somaPct >= 100) aviso = "Comissão, imposto e Ads somam 100% ou mais: não existe preço que cubra os custos.";
  else if (somaPct + MARGEM_IDEAL_PCT >= 100)
    aviso = "Com esses percentuais não é possível chegar à margem ideal de 15%.";
  else if (!temPreco) aviso = "Informe o preço de venda para ver o lucro por venda.";

  const faixa = faixaMargem(r.margemPct);
  const corTexto = { neutra: "text-muted-foreground", baixa: "text-destructive", atencao: "text-warning", boa: "text-success" }[faixa];
  const corFundo = { neutra: "border-border bg-muted/30", baixa: "border-destructive/40 bg-destructive/10", atencao: "border-warning/40 bg-warning/10", boa: "border-success/40 bg-success/10" }[faixa];
  const corSelo = { neutra: "bg-muted/20", baixa: "bg-destructive/20", atencao: "bg-warning/20", boa: "bg-success/20" }[faixa];

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-2">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Precificação</h1>
        <p className="text-sm text-muted-foreground">
          Simule o preço de venda e veja quanto sobra por unidade vendida no canal selecionado.
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
        <Card className="rounded-2xl">
          <CardContent className="mx-auto w-full max-w-xl space-y-5 p-5 sm:p-7">
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-4 sm:gap-6">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="canal">Canal</Label>
                <Select value={canal} onValueChange={(valor) => {
                  if (valor !== "shopee" && valor !== "tiktok") return;
                  setCanal(valor);
                  setComissao(paraCampo(CANAIS_PRECIFICACAO[valor].comissaoPct));
                }}>
                  <SelectTrigger id="canal" className="h-10 gap-2 rounded-lg border-primary/60 bg-primary/10 px-3 text-sm font-medium [&>span]:min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CANAIS_PRECIFICACAO) as CanalPrecificacao[]).map((opcao) => (
                      <SelectItem key={opcao} value={opcao}>
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true"><CanalLogo canal={opcao} className="h-5 w-5 shrink-0" /></span>
                          {CANAIS_PRECIFICACAO[opcao].nome}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="imposto">
                  Imposto
                </Label>
                <div className="relative">
                  {carregandoImposto ? (
                    <Skeleton className="h-10 w-full" />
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
                          "h-10 rounded-lg bg-background/50 pr-8 text-right tabular-nums",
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
            <div className="grid grid-cols-2 items-start gap-x-4 gap-y-5 sm:gap-x-6">
              <div className="min-w-0">
                <CampoNumero
                  id="comissao"
                  label="Comissão"
                  tipo="percentual"
                  valor={comissao}
                  onChange={setComissao}
                  invalido={invalidos.comissao}
                />
                <p className="mt-1 text-xs text-muted-foreground">+ {brl(taxaFixa)} de taxa fixa por unidade</p>
              </div>
              <CampoNumero id="ads" label="Ads" tipo="percentual" valor={ads} onChange={setAds} invalido={invalidos.ads} />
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
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl" aria-labelledby="comparacao-titulo" data-testid="comparacao-canais">
          <CardHeader className="px-5 pb-2 pt-3 sm:px-7">
            <CardTitle id="comparacao-titulo" className="text-base">Em cada canal</CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-3 sm:px-7">
            <table className="w-full table-fixed text-xs" aria-label="Lucro em cada canal">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="w-[34%] pb-2 text-left font-medium">Canal</th>
                  <th className="w-[24%] pb-2 text-right font-medium">Preço de venda</th>
                  <th className="w-[22%] pb-2 text-right font-medium">Lucro</th>
                  <th className="w-[20%] pb-2 text-right font-medium">Lucro em %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {comparacao.map((item) => {
                  const cor = { neutra: "text-muted-foreground", baixa: "text-destructive", atencao: "text-warning", boa: "text-success" }[faixaMargem(item.margemPct)];
                  return (
                    <tr key={item.canal} data-testid={`comparacao-${item.canal}`}>
                      <th scope="row" className="py-2 pr-2 text-left font-medium">
                        <span className="flex items-center gap-1.5">
                          <span aria-hidden="true" className="hidden shrink-0 sm:inline-flex"><CanalLogo canal={item.canal} className="h-4 w-4" /></span>
                          {item.nome}
                        </span>
                      </th>
                      <td className="py-2 text-right tabular-nums">{item.precoVenda != null && item.precoVenda > 0 ? brl(item.precoVenda) : "—"}</td>
                      <td className={cn("py-2 text-right font-semibold tabular-nums", cor)}>{brl(item.lucro)}</td>
                      <td className={cn("py-2 text-right font-semibold tabular-nums", cor)}>{item.margemPct == null ? "—" : pct(item.margemPct)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="text-[10px] text-muted-foreground">Taxas padrão de cada canal.</p>
          </CardContent>
        </Card>
        </div>

        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Resultado da simulação</CardTitle>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CanalLogo canal={canal} className="h-3.5 w-3.5 shrink-0" />
              {canalAtual.nome}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y divide-border">
              <LinhaResultado rotulo="Preço de venda" valor={temPreco ? brl(nPreco) : "—"} />
              <LinhaResultado
                rotulo="Comissão e taxa fixa"
                valor={brl(r.comissaoETaxa)}
                detalhe={nComissao != null && !temInvalido ? `${pct(nComissao)} + ${brl(taxaFixa)}` : undefined}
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
                corFundo,
              )}
            >
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Sobra por venda</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span
                  data-testid="lucro"
                  className={cn(
                    "text-3xl font-bold tabular-nums",
                    corTexto,
                  )}
                >
                  {brl(r.lucro)}
                </span>
                {r.margemPct != null && (
                  <span
                    data-testid="margem"
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums",
                      corTexto, corSelo,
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
