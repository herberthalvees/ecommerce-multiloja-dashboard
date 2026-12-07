import { useEffect, useState } from "react";
import { Check, ChevronsUpDown, Loader2, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import { supabase } from "@/integrations/supabase/client";
import { calcularCustoMedioPonderado, resolverSkuReferenciaEstoque, validarEntradaEstoque } from "@/lib/estoque-calculo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandInput, CommandList, CommandEmpty, CommandItem } from "@/components/ui/command";

type ItemEntrada = {
  id: string;
  nome: string;
  descricao: string | null;
  sku_referencia: string | null;
  ativo: boolean;
  vinculos: Array<{ sku: string | null; ativo: boolean }>;
};

export function EstoqueEntrada({ itens, onClose, onSalvo }: {
  itens: ItemEntrada[];
  onClose: () => void;
  onSalvo: () => Promise<unknown>;
}) {
  const [seletorAberto, setSeletorAberto] = useState(false);
  const isMobile = useIsMobile();
  const [selecionado, setSelecionado] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [custo, setCusto] = useState("");
  const [atual, setAtual] = useState<{ saldo: number; custo: number | null } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const opcoes = itens.filter((item) => item.ativo).flatMap((item) => {
    const skus = [...new Set(item.vinculos.filter((v) => v.ativo && v.sku?.trim()).map((v) => v.sku?.trim() ?? ""))];
    const manual = resolverSkuReferenciaEstoque(item.nome, item.descricao, item.sku_referencia);
    if (!skus.length && manual) skus.push(manual);
    return skus.map((sku) => ({ chave: `${item.id}:${sku}`, itemId: item.id, sku, nome: item.nome }));
  });
  const opcao = opcoes.find((o) => o.chave === selecionado);
  const numero = Number(quantidade);
  const custoNum = Number(custo.replace(",", "."));
  const custoValido = custo.trim() !== "" && Number.isFinite(custoNum) && custoNum >= 0;
  const erro = validarEntradaEstoque(opcao?.itemId ?? "", numero) ?? (custoValido ? null : "Informe o valor pago por unidade");
  const itemId = opcao?.itemId;
  useEffect(() => {
    setAtual(null);
    if (!itemId) return;
    let ativo = true;
    // Mesma fonte do cálculo salvo: custo médio guardado ou, sem ele, o custo atual das variações.
    supabase.rpc("estoque_custo_atual", { p_estoque_item_id: itemId }).then(({ data }) => {
      const linha = data?.[0];
      if (ativo && linha) setAtual({ saldo: Number(linha.saldo), custo: linha.custo_medio == null ? null : Number(linha.custo_medio) });
    });
    return () => { ativo = false; };
  }, [itemId]);
  const previa = atual && !erro ? calcularCustoMedioPonderado(atual.saldo, atual.custo, numero, custoNum) : null;
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  async function salvar(event: React.FormEvent) {
    event.preventDefault();
    if (salvando) return;
    if (erro || !opcao) return toast.error(erro ?? "Selecione um SKU");
    setSalvando(true);
    try {
      const { error } = await supabase.rpc("estoque_entrada_com_custo" as any, {
        p_estoque_item_id: opcao.itemId,
        p_quantidade: numero,
        p_custo_unitario: custoNum,
        p_observacao: `Entrada por SKU ${opcao.sku}`,
      });
      if (error) throw error;
      await onSalvo();
      toast.success("Entrada cadastrada com sucesso!");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cadastrar a entrada");
      setSalvando(false);
    }
  }

  const listaSku = (
              <Command filter={(valor, busca, chaves) => { const b = busca.trim().toLowerCase(); return !b || [valor, ...(chaves ?? [])].join(" ").toLowerCase().includes(b) ? 1 : 0; }}>
                <CommandInput autoFocus placeholder="Pesquisar SKU..." />
                <CommandList className="max-h-[min(20rem,35dvh)] overflow-y-auto overscroll-contain touch-pan-y [scrollbar-width:thin] [scrollbar-color:var(--color-primary)_transparent] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-primary">
                  <CommandEmpty>Nenhum SKU encontrado</CommandEmpty>
                  {opcoes.map((o) => <CommandItem key={o.chave} value={o.chave} keywords={[o.sku, o.nome]} onSelect={() => { setSelecionado(o.chave); setSeletorAberto(false); }}>
                    <div className="min-w-0 flex-1"><p className="truncate font-medium">{o.sku}</p><p className="truncate text-xs text-muted-foreground">{o.nome}</p></div>
                    {selecionado === o.chave && <Check className="size-4" />}
                  </CommandItem>)}
                </CommandList>
              </Command>
  );
  return <Dialog open onOpenChange={(aberto) => !aberto && !salvando && onClose()}>
    <DialogContent
      className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-md sm:rounded-lg sm:p-6"
      aria-describedby={undefined}
    >
      <DialogHeader><DialogTitle>Entrada de estoque</DialogTitle></DialogHeader>
      <form onSubmit={salvar} className="space-y-4 sm:space-y-5">
        <div className="space-y-2">
          <Label htmlFor="entrada-sku">Selecionar SKU</Label>
          <Popover modal open={seletorAberto && !isMobile} onOpenChange={setSeletorAberto}>
            <PopoverTrigger asChild>
              <Button id="entrada-sku" variant="outline" role="combobox" aria-expanded={seletorAberto} disabled={salvando} className="min-h-11 w-full justify-between sm:min-h-9">
                <span className="truncate">{opcao?.sku ?? "Selecionar SKU"}</span><ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="w-[calc(100vw-4rem)] max-w-[calc(100vw-2rem)] p-0 sm:w-[var(--radix-popover-trigger-width)]"
              align="start"
              collisionPadding={16}
            >
              {!isMobile && listaSku}
            </PopoverContent>
          </Popover>
          {isMobile && seletorAberto && <div ref={(el) => el?.scrollIntoView({ block: "start" })} className="scroll-mt-2 rounded-md border">{listaSku}</div>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="entrada-quantidade">Quantidade</Label>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" aria-label="Diminuir quantidade" className="size-11 shrink-0 sm:size-9" disabled={salvando || !Number.isFinite(numero) || numero <= 1} onClick={() => setQuantidade(String(Math.max(1, numero - 1)))}><Minus className="size-4" /></Button>
            <Input id="entrada-quantidade" className="min-h-11 min-w-0 flex-1 text-center tabular-nums sm:min-h-9" type="number" inputMode="decimal" min="0" step="any" value={quantidade} disabled={salvando} onChange={(e) => setQuantidade(e.target.value)} />
            <Button type="button" variant="outline" size="icon" aria-label="Aumentar quantidade" className="size-11 shrink-0 sm:size-9" disabled={salvando} onClick={() => setQuantidade(String((Number.isFinite(numero) ? numero : 0) + 1))}><Plus className="size-4" /></Button>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="entrada-custo">Valor pago por unidade (R$)</Label>
          <Input id="entrada-custo" required className="min-h-11 sm:min-h-9 tabular-nums" type="text" inputMode="decimal" placeholder="0,00" value={custo} disabled={salvando} onChange={(e) => setCusto(e.target.value)} />
        </div>
        {previa && <div className="rounded-md border p-3 text-sm space-y-1">
          <p className="flex justify-between gap-2"><span className="text-muted-foreground">Novo estoque</span><span className="tabular-nums">{previa.saldo.toLocaleString("pt-BR")}</span></p>
          <p className="flex justify-between gap-2"><span className="text-muted-foreground">Novo custo médio</span><span className="tabular-nums">{brl(previa.custoMedio)}</span></p>
          <p className="flex justify-between gap-2"><span className="text-muted-foreground">Valor total</span><span className="tabular-nums font-medium text-primary">{brl(previa.valorTotal)}</span></p>
        </div>}
        <DialogFooter><Button type="submit" className="min-h-11 w-full sm:min-h-9" disabled={salvando || Boolean(erro)}>{salvando && <Loader2 className="size-4 animate-spin" />}Cadastrar entrada</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
