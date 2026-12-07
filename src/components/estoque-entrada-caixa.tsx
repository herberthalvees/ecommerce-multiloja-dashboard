import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  Check,
  ChevronLeft,
  ChevronsUpDown,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  calcularEntradaCaixaPredefinida,
  resolverSkuReferenciaEstoque,
  validarComposicaoCaixa,
  type ItemComposicaoCaixa,
} from "@/lib/estoque-calculo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export type ItemEstoqueParaCaixa = {
  id: string;
  nome: string;
  descricao: string | null;
  sku_referencia: string | null;
  ativo: boolean;
  vinculos: Array<{ sku: string | null; variacao: string | null; ativo: boolean }>;
};

type CaixaItem = ItemComposicaoCaixa & { item_nome?: string | null };
type CaixaPredefinida = { id: string; nome: string; ativo: boolean; itens: CaixaItem[] };
type OpcaoSku = {
  chave: string;
  itemId: string;
  sku: string;
  nome: string;
  variacao: string;
};
type LinhaEdicao = { chave: string; opcaoChave: string; quantidade: string };

function opcoesDeSku(itens: ItemEstoqueParaCaixa[]): OpcaoSku[] {
  return itens.filter((item) => item.ativo).flatMap((item) => {
    const porSku = new Map<string, Set<string>>();
    for (const vinculo of item.vinculos) {
      const sku = vinculo.sku?.trim();
      if (!vinculo.ativo || !sku) continue;
      const variacoes = porSku.get(sku) ?? new Set<string>();
      if (vinculo.variacao?.trim()) variacoes.add(vinculo.variacao.trim());
      porSku.set(sku, variacoes);
    }
    if (porSku.size === 0) {
      const manual = resolverSkuReferenciaEstoque(item.nome, item.descricao, item.sku_referencia);
      if (manual) porSku.set(manual, new Set());
    }
    return [...porSku].map(([sku, variacoes]) => ({
      chave: `${item.id}:${sku}`,
      itemId: item.id,
      sku,
      nome: item.nome,
      variacao: [...variacoes].join(" · "),
    }));
  }).sort((a, b) => a.sku.localeCompare(b.sku, "pt-BR"));
}

function SeletorSku({ opcoes, valor, onChange, disabled, ariaLabel }: {
  opcoes: OpcaoSku[];
  valor: string;
  onChange: (opcao: OpcaoSku) => void;
  disabled?: boolean;
  ariaLabel: string;
}) {
  const [aberto, setAberto] = useState(false);
  const selecionada = opcoes.find((opcao) => opcao.chave === valor);
  return (
    <Popover modal open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={aberto}
          disabled={disabled}
          className="min-h-11 w-full min-w-0 justify-between sm:min-h-9"
        >
          <span className="truncate">{selecionada?.sku ?? "Pesquisar e selecionar SKU"}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-4rem)] max-w-[calc(100vw-2rem)] p-0 sm:w-[var(--radix-popover-trigger-width)]"
        align="start"
        collisionPadding={16}
      >
        <Command>
          <CommandInput placeholder="Digite o SKU, cor ou tamanho..." />
          <CommandList className="max-h-[min(16rem,45dvh)] overflow-y-auto overscroll-contain touch-pan-y">
            <CommandEmpty>Nenhum SKU encontrado</CommandEmpty>
            {opcoes.map((opcao) => (
              <CommandItem
                key={opcao.chave}
                value={opcao.chave}
                keywords={[opcao.sku, opcao.nome, opcao.variacao]}
                onSelect={() => {
                  onChange(opcao);
                  setAberto(false);
                }}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{opcao.sku}</p>
                  <p className="truncate text-xs text-muted-foreground">{opcao.variacao || opcao.nome}</p>
                </div>
                {valor === opcao.chave && <Check className="size-4" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function EstoqueEntradaCaixa({ itens, onClose, onSalvo, onCadastrarItem }: {
  itens: ItemEstoqueParaCaixa[];
  onClose: () => void;
  onSalvo: () => Promise<unknown>;
  onCadastrarItem: () => void;
}) {
  const qc = useQueryClient();
  const [tela, setTela] = useState<"entrada" | "lista" | "form">("entrada");
  const [editando, setEditando] = useState<CaixaPredefinida | null>(null);
  const [caixaId, setCaixaId] = useState("");
  const [numeroCaixas, setNumeroCaixas] = useState("1");
  const [ajustes, setAjustes] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const opcoes = useMemo(() => opcoesDeSku(itens), [itens]);
  const { data: caixas = [], isLoading } = useQuery({
    queryKey: ["estoque-caixas-predefinidas"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("estoque_caixas_listar");
      if (error) throw error;
      return (data ?? []).map((caixa) => ({
        id: caixa.id,
        nome: caixa.nome,
        ativo: caixa.ativo,
        itens: ((caixa.itens as unknown as CaixaItem[] | null) ?? []).map((item) => ({
          ...item,
          quantidade: Number(item.quantidade),
        })),
      })) as CaixaPredefinida[];
    },
  });
  const caixa = caixas.find((item) => item.id === caixaId && item.ativo);

  useEffect(() => {
    if (!caixa && caixas.length > 0) setCaixaId(caixas.find((item) => item.ativo)?.id ?? "");
  }, [caixa, caixas]);

  const entradas = useMemo(() => {
    if (!caixa) return null;
    try {
      const revisadas = Object.fromEntries(
        Object.entries(ajustes).filter(([, valor]) => valor.trim()).map(([id, valor]) => [id, Number(valor)]),
      );
      return calcularEntradaCaixaPredefinida(caixa.itens, Number(numeroCaixas), revisadas);
    } catch {
      return null;
    }
  }, [ajustes, caixa, numeroCaixas]);

  function escolherCaixa(id: string) {
    setCaixaId(id);
    setNumeroCaixas("1");
    setAjustes({});
  }

  async function salvarEntrada(event: FormEvent) {
    event.preventDefault();
    if (salvando) return;
    if (!caixa) return toast.error("Selecione uma caixa cadastrada");
    if (!entradas) return toast.error("Revise o número de caixas e as quantidades informadas");
    setSalvando(true);
    try {
      const { error } = await supabase.rpc("estoque_entrada_caixa", {
        p_caixa_id: caixa.id,
        p_numero_caixas: Number(numeroCaixas),
        p_quantidades: Object.fromEntries(entradas.map((item) => [item.id, item.quantidadeEntrada])),
      });
      if (error) throw error;
      await onSalvo();
      toast.success("Entrada por caixa cadastrada com sucesso!");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cadastrar a entrada por caixa");
      setSalvando(false);
    }
  }

  const bloquearFechamento = salvando;
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !bloquearFechamento && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl p-4 sm:max-w-2xl sm:rounded-lg sm:p-6">
        {tela === "form" ? (
          <FormularioCaixa
            caixa={editando}
            opcoes={opcoes}
            onCadastrarItem={onCadastrarItem}
            onVoltar={() => setTela("lista")}
            onSalva={async (id) => {
              setCaixaId(id);
              setAjustes({});
              setNumeroCaixas("1");
              await qc.invalidateQueries({ queryKey: ["estoque-caixas-predefinidas"] });
              setTela("entrada");
            }}
          />
        ) : tela === "lista" ? (
          <>
            <DialogHeader>
              <DialogTitle>Caixas predefinidas</DialogTitle>
              <DialogDescription>Cadastre a quantidade de cada SKU por cor, tamanho ou variação.</DialogDescription>
            </DialogHeader>
            <Button className="w-full" onClick={() => { setEditando(null); setTela("form"); }}>
              <Plus className="size-4" /> Nova caixa
            </Button>
            <div className="min-h-0 space-y-2 overflow-y-auto">
              {caixas.length === 0 ? (
                <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Nenhuma caixa cadastrada ainda.
                </p>
              ) : caixas.map((item) => (
                <div key={item.id} className="flex items-center gap-3 rounded-lg border bg-card p-3">
                  <Boxes className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.nome}</p>
                    <p className="text-xs text-muted-foreground">{item.itens.length} SKU(s) na composição</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => { setEditando(item); setTela("form"); }}>
                    <Pencil className="size-4" /> Editar
                  </Button>
                </div>
              ))}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setTela("entrada")}><ChevronLeft className="size-4" /> Voltar</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Entrada por caixa</DialogTitle>
              <DialogDescription>As quantidades são preenchidas pela composição e podem ser ajustadas antes de confirmar.</DialogDescription>
            </DialogHeader>
            <Button variant="outline" className="w-full" onClick={() => setTela("lista")} disabled={salvando}>
              <Settings2 className="size-4" /> Cadastrar ou editar caixas
            </Button>
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando caixas...</div>
            ) : caixas.filter((item) => item.ativo).length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center">
                <Boxes className="mx-auto mb-2 size-7 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Cadastre uma caixa para preencher os SKUs automaticamente.</p>
                <Button className="mt-4" onClick={() => { setEditando(null); setTela("form"); }}><Plus className="size-4" /> Cadastrar primeira caixa</Button>
              </div>
            ) : (
              <form onSubmit={salvarEntrada} className="flex min-h-0 flex-1 flex-col gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="caixa-predefinida">Caixa cadastrada</Label>
                    <Select value={caixaId} onValueChange={escolherCaixa} disabled={salvando}>
                      <SelectTrigger id="caixa-predefinida" className="min-h-11 w-full sm:min-h-9"><SelectValue placeholder="Selecione uma caixa" /></SelectTrigger>
                      <SelectContent>
                        {caixas.filter((item) => item.ativo).map((item) => <SelectItem key={item.id} value={item.id}>{item.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="numero-caixas">Número de caixas</Label>
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="outline" size="icon" aria-label="Diminuir número de caixas" className="size-11 shrink-0 sm:size-9" disabled={salvando || Number(numeroCaixas) <= 1} onClick={() => setNumeroCaixas(String(Math.max(1, (Number(numeroCaixas) || 1) - 1)))}><Minus className="size-4" /></Button>
                      <Input id="numero-caixas" type="number" inputMode="decimal" min="0.01" step="any" className="min-h-11 min-w-0 flex-1 text-center tabular-nums sm:min-h-9" value={numeroCaixas} disabled={salvando} onChange={(event) => { setNumeroCaixas(event.target.value); setAjustes({}); }} />
                      <Button type="button" variant="outline" size="icon" aria-label="Aumentar número de caixas" className="size-11 shrink-0 sm:size-9" disabled={salvando} onClick={() => { setNumeroCaixas(String((Number(numeroCaixas) || 0) + 1)); setAjustes({}); }}><Plus className="size-4" /></Button>
                    </div>
                  </div>
                </div>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  <p className="text-xs text-muted-foreground">Quantidade total por SKU nesta entrada</p>
                  {caixa?.itens.map((item) => {
                    const calculada = item.quantidade * (Number(numeroCaixas) || 0);
                    return (
                      <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 rounded-lg border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{item.sku}</p>
                          <p className="truncate text-xs text-muted-foreground">{item.item_nome || "Item de estoque"} · {item.quantidade} por caixa</p>
                        </div>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={`Quantidade de entrada de ${item.sku}`}
                          className="min-h-11 text-center tabular-nums sm:min-h-9"
                          value={ajustes[item.id] ?? String(calculada)}
                          disabled={salvando}
                          onChange={(event) => setAjustes((atual) => ({ ...atual, [item.id]: event.target.value }))}
                        />
                      </div>
                    );
                  })}
                </div>
                {!entradas && <p role="alert" className="text-sm text-destructive">Informe caixas e quantidades válidas, com pelo menos um SKU maior que zero.</p>}
                <DialogFooter>
                  <Button type="button" variant="ghost" onClick={onClose} disabled={salvando}>Cancelar</Button>
                  <Button type="submit" disabled={salvando || !entradas} className="min-h-11 sm:min-h-9">
                    {salvando && <Loader2 className="size-4 animate-spin" />} Cadastrar entrada
                  </Button>
                </DialogFooter>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FormularioCaixa({ caixa, opcoes, onVoltar, onSalva, onCadastrarItem }: {
  caixa: CaixaPredefinida | null;
  opcoes: OpcaoSku[];
  onVoltar: () => void;
  onSalva: (id: string) => Promise<void>;
  onCadastrarItem: () => void;
}) {
  const [nome, setNome] = useState(caixa?.nome ?? "");
  const [linhas, setLinhas] = useState<LinhaEdicao[]>(() => (caixa?.itens ?? []).map((item) => ({
    chave: item.id,
    opcaoChave: `${item.estoque_item_id}:${item.sku}`,
    quantidade: String(item.quantidade),
  })));
  const [salvando, setSalvando] = useState(false);
  const opcoesCompletas = useMemo(() => {
    const completas = [...opcoes];
    for (const item of caixa?.itens ?? []) {
      const chave = `${item.estoque_item_id}:${item.sku}`;
      if (!completas.some((opcao) => opcao.chave === chave)) {
        completas.push({ chave, itemId: item.estoque_item_id, sku: item.sku, nome: item.item_nome ?? "Item de estoque", variacao: "" });
      }
    }
    return completas;
  }, [caixa, opcoes]);

  async function salvar(event: FormEvent) {
    event.preventDefault();
    if (salvando) return;
    const itens = linhas.map((linha) => {
      const opcao = opcoesCompletas.find((item) => item.chave === linha.opcaoChave);
      return {
        estoque_item_id: opcao?.itemId ?? "",
        sku: opcao?.sku ?? "",
        quantidade: Number(linha.quantidade),
      };
    });
    const erro = validarComposicaoCaixa(nome, itens);
    if (erro) return toast.error(erro);
    setSalvando(true);
    try {
      const { data, error } = await supabase.rpc("estoque_caixa_salvar" as any, {
        p_caixa_id: caixa?.id ?? null,
        p_nome: nome.trim(),
        p_itens: itens,
      });
      if (error) throw error;
      if (!data) throw new Error("A caixa foi salva, mas o identificador não foi retornado");
      toast.success(caixa ? "Caixa atualizada com sucesso!" : "Caixa cadastrada com sucesso!");
      await onSalva(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a caixa");
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="flex min-h-0 flex-1 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{caixa ? "Editar caixa" : "Nova caixa predefinida"}</DialogTitle>
        <DialogDescription>Vincule os SKUs existentes e informe quantas unidades de cada variação vêm em uma caixa.</DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="nome-caixa">Nome da caixa</Label>
        <Input id="nome-caixa" value={nome} onChange={(event) => setNome(event.target.value)} placeholder="Ex.: Caixa master de antenas" disabled={salvando} />
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {opcoesCompletas.length === 0 && (
          <div className="space-y-3 rounded-lg border border-dashed p-4">
            <p role="status" className="text-sm text-muted-foreground">Nenhum SKU cadastrado no estoque. Os SKUs de Produtos ainda precisam de um item de estoque vinculado.</p>
            <Button type="button" variant="outline" className="w-full" onClick={onCadastrarItem}>
              <Plus className="size-4" /> Cadastrar item de estoque
            </Button>
          </div>
        )}
        {linhas.map((linha, indice) => (
          <div key={linha.chave} className="space-y-3 rounded-lg border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">SKU {indice + 1}</p>
              <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" aria-label={`Remover SKU ${indice + 1}`} disabled={salvando} onClick={() => setLinhas((atual) => atual.filter((item) => item.chave !== linha.chave))}><Trash2 className="size-4" /></Button>
            </div>
            <SeletorSku
              opcoes={opcoesCompletas}
              valor={linha.opcaoChave}
              ariaLabel={`Selecionar SKU ${indice + 1}`}
              disabled={salvando}
              onChange={(opcao) => setLinhas((atual) => atual.map((item) => item.chave === linha.chave ? { ...item, opcaoChave: opcao.chave } : item))}
            />
            <div className="space-y-2">
              <Label htmlFor={`quantidade-${linha.chave}`}>Quantidade por caixa</Label>
              <Input id={`quantidade-${linha.chave}`} type="number" inputMode="decimal" min="0.01" step="any" value={linha.quantidade} disabled={salvando} onChange={(event) => setLinhas((atual) => atual.map((item) => item.chave === linha.chave ? { ...item, quantidade: event.target.value } : item))} />
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" className="w-full" disabled={salvando || opcoesCompletas.length === 0} onClick={() => setLinhas((atual) => [...atual, { chave: crypto.randomUUID(), opcaoChave: "", quantidade: "1" }])}>
          <Plus className="size-4" /> Adicionar SKU
        </Button>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onVoltar} disabled={salvando}><ChevronLeft className="size-4" /> Voltar</Button>
        <Button type="submit" disabled={salvando || opcoesCompletas.length === 0}>{salvando && <Loader2 className="size-4 animate-spin" />} Salvar composição</Button>
      </DialogFooter>
    </form>
  );
}
