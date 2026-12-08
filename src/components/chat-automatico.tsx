import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ChatCompat } from "@/components/chat-compat";

type Assunto = { id: string; titulo: string; quando_usar: string; resposta: string; ordem: number; ativo: boolean };
type Registro = { id: string; comprador: string | null; texto_cliente: string | null; decisao: string; assunto_titulo: string | null; erro: string | null; created_at: string };

const vazio = { titulo: "", quando_usar: "", resposta: "" };

export function ChatAutomatico() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<{ id?: string; titulo: string; quando_usar: string; resposta: string } | null>(null);

  const cfg = useQuery({
    queryKey: ["chat-auto-cfg"],
    queryFn: async () => {
      const { data, error } = await supabase.from("config").select("chat_auto_ativo").eq("id", 1).maybeSingle();
      if (error) throw error;
      return Boolean((data as { chat_auto_ativo?: boolean } | null)?.chat_auto_ativo);
    },
  });
  const assuntos = useQuery({
    queryKey: ["chat-auto-assuntos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("chat_auto_assuntos").select("*").order("ordem");
      if (error) throw error;
      return (data ?? []) as Assunto[];
    },
  });
  const registros = useQuery({
    queryKey: ["chat-auto-registros"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chat_auto_registros")
        .select("id, comprador, texto_cliente, decisao, assunto_titulo, erro, created_at")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as Registro[];
    },
  });

  const regras = useQuery({
    queryKey: ["chat-auto-regras"],
    queryFn: async () => {
      const { data, error } = await supabase.from("config").select("chat_auto_regras").eq("id", 1).maybeSingle();
      if (error) throw error;
      return (data as { chat_auto_regras?: string } | null)?.chat_auto_regras ?? "";
    },
  });
  const [regrasTxt, setRegrasTxt] = useState<string | null>(null);
  const salvarRegras = useMutation({
    mutationFn: async (t: string) => {
      const { error } = await supabase.from("config").update({ chat_auto_regras: t } as never).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Regras salvas"); setRegrasTxt(null); qc.invalidateQueries({ queryKey: ["chat-auto-regras"] }); },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  const ligar = useMutation({
    mutationFn: async (v: boolean) => {
      const { error } = await supabase.from("config").update({ chat_auto_ativo: v } as never).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v ? "Atendimento automático ligado" : "Atendimento automático desligado");
      qc.invalidateQueries({ queryKey: ["chat-auto-cfg"] });
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  const salvar = useMutation({
    mutationFn: async (a: NonNullable<typeof edit>) => {
      const campos = { titulo: a.titulo.trim(), quando_usar: a.quando_usar.trim(), resposta: a.resposta.trim() };
      if (!campos.titulo || !campos.quando_usar || !campos.resposta) throw new Error("Preencha os três campos");
      const { error } = a.id
        ? await supabase.from("chat_auto_assuntos").update(campos).eq("id", a.id)
        : await supabase.from("chat_auto_assuntos").insert({ ...campos, ordem: (assuntos.data?.length ?? 0) + 1 });
      if (error) throw new Error(error.code === "23505" ? "Já existe um assunto com esse nome" : error.message);
    },
    onSuccess: () => {
      setEdit(null);
      toast.success("Assunto salvo");
      qc.invalidateQueries({ queryKey: ["chat-auto-assuntos"] });
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  const alterar = useMutation({
    mutationFn: async (p: { id: string; ativo?: boolean; apagar?: boolean }) => {
      const { error } = p.apagar
        ? await supabase.from("chat_auto_assuntos").delete().eq("id", p.id)
        : await supabase.from("chat_auto_assuntos").update({ ativo: p.ativo }).eq("id", p.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat-auto-assuntos"] }),
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4">
          <div className="min-w-0">
            <p className="font-medium">Atendimento automático</p>
            <p className="text-sm text-muted-foreground">
              Responde sozinho só quando a mensagem bate com um assunto abaixo. Se não bater, avisa o comprador que
              um atendente vai responder e manda o aviso no grupo do WhatsApp.
            </p>
          </div>
          <Switch
            aria-label="Ligar atendimento automático"
            checked={cfg.data ?? false}
            disabled={cfg.isLoading || ligar.isPending}
            onCheckedChange={(v) => ligar.mutate(v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Regras do atendimento</CardTitle>
          <CardDescription>Como o robô deve decidir e onde procurar cada resposta. Pode mudar quando quiser.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Textarea aria-label="Regras do atendimento" rows={8} maxLength={4000} value={regrasTxt ?? regras.data ?? ""} onChange={(e) => setRegrasTxt(e.target.value)} />
          <div className="flex justify-end">
            <Button size="sm" disabled={regrasTxt === null || salvarRegras.isPending} onClick={() => regrasTxt !== null && salvarRegras.mutate(regrasTxt)}>Salvar regras</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pb-3">
          <div className="min-w-0">
            <CardTitle className="text-base">Assuntos</CardTitle>
            <CardDescription>Cada assunto tem uma resposta só. O robô nunca inventa texto.</CardDescription>
          </div>
          <Button size="sm" onClick={() => setEdit({ ...vazio })}>
            <Plus className="size-4" /> Novo
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {edit && (
            <div className="flex flex-col gap-2 rounded-md border border-primary/40 p-3">
              <Label htmlFor="ass-titulo">Assunto</Label>
              <Input id="ass-titulo" value={edit.titulo} onChange={(e) => setEdit({ ...edit, titulo: e.target.value })} />
              <Label htmlFor="ass-quando">Quando usar</Label>
              <Textarea id="ass-quando" rows={2} value={edit.quando_usar} onChange={(e) => setEdit({ ...edit, quando_usar: e.target.value })} />
              <Label htmlFor="ass-resp">Resposta enviada</Label>
              <Textarea id="ass-resp" rows={5} value={edit.resposta} onChange={(e) => setEdit({ ...edit, resposta: e.target.value })} />
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setEdit(null)}>Cancelar</Button>
                <Button size="sm" disabled={salvar.isPending} onClick={() => salvar.mutate(edit)}>Salvar</Button>
              </div>
            </div>
          )}
          {(assuntos.data ?? []).map((a) => (
            <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-md border border-border/60 p-3">
              <div className="min-w-0">
                <p className="font-medium">{a.titulo}</p>
                <p className="text-xs text-muted-foreground">Quando: {a.quando_usar}</p>
                <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm">{a.resposta}</p>
              </div>
              <div className="flex items-start gap-1">
                <Switch aria-label={`Ativar ${a.titulo}`} checked={a.ativo} onCheckedChange={(v) => alterar.mutate({ id: a.id, ativo: v })} />
                <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => setEdit(a)}>
                  <Pencil className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Apagar"
                  onClick={() => confirm(`Apagar o assunto "${a.titulo}"?`) && alterar.mutate({ id: a.id, apagar: true })}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <ChatCompat />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Últimos atendimentos</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {(registros.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nenhum atendimento ainda.</p>}
          {(registros.data ?? []).map((r) => (
            <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-border/50 pb-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{r.comprador ?? "Comprador"}</p>
                <p className="truncate text-muted-foreground">{r.texto_cliente}</p>
                {r.decisao === "humano" && r.erro && <p className="truncate text-xs text-muted-foreground">Motivo: {r.erro}</p>}
              </div>
              <div className="text-right">
                <Badge variant={r.decisao === "respondido" ? "default" : "outline"}>
                  {r.decisao === "respondido" ? r.assunto_titulo ?? "Respondido" : r.decisao === "humano" ? "Humano" : "Processando"}
                </Badge>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(r.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}
                </p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
