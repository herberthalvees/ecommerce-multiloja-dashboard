import { createLazyFileRoute } from "@tanstack/react-router";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  definirIaAtiva,
  definirModeloIA,
  enviarMensagemShopee,
  garantirHistoricoImportado,
  importarHistoricoChatIA,
  listarConversasShopee,
  listarMensagensShopee,
  responderChatsPendentesIA,
  salvarChaveAnthropic,
  statusChaveAnthropic,
} from "@/lib/chat.functions";
import type { Conversa } from "@/lib/chat.server";

export const Route = createLazyFileRoute("/_authenticated/chat")({
  component: ChatPage,
});

type Resposta = {
  id: string;
  titulo: string;
  corpo: string;
  ordem: number;
  ativo: boolean;
};

function horaCurta(iso: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const ROTULOS_TIPO: Record<string, string> = {
  item: "Produto mencionado",
  order: "Pedido mencionado",
  image: "Imagem enviada",
  image_with_text: "Imagem enviada",
  video: "Vídeo enviado",
  sticker: "Sticker enviado",
  voucher: "Cupom enviado",
  faq: "Mensagem automática",
};

function linkConversaShopee(conversationId?: string | null) {
  return conversationId
    ? `https://seller.shopee.com.br/webchat/conversations/${conversationId}`
    : "https://seller.shopee.com.br/webchat/conversations";
}

function deepLinksApp(conversationId?: string | null) {
  const id = conversationId ?? "";
  return [
    id ? `shopee://seller/chat?conversationId=${id}` : "shopee://seller/chat",
    id ? `shopeeseller://chat?conversationId=${id}` : "shopeeseller://chat",
  ];
}

/** Tenta abrir o app da Shopee; se nada abrir em ~1,2s, cai para o link web. */
function abrirConversaShopee(conversationId?: string | null) {
  const web = linkConversaShopee(conversationId);
  if (typeof window === "undefined") return;
  const ehMobile = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!ehMobile) {
    window.open(web, "_blank", "noopener,noreferrer");
    return;
  }

  let saiu = false;
  const marcarSaida = () => {
    if (document.hidden) saiu = true;
  };
  document.addEventListener("visibilitychange", marcarSaida);

  const [primeiro, segundo] = deepLinksApp(conversationId);
  window.location.href = primeiro;
  const tentaSegundo = window.setTimeout(() => {
    if (!saiu) window.location.href = segundo;
  }, 500);

  window.setTimeout(() => {
    window.clearTimeout(tentaSegundo);
    document.removeEventListener("visibilitychange", marcarSaida);
    if (!saiu) window.open(web, "_blank", "noopener,noreferrer");
  }, 1400);
}

function rotuloAnexo(tipo: string, texto: string) {
  if (ROTULOS_TIPO[tipo]) return ROTULOS_TIPO[tipo];
  const limpo = texto.replace(/^\[|\]$/g, "").trim();
  return limpo ? `Anexo: ${limpo}` : "Anexo";
}

type Loja = { id: number; nome: string };

function ChatPage() {
  const qc = useQueryClient();
  const conversasFn = useServerFn(listarConversasShopee);
  const mensagensFn = useServerFn(listarMensagensShopee);
  const enviarFn = useServerFn(enviarMensagemShopee);

  // "selecionada" = chave única `${lojaId}:${conversation_id}` (as duas lojas ficam juntas).
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [soPendentes, setSoPendentes] = useState(false);
  const fimRef = useRef<HTMLDivElement | null>(null);

  const lojas = useQuery<Loja[]>({
    queryKey: ["lojas-ativas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lojas" as any)
        .select("id, nome")
        .eq("status", "ativa")
        .order("id");
      if (error) throw error;
      return (data ?? []) as unknown as Loja[];
    },
  });

  const listaLojas = lojas.data ?? [];
  const conversasPorLoja = useQueries({
    queries: listaLojas.map((l) => ({
      queryKey: ["chat-conversas", l.id],
      queryFn: () => conversasFn({ data: { lojaId: l.id } }),
      refetchInterval: 60_000,
    })),
  });
  const carregandoConversas = lojas.isLoading || conversasPorLoja.some((q) => q.isLoading);

  const todas = useMemo(() => {
    const out: Array<Conversa & { chave: string; lojaId: number; lojaNome: string }> = [];
    conversasPorLoja.forEach((q, i) => {
      const loja = listaLojas[i];
      if (!loja || !q.data || !("conversas" in q.data)) return;
      for (const c of q.data.conversas) {
        out.push({ ...c, chave: `${loja.id}:${c.conversation_id}`, lojaId: loja.id, lojaNome: loja.nome });
      }
    });
    return out.sort((a, b) => (b.ultima_em ?? "").localeCompare(a.ultima_em ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversasPorLoja.map((q) => q.dataUpdatedAt).join(","), listaLojas]);
  const pendentes = todas.filter((c) => c.pendente).length;
  const lista = useMemo(() => {
    const base = soPendentes ? todas.filter((c) => c.pendente) : todas;
    return [...base].sort((a, b) => Number(b.pendente) - Number(a.pendente));
  }, [todas, soPendentes]);
  const erroConversas =
    conversasPorLoja
      .map((q, i) =>
        q.data && !q.data.ok ? `${listaLojas[i]?.nome ?? "Loja"}: ${(q.data as any).error}` : null,
      )
      .filter(Boolean)
      .join(" · ") || null;
  const atual = useMemo(() => todas.find((c) => c.chave === selecionada) ?? null, [todas, selecionada]);
  const lojaId = atual?.lojaId ?? null;
  const mostrarLoja = listaLojas.length > 1;

  const mensagens = useQuery({
    queryKey: ["chat-mensagens", selecionada, atual?.to_id ?? null],
    enabled: !!atual,
    queryFn: () =>
      mensagensFn({
        data: { conversationId: atual!.conversation_id, buyerId: atual!.to_id, lojaId: atual!.lojaId },
      }),
    refetchInterval: 30_000,
  });

  const itensMensagens =
    mensagens.data && "mensagens" in mensagens.data ? mensagens.data.mensagens : [];

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
  }, [itensMensagens.length, selecionada]);

  const respostas = useQuery({
    queryKey: ["chat-respostas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chat_respostas_rapidas")
        .select("*")
        .order("ordem", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Resposta[];
    },
  });

  const enviar = useMutation({
    mutationFn: async () => {
      if (!atual) throw new Error("Selecione uma conversa");
      const r = await enviarFn({
        data: {
          toId: atual.to_id,
          texto,
          conversationId: atual.conversation_id,
          comprador: atual.to_name,
          lojaId: atual.lojaId,
        },
      });
      if (!r.ok) throw new Error((r as any).error ?? "falha ao enviar");
      return r;
    },
    onSuccess: () => {
      setTexto("");
      toast.success("Mensagem enviada");
      qc.invalidateQueries({ queryKey: ["chat-mensagens", selecionada] });
      qc.invalidateQueries({ queryKey: ["chat-conversas", lojaId] });
    },
    onError: (e: Error) => toast.error("Não foi possível enviar", { description: e.message }),
  });

  const ativos = (respostas.data ?? []).filter((r) => r.ativo);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Chat Shopee</h1>
          <p className="text-sm text-muted-foreground">
            Conversas de todas as lojas juntas. Responda usando textos prontos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              qc.invalidateQueries({ queryKey: ["chat-conversas"] });
              if (selecionada) qc.invalidateQueries({ queryKey: ["chat-mensagens", selecionada] });
            }}
          >
            <RefreshCw className="size-4" /> Atualizar
          </Button>
        </div>
      </header>

      <Tabs defaultValue="conversas">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="conversas">Conversas</TabsTrigger>
          <TabsTrigger value="textos">Textos prontos</TabsTrigger>
          <TabsTrigger value="auto">Automático</TabsTrigger>
        </TabsList>

        <TabsContent value="conversas" className="mt-4">
          {erroConversas && (
            <Card className="mb-4 border-destructive/40">
              <CardContent className="py-4 text-sm text-destructive">
                Não foi possível carregar as conversas: {erroConversas}
              </CardContent>
            </Card>
          )}
          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            <Card className={selecionada ? "hidden lg:block" : ""}>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Conversas</CardTitle>
                <CardDescription>
                  {pendentes > 0 ? `${pendentes} sem resposta` : "Todas as conversas respondidas"}
                </CardDescription>
                <Button
                  variant={soPendentes ? "default" : "outline"}
                  size="sm"
                  className="mt-2 w-fit"
                  onClick={() => setSoPendentes((v) => !v)}
                >
                  {soPendentes ? "Mostrar todas" : "Só sem resposta"}
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <ScrollArea className="h-[300px] lg:h-[520px]">
                  <div className="flex flex-col">
                    {carregandoConversas &&
                      Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="border-b border-border/50 p-3">
                          <Skeleton className="mb-2 h-4 w-28" />
                          <Skeleton className="h-3 w-40" />
                        </div>
                      ))}
                    {!carregandoConversas && lista.length === 0 && (
                      <p className="p-4 text-sm text-muted-foreground">
                        Nenhuma conversa encontrada.
                      </p>
                    )}
                    {lista.map((c) => (
                      <button
                        key={c.chave}
                        type="button"
                        onClick={() => setSelecionada(c.chave)}
                        className={
                          "border-b border-border/50 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 " +
                          (c.chave === selecionada ? "bg-primary/10" : "")
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {c.pendente && (
                              <span
                                aria-label="Sem resposta"
                                className="size-2 shrink-0 rounded-full bg-primary"
                              />
                            )}
                            <span
                              className={
                                "truncate text-sm " +
                                (c.pendente ? "font-semibold" : "font-medium text-muted-foreground")
                              }
                            >
                              {c.to_name}
                            </span>
                          </span>
                          {c.pendente ? (
                            <Badge className="shrink-0">
                              {c.nao_lidas > 0 ? c.nao_lidas : "Responder"}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {c.pendente ? "" : "Você: "}
                          {c.ultima_mensagem}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground/70">
                          {horaCurta(c.ultima_em)}
                          {mostrarLoja && (
                            <span className="ml-1.5 rounded border border-primary/40 px-1 py-px text-[10px] font-medium text-primary">
                              {c.lojaNome}
                            </span>
                          )}
                        </p>
                      </button>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            <Card className={selecionada ? "" : "hidden lg:block"}>
              <CardHeader className="flex-row items-center gap-2 pb-3">
                {selecionada && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="lg:hidden"
                    onClick={() => setSelecionada(null)}
                    aria-label="Voltar"
                  >
                    <ArrowLeft className="size-4" />
                  </Button>
                )}
                <div className="min-w-0">
                  <CardTitle className="truncate text-base">
                    {atual?.to_name ?? "Selecione uma conversa"}
                    {atual && mostrarLoja ? ` · ${atual.lojaNome}` : ""}
                  </CardTitle>
                  <CardDescription>
                    {atual ? "Histórico recente" : "Escolha um comprador na lista"}
                  </CardDescription>
                </div>
                {atual && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="ml-auto shrink-0"
                    onClick={() => abrirConversaShopee(atual.conversation_id)}
                  >
                    <ExternalLink className="size-4" /> Abrir na Shopee
                  </Button>
                )}
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <ScrollArea className="h-[320px] rounded-lg border border-border/60 bg-background/40 p-3 lg:h-[380px]">
                  {!selecionada && (
                    <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-muted-foreground">
                      <MessageSquare className="size-6" />
                      <p className="text-sm">Nenhuma conversa selecionada</p>
                    </div>
                  )}
                  {selecionada && mensagens.isLoading && (
                    <div className="space-y-3">
                      <Skeleton className="h-12 w-2/3" />
                      <Skeleton className="ml-auto h-12 w-2/3" />
                      <Skeleton className="h-12 w-1/2" />
                    </div>
                  )}
                  {selecionada && !mensagens.isLoading && (
                    <div className="flex flex-col gap-2">
                      {itensMensagens.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                          Sem mensagens nesta conversa.
                        </p>
                      )}
                      {itensMensagens.map((m) => (
                        <div
                          key={m.id}
                          className={
                            "flex w-full flex-col " + (m.de_loja ? "items-end" : "items-start")
                          }
                        >
                          <span className="mb-0.5 px-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                            {m.de_loja ? "Você" : (atual?.to_name ?? "Comprador")}
                          </span>
                          <div
                            className={
                              "max-w-[85%] px-3 py-2 text-sm whitespace-pre-wrap break-words " +
                              (m.de_loja
                                ? "rounded-2xl rounded-br-sm bg-primary text-primary-foreground"
                                : "rounded-2xl rounded-bl-sm border border-border bg-muted text-foreground")
                            }
                          >
                            {m.tipo && m.tipo !== "text" ? (
                              <button
                                type="button"
                                onClick={() => abrirConversaShopee(selecionada)}
                                className="inline-flex items-center gap-1.5 text-left underline underline-offset-2"
                              >
                                <ExternalLink className="size-3.5 shrink-0" />
                                {rotuloAnexo(m.tipo, m.texto)} — ver na Shopee
                              </button>
                            ) : (
                              m.texto
                            )}
                            <span
                              className={
                                "mt-1 block text-[10px] " +
                                (m.de_loja ? "text-primary-foreground/70" : "text-muted-foreground")
                              }
                            >
                              {horaCurta(m.em)}
                            </span>
                          </div>
                        </div>
                      ))}
                      <div ref={fimRef} />
                    </div>
                  )}
                </ScrollArea>

                <div className="flex flex-wrap gap-1.5">
                  {ativos.map((r) => (
                    <Button
                      key={r.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => setTexto(r.corpo)}
                    >
                      <Zap className="size-3" /> {r.titulo}
                    </Button>
                  ))}
                </div>

                <Textarea
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Escreva a resposta ou escolha um texto pronto…"
                  rows={5}
                  className="resize-y"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{texto.length}/2000</span>
                  <Button
                    onClick={() => enviar.mutate()}
                    disabled={!atual || texto.trim().length === 0 || enviar.isPending}
                  >
                    {enviar.isPending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Send className="size-4" />
                    )}
                    Enviar
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="textos" className="mt-4">
          <TextosProntos respostas={respostas.data ?? []} carregando={respostas.isLoading} />
        </TabsContent>

        <TabsContent value="auto" className="mt-4">
          <BaseConhecimento />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TextosProntos({ respostas, carregando }: { respostas: Resposta[]; carregando: boolean }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Resposta | null>(null);
  const [titulo, setTitulo] = useState("");
  const [corpo, setCorpo] = useState("");
  const [salvando, setSalvando] = useState(false);

  function abrirNovo() {
    setEditando(null);
    setTitulo("");
    setCorpo("");
    setAberto(true);
  }
  function abrirEdicao(r: Resposta) {
    setEditando(r);
    setTitulo(r.titulo);
    setCorpo(r.corpo);
    setAberto(true);
  }

  async function salvar() {
    if (!titulo.trim() || !corpo.trim()) {
      toast.error("Preencha título e mensagem");
      return;
    }
    setSalvando(true);
    const payload = { titulo: titulo.trim(), corpo: corpo.trim() };
    const { error } = editando
      ? await supabase.from("chat_respostas_rapidas").update(payload).eq("id", editando.id)
      : await supabase.from("chat_respostas_rapidas").insert({
          ...payload,
          ordem: (respostas.at(-1)?.ordem ?? 0) + 1,
        });
    setSalvando(false);
    if (error) {
      toast.error("Erro ao salvar", { description: error.message });
      return;
    }
    toast.success(editando ? "Texto atualizado" : "Texto criado");
    setAberto(false);
    qc.invalidateQueries({ queryKey: ["chat-respostas"] });
  }

  async function excluir(r: Resposta) {
    const { error } = await supabase.from("chat_respostas_rapidas").delete().eq("id", r.id);
    if (error) toast.error("Erro ao excluir", { description: error.message });
    else {
      toast.success("Texto excluído");
      qc.invalidateQueries({ queryKey: ["chat-respostas"] });
    }
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Clique em um texto na aba Conversas para preencher a resposta automaticamente.
        </p>
        <Button size="sm" onClick={abrirNovo}>
          <Plus className="size-4" /> Novo texto
        </Button>
      </div>

      {carregando && (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {respostas.map((r) => (
          <Card key={r.id}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm uppercase tracking-wide text-primary">
                {r.titulo}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{r.corpo}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(r.corpo);
                      toast.success("Texto copiado");
                    } catch {
                      toast.error("Não foi possível copiar");
                    }
                  }}
                >
                  <Copy className="size-4" /> Copiar
                </Button>
                <Button variant="outline" size="sm" onClick={() => abrirEdicao(r)}>
                  <Pencil className="size-4" /> Editar
                </Button>
                <Button variant="ghost" size="sm" onClick={() => excluir(r)}>
                  <Trash2 className="size-4 text-destructive" /> Excluir
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editando ? "Editar texto" : "Novo texto"}</DialogTitle>
            <DialogDescription>Mensagens prontas para responder compradores.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="titulo-texto">Título</Label>
              <Input
                id="titulo-texto"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Endereço incorreto"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="corpo-texto">Mensagem</Label>
              <Textarea
                id="corpo-texto"
                value={corpo}
                onChange={(e) => setCorpo(e.target.value)}
                rows={8}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={salvando}>
              {salvando && <Loader2 className="size-4 animate-spin" />} Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type Conhecimento = {
  id: string;
  pergunta: string;
  resposta: string;
  categoria: string | null;
  origem: "manual" | "aprendida";
  ativo: boolean;
  vezes_usada: number;
};

/** Chave da Anthropic configurável pelo próprio site — sem precisar
 * mexer em secret nenhum do Lovable. Nunca volta pro navegador depois
 * de salva; só dá pra saber se está configurada ou não. */
function ConfiguracaoIA() {
  const qc = useQueryClient();
  const statusFn = useServerFn(statusChaveAnthropic);
  const salvarFn = useServerFn(salvarChaveAnthropic);
  const importarFn = useServerFn(importarHistoricoChatIA);
  const garantirHistoricoFn = useServerFn(garantirHistoricoImportado);
  const definirAtivaFn = useServerFn(definirIaAtiva);
  const definirModeloFn = useServerFn(definirModeloIA);
  const responderPendentesFn = useServerFn(responderChatsPendentesIA);
  const [chave, setChave] = useState("");

  const status = useQuery({
    queryKey: ["chat-ia-chave-status"],
    queryFn: () => statusFn(),
  });

  // Dispara sozinho na 1ª vez que essa aba é aberta — sem precisar de
  // nenhum clique. Nas vezes seguintes só confirma que já rodou (rápido).
  useQuery({
    queryKey: ["chat-ia-historico-auto"],
    queryFn: async () => {
      const r = await garantirHistoricoFn();
      if (r.ok && !r.jaRodou && r.resultado.ok) {
        const total = r.resultado.lojas.reduce((s, l) => s + l.inseridos, 0);
        if (total > 0) {
          toast.success(`${total} respostas do histórico importadas automaticamente`, {
            description: "Já estão ativas na base de conhecimento.",
          });
          qc.invalidateQueries({ queryKey: ["chat-conhecimento"] });
        }
      }
      return r;
    },
    staleTime: Infinity,
    retry: false,
  });

  const salvar = useMutation({
    mutationFn: async () => {
      if (!chave.trim()) throw new Error("Cole a chave antes de salvar");
      return await salvarFn({ data: { chave } });
    },
    onSuccess: () => {
      toast.success("Chave salva");
      setChave("");
      qc.invalidateQueries({ queryKey: ["chat-ia-chave-status"] });
    },
    onError: (e: Error) => toast.error("Erro ao salvar", { description: e.message }),
  });

  const importar = useMutation({
    mutationFn: () => importarFn(),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Erro ao importar", { description: r.error });
      const totalInseridos = r.lojas.reduce((s, l) => s + l.inseridos, 0);
      const totalConversas = r.lojas.reduce((s, l) => s + l.conversas_analisadas, 0);
      toast.success(`${totalInseridos} respostas importadas do histórico`, {
        description: `${totalConversas} conversas analisadas. Já estão ativas na base de conhecimento abaixo.`,
      });
      qc.invalidateQueries({ queryKey: ["chat-conhecimento"] });
    },
    onError: (e: Error) => toast.error("Erro ao importar histórico", { description: e.message }),
  });

  const definirAtiva = useMutation({
    mutationFn: (ativo: boolean) => definirAtivaFn({ data: { ativo } }),
    onSuccess: (_r, ativo) => {
      toast.success(ativo ? "IA ligada" : "IA desligada");
      qc.invalidateQueries({ queryKey: ["chat-ia-chave-status"] });
    },
    onError: (e: Error) => toast.error("Erro ao atualizar", { description: e.message }),
  });

  const definirModelo = useMutation({
    mutationFn: (modelo: string) => definirModeloFn({ data: { modelo } }),
    onSuccess: () => {
      toast.success("Modelo atualizado");
      qc.invalidateQueries({ queryKey: ["chat-ia-chave-status"] });
    },
    onError: (e: Error) => toast.error("Erro ao atualizar modelo", { description: e.message }),
  });

  const responderPendentes = useMutation({
    mutationFn: () => responderPendentesFn(),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Erro ao responder pendentes", { description: r.error });
      const respondidas = r.lojas.reduce((s, l) => s + l.respondidas, 0);
      const escaladas = r.lojas.reduce((s, l) => s + l.escaladas, 0);
      const pendentes = r.lojas.reduce((s, l) => s + l.pendentes, 0);
      if (pendentes === 0) {
        toast.success("Nenhum chat pendente agora");
      } else {
        toast.success(`${respondidas} chat(s) respondido(s) pela IA`, {
          description:
            escaladas > 0
              ? `${escaladas} continuam pendentes por precisarem de atenção humana.`
              : `${pendentes} pendente(s) no total.`,
        });
      }
      qc.invalidateQueries({ queryKey: ["chat-conversas"] });
    },
    onError: (e: Error) => toast.error("Erro ao responder pendentes", { description: e.message }),
  });

  const configurada = status.data?.configurada ?? false;
  const ativa = status.data?.ativo ?? true;
  const modelo = status.data?.modelo ?? "claude-sonnet-5";
  const MODELOS_IA = [
    { valor: "claude-sonnet-5", rotulo: "Sonnet (recomendado)" },
    { valor: "claude-haiku-5-5", rotulo: "Haiku (mais barato e rápido)" },
    { valor: "claude-opus-5-5", rotulo: "Opus (mais caro, mais capaz)" },
  ];

  return (
    <Card className="mb-4">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <KeyRound className="size-4" /> Chave da IA (Anthropic)
        </CardTitle>
        <CardDescription>
          Gere em{" "}
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            console.anthropic.com
          </a>
          , cole aqui e salve. Pra trocar depois é só repetir — não precisa publicar nada no
          Lovable.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="chave-anthropic">Chave</Label>
            <Input
              id="chave-anthropic"
              type="password"
              value={chave}
              onChange={(e) => setChave(e.target.value)}
              placeholder={configurada ? "•••••••••••••••• (já configurada)" : "sk-ant-..."}
            />
          </div>
          <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
            {salvar.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <KeyRound className="size-4" />
            )}
            Salvar
          </Button>
          {!status.isLoading && (
            <Badge
              variant="outline"
              className={
                "h-6 shrink-0 gap-1 " +
                (configurada
                  ? "border-emerald-500/40 text-emerald-500"
                  : "border-destructive/40 text-destructive")
              }
            >
              {configurada && <Check className="size-3" />}
              {configurada ? "Configurada" : "Não configurada"}
            </Badge>
          )}
        </div>
        <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="ia-ativa" className="text-sm font-medium">
              IA respondendo sozinha
            </Label>
            <p className="text-xs text-muted-foreground">
              Desligue pra pausar as respostas automáticas sem perder a chave nem o que já foi
              aprendido. Enquanto estiver desligada, os chats só geram notificação normal.
            </p>
          </div>
          <Switch
            id="ia-ativa"
            checked={ativa}
            disabled={!configurada || definirAtiva.isPending || status.isLoading}
            onCheckedChange={(v) => definirAtiva.mutate(v)}
          />
        </div>
        <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="ia-modelo" className="text-sm font-medium">
              Modelo usado nas respostas
            </Label>
            <p className="text-xs text-muted-foreground">
              Haiku sai mais barato e rápido; se notar respostas piores, volte pro Sonnet a
              qualquer momento, sem precisar publicar nada.
            </p>
          </div>
          <Select
            value={modelo}
            disabled={!configurada || definirModelo.isPending || status.isLoading}
            onValueChange={(v) => definirModelo.mutate(v)}
          >
            <SelectTrigger id="ia-modelo" className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODELOS_IA.map((m) => (
                <SelectItem key={m.valor} value={m.valor}>
                  {m.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Isso já roda sozinho, uma vez, assim que essa aba é aberta: importa perguntas que
            compradores já fizeram e respostas que você já mandou de verdade no chat. Use este
            botão só se quiser repetir manualmente (ex.: puxar conversas mais recentes).
          </p>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => importar.mutate()}
            disabled={importar.isPending}
          >
            {importar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Importar histórico de conversas
          </Button>
        </div>
        <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Responde agora os chats pendentes que a IA ainda não respondeu — por exemplo, por
            terem ficado sem resposta enquanto ela estava desligada. Só usa a IA se ela estiver
            ligada e configurada; o que ela não tiver certeza continua pendente pra você.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => responderPendentes.mutate()}
            disabled={responderPendentes.isPending || !configurada || !ativa}
          >
            {responderPendentes.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Zap className="size-4" />
            )}
            Responder chats sem resposta
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** O agente de IA aprende sozinho com as respostas manuais do vendedor —
 * essa aba é onde dá pra ver, corrigir ou desativar o que ele aprendeu. */
function BaseConhecimento() {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Conhecimento | null>(null);
  const [pergunta, setPergunta] = useState("");
  const [resposta, setResposta] = useState("");
  const [categoria, setCategoria] = useState("");
  const [salvando, setSalvando] = useState(false);

  const itens = useQuery<Conhecimento[]>({
    queryKey: ["chat-conhecimento"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("chat_conhecimento")
        .select("id, pergunta, resposta, categoria, origem, ativo, vezes_usada")
        .order("vezes_usada", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Conhecimento[];
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["chat-conhecimento"] });

  function abrirNovo() {
    setEditando(null);
    setPergunta("");
    setResposta("");
    setCategoria("");
    setAberto(true);
  }
  function abrirEdicao(c: Conhecimento) {
    setEditando(c);
    setPergunta(c.pergunta);
    setResposta(c.resposta);
    setCategoria(c.categoria ?? "");
    setAberto(true);
  }

  async function salvar() {
    if (!pergunta.trim() || !resposta.trim()) {
      toast.error("Preencha a pergunta e a resposta");
      return;
    }
    setSalvando(true);
    const payload = {
      pergunta: pergunta.trim(),
      resposta: resposta.trim(),
      categoria: categoria.trim() || null,
    };
    const { error } = editando
      ? await (supabase as any).from("chat_conhecimento").update(payload).eq("id", editando.id)
      : await (supabase as any).from("chat_conhecimento").insert({ ...payload, origem: "manual" });
    setSalvando(false);
    if (error) {
      toast.error("Erro ao salvar", { description: error.message });
      return;
    }
    toast.success(editando ? "Atualizado" : "Adicionado à base de conhecimento");
    setAberto(false);
    refresh();
  }

  async function alternarAtivo(c: Conhecimento, ativo: boolean) {
    const { error } = await (supabase as any)
      .from("chat_conhecimento")
      .update({ ativo })
      .eq("id", c.id);
    if (error) return toast.error("Erro ao atualizar", { description: error.message });
    refresh();
  }

  async function excluir(c: Conhecimento) {
    const { error } = await (supabase as any).from("chat_conhecimento").delete().eq("id", c.id);
    if (error) return toast.error("Erro ao excluir", { description: error.message });
    toast.success("Removido");
    refresh();
  }

  return (
    <>
      <ConfiguracaoIA />

      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          A IA responde sozinha quando tem confiança alta e some com termos que a Shopee pune.
          Quando ela não sabe, a conversa continua normal pra você — e a sua resposta manual vira
          uma entrada aqui, pronta pra próxima vez.
        </p>
        <Button size="sm" onClick={abrirNovo}>
          <Plus className="size-4" /> Adicionar
        </Button>
      </div>

      {itens.isLoading && (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      )}

      {!itens.isLoading && (itens.data ?? []).length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Nada aprendido ainda — conforme você responder conversas que a IA não soube, elas vão
          aparecer aqui.
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {(itens.data ?? []).map((c) => (
          <Card key={c.id} className={c.ativo ? "" : "opacity-60"}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  {c.origem === "aprendida" && <Sparkles className="size-3.5 text-primary" />}
                  <span className="line-clamp-1">{c.pergunta}</span>
                </CardTitle>
                <Switch
                  checked={c.ativo}
                  onCheckedChange={(v) => alternarAtivo(c, v)}
                  aria-label="Ativa"
                />
              </div>
              <CardDescription className="flex items-center gap-2 text-xs">
                <Badge variant="outline" className="h-4 px-1 text-[10px]">
                  {c.origem === "aprendida" ? "Aprendida" : "Manual"}
                </Badge>
                {c.categoria && <span>{c.categoria}</span>}
                <span className="ml-auto">{c.vezes_usada}× usada</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{c.resposta}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => abrirEdicao(c)}>
                  <Pencil className="size-4" /> Editar
                </Button>
                <Button variant="ghost" size="sm" onClick={() => excluir(c)}>
                  <Trash2 className="size-4 text-destructive" /> Excluir
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editando ? "Editar conhecimento" : "Novo conhecimento"}</DialogTitle>
            <DialogDescription>
              A IA usa isso como referência pra responder perguntas parecidas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pergunta-ia">Pergunta (como o comprador costuma perguntar)</Label>
              <Textarea
                id="pergunta-ia"
                value={pergunta}
                onChange={(e) => setPergunta(e.target.value)}
                rows={2}
                placeholder="Ex.: Quanto tempo demora pra enviar?"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="resposta-ia">Resposta</Label>
              <Textarea
                id="resposta-ia"
                value={resposta}
                onChange={(e) => setResposta(e.target.value)}
                rows={5}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="categoria-ia">Categoria (opcional)</Label>
              <Input
                id="categoria-ia"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                placeholder="Ex.: Entrega"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={salvando}>
              {salvando && <Loader2 className="size-4 animate-spin" />} Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
