import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

type Fato = { id: string; loja_id: number; item_id: number; produto: string | null; moto: string; serve: boolean; observacao: string | null; fonte: string; ativo: boolean };
type Produto = { loja_id: number; item_id: number; produto: string };

const novo = { chave: "", moto: "", serve: true, observacao: "" };

export function ChatCompat() {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [edit, setEdit] = useState<typeof novo | null>(null);

  const cfg = useQuery({
    queryKey: ["chat-compat-cfg"],
    queryFn: async () => {
      const { data, error } = await supabase.from("config").select("chat_auto_compat_ativo").eq("id", 1).maybeSingle();
      if (error) throw error;
      return (data as { chat_auto_compat_ativo?: boolean } | null)?.chat_auto_compat_ativo !== false;
    },
  });
  const fatos = useQuery({
    queryKey: ["chat-compat"],
    queryFn: async () => {
      const { data, error } = await supabase.from("chat_auto_compat").select("*").order("produto").order("moto").limit(5000);
      if (error) throw error;
      return (data ?? []) as Fato[];
    },
  });
  const produtos = useQuery({
    queryKey: ["chat-compat-produtos"],
    enabled: !!edit,
    queryFn: async () => {
      const { data, error } = await supabase.from("produtos").select("loja_id, item_id, produto").neq("loja_id", 999).limit(5000);
      if (error) throw error;
      const m = new Map<string, Produto>();
      for (const p of (data ?? []) as Produto[]) m.set(`${p.loja_id}:${p.item_id}`, p);
      return [...m.values()].sort((a, b) => a.produto.localeCompare(b.produto));
    },
  });

  const grupos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const g = new Map<string, { produto: string; fatos: Fato[] }>();
    for (const f of fatos.data ?? []) {
      const nome = f.produto ?? `Anúncio ${f.item_id}`;
      if (q && !nome.toLowerCase().includes(q) && !f.moto.toLowerCase().includes(q)) continue;
      const k = `${f.loja_id}:${f.item_id}`;
      if (!g.has(k)) g.set(k, { produto: nome, fatos: [] });
      g.get(k)!.fatos.push(f);
    }
    return [...g.entries()];
  }, [fatos.data, busca]);

  const inv = () => qc.invalidateQueries({ queryKey: ["chat-compat"] });
  const ligar = useMutation({
    mutationFn: async (v: boolean) => {
      const { error } = await supabase.from("config").update({ chat_auto_compat_ativo: v } as never).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat-compat-cfg"] }),
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });
  const alterar = useMutation({
    mutationFn: async (p: { id: string; ativo?: boolean; apagar?: boolean }) => {
      const { error } = p.apagar
        ? await supabase.from("chat_auto_compat").delete().eq("id", p.id)
        : await supabase.from("chat_auto_compat").update({ ativo: p.ativo }).eq("id", p.id);
      if (error) throw error;
    },
    onSuccess: inv,
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });
  const salvar = useMutation({
    mutationFn: async (e: typeof novo) => {
      const p = produtos.data?.find((x) => `${x.loja_id}:${x.item_id}` === e.chave);
      if (!p || !e.moto.trim()) throw new Error("Escolha o produto e escreva a moto");
      const { error } = await supabase.from("chat_auto_compat").insert({
        loja_id: p.loja_id, item_id: p.item_id, produto: p.produto, moto: e.moto.trim(), serve: e.serve,
        observacao: e.observacao.trim() || null, fonte: "manual",
      });
      if (error) throw new Error(error.code === "23505" ? "Essa moto já está cadastrada nesse produto" : error.message);
    },
    onSuccess: () => { setEdit(null); toast.success("Compatibilidade salva"); inv(); },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  return (
    <Card>
      <CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pb-3">
        <div className="min-w-0">
          <CardTitle className="text-base">Compatibilidade com motos</CardTitle>
          <CardDescription>
            Quando o comprador pergunta se o produto serve numa moto, o robô responde só se essa moto estiver aqui. Senão, vai para atendimento humano.
          </CardDescription>
        </div>
        <Switch aria-label="Ligar respostas de compatibilidade" checked={cfg.data ?? true} disabled={cfg.isLoading || ligar.isPending} onCheckedChange={(v) => ligar.mutate(v)} />
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input placeholder="Buscar produto ou moto" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Button size="sm" onClick={() => setEdit({ ...novo })}><Plus className="size-4" /> Nova</Button>
        </div>
        {edit && (
          <div className="flex flex-col gap-2 rounded-md border border-primary/40 p-3">
            <Label htmlFor="cp-prod">Produto</Label>
            <select id="cp-prod" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={edit.chave} onChange={(e) => setEdit({ ...edit, chave: e.target.value })}>
              <option value="">{produtos.isLoading ? "Carregando…" : "Escolha o produto"}</option>
              {(produtos.data ?? []).map((p) => <option key={`${p.loja_id}:${p.item_id}`} value={`${p.loja_id}:${p.item_id}`}>{p.produto}</option>)}
            </select>
            <Label htmlFor="cp-moto">Moto (marca, modelo, cilindrada e ano)</Label>
            <Input id="cp-moto" placeholder="Ex.: Honda Biz 125 2010" value={edit.moto} onChange={(e) => setEdit({ ...edit, moto: e.target.value })} />
            <div className="flex items-center gap-2">
              <Switch id="cp-serve" checked={edit.serve} onCheckedChange={(v) => setEdit({ ...edit, serve: v })} />
              <Label htmlFor="cp-serve">{edit.serve ? "Serve" : "Não serve"}</Label>
            </div>
            <Label htmlFor="cp-obs">Observação (opcional, vai junto na resposta)</Label>
            <Input id="cp-obs" value={edit.observacao} onChange={(e) => setEdit({ ...edit, observacao: e.target.value })} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setEdit(null)}>Cancelar</Button>
              <Button size="sm" disabled={salvar.isPending} onClick={() => salvar.mutate(edit)}>Salvar</Button>
            </div>
          </div>
        )}
        {fatos.data && grupos.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma compatibilidade cadastrada.</p>}
        {grupos.map(([k, g]) => (
          <div key={k} className="rounded-md border border-border/60 p-3">
            <p className="mb-1 truncate font-medium">{g.produto}</p>
            {g.fatos.map((f) => (
              <div key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-border/40 py-1 text-sm">
                <div className="min-w-0">
                  <span className="mr-2">{f.moto}</span>
                  <Badge variant={f.serve ? "default" : "outline"}>{f.serve ? "Serve" : "Não serve"}</Badge>
                  {f.observacao && <p className="truncate text-xs text-muted-foreground">{f.observacao}</p>}
                </div>
                <div className="flex items-center gap-1">
                  <Switch aria-label={`Ativar ${f.moto}`} checked={f.ativo} onCheckedChange={(v) => alterar.mutate({ id: f.id, ativo: v })} />
                  <Button variant="ghost" size="icon" aria-label="Apagar" onClick={() => confirm(`Apagar "${f.moto}"?`) && alterar.mutate({ id: f.id, apagar: true })}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
