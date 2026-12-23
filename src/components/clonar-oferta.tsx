import { Copy, CalendarDays } from "lucide-react";
import { parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Calendar } from "./ui/calendar";
import { useIsMobile } from "@/hooks/use-mobile";
import { atalho, chaveDia, periodo, mesmoHorario, horario, sobreposicao } from "@/lib/agenda-clone";
const dataBR = (d: string) => d.split("-").reverse().join("/");
import { useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { clonarOferta } from "@/lib/clonar.functions";
import { diaBrasilia } from "@/lib/clonar";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "./ui/dialog";
const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function ClonarOferta({
  loja,
  oferta,
}: {
  loja: { id: number; nome: string };
  oferta: { id: string; inicio: number; fim: number };
}) {
  const hoje = diaBrasilia(Date.now() / 1000);
  const sugestao = diaBrasilia(oferta.inicio + 86400);
  const inicial = sugestao < hoje ? hoje : sugestao;
  const celular = useIsMobile();
  const [aberto, abrir] = useState(false);
  const [fase, ir] = useState<"datas" | "horarios" | "revisao" | "fim">("datas");
  const [dias, definir] = useState([inicial]);
  const [mes, mudarMes] = useState(parseISO(inicial));
  const [intervalo, modo] = useState(true);
  const [inicio, marcarInicio] = useState("");
  const [progresso, informar] = useState("");
  const trava = useRef(false);
  const cancelar = useRef(false);
  const chamar = useServerFn(clonarOferta);
  const cache = useQueryClient();
  type Previa = Extract<Awaited<ReturnType<typeof chamar>>, { tipo: "revisao" }>;
  type Linha = { dia: string; previa?: Previa; slot: number; marcada: boolean; aviso?: string };
  const [linhas, exibir] = useState<Linha[]>([]);
  const [retornos, relatar] = useState<Record<string, string>>({});
  const [parando, parar] = useState(false);
  const ocupado = !!progresso;
  const aptas = linhas.filter((l) => l.previa && l.slot);
  const escolhidas = aptas.filter((l) => l.marcada);
  const todas = aptas.length > 0 && aptas.length === escolhidas.length;
  const faixa = (l: Linha) => l.previa!.faixas.find((f) => f.timeslot_id === l.slot)!;
  const conflito = sobreposicao(escolhidas.map(faixa));
  function abrirModal(v: boolean) {
    if (trava.current) return;
    if (v) {
      ir("datas");
      definir([inicial]);
      mudarMes(parseISO(inicial));
      marcarInicio("");
      modo(true);
      exibir([]);
      relatar({});
    } else if (fase === "fim") void cache.invalidateQueries({ queryKey: ["ofertas-relampago"] });
    abrir(v);
  }
  function selecionar(dia: string) {
    if (intervalo) {
      definir(inicio ? periodo(inicio, dia) : [dia]);
      marcarInicio(inicio ? "" : dia);
    } else
      definir((atuais) =>
        atuais.includes(dia) ? atuais.filter((d) => d !== dia) : [...atuais, dia].sort(),
      );
  }
  async function consultar() {
    if (trava.current || !dias.length) return;
    trava.current = true;
    cancelar.current = false;
    parar(false);
    exibir([]);
    ir("horarios");
    let produtos = "";
    try {
      for (const [i, dia] of dias.entries()) {
        if (cancelar.current) break;
        informar("Consultando " + (i + 1) + " de " + dias.length);
        let linha: Linha = { dia, slot: 0, marcada: false };
        try {
          const r = await chamar({ data: { loja: loja.id, origem: oferta.id, dia } });
          if (r.tipo === "revisao") {
            const lista = JSON.stringify(r.lista);
            if (!produtos) produtos = lista;
            if (lista !== produtos) linha.aviso = "Produtos alterados. Consulte novamente.";
            else {
              linha.previa = r;
              linha.slot = r.faixas.find((f) => mesmoHorario(f, oferta))?.timeslot_id ?? 0;
            }
          } else linha.aviso = r.mensagem;
        } catch {
          linha.aviso = "Falha na consulta deste dia.";
        }
        exibir((atuais) => [...atuais, linha]);
      }
    } finally {
      trava.current = false;
      informar("");
      parar(false);
    }
  }
  async function publicar() {
    if (trava.current || fase !== "revisao" || !escolhidas.length || conflito) return;
    trava.current = true;
    cancelar.current = false;
    parar(false);
    ir("fim");
    relatar({});
    try {
      for (const [i, l] of escolhidas.entries()) {
        if (cancelar.current) {
          relatar((a) => ({ ...a, [l.dia]: "Não enviada." }));
          continue;
        }
        informar("Publicando " + (i + 1) + " de " + escolhidas.length + " · " + dataBR(l.dia));
        let mensagem: string;
        try {
          const r = await chamar({
            data: {
              loja: loja.id,
              origem: oferta.id,
              dia: l.dia,
              confirmar: { slot: l.slot, assinatura: l.previa!.assinatura },
            },
          });
          mensagem = r.tipo === "revisao" ? "Sem confirmação. Confira a Shopee." : r.mensagem;
        } catch {
          mensagem = "Sem confirmação. Confira a Shopee antes de repetir.";
        }
        relatar((a) => ({ ...a, [l.dia]: mensagem }));
      }
    } finally {
      trava.current = false;
      informar("");
      parar(false);
    }
  }
  const titulo = {
    datas: "Escolha as datas",
    horarios: "Selecione o intervalo de tempo",
    revisao: "Revise as ofertas",
    fim: "Resultado por dia",
  };
  return (
    <Dialog open={aberto} onOpenChange={abrirModal}>
      <DialogTrigger asChild>
        <Button size="sm" title="Clonar oferta" aria-label={"Clonar oferta " + oferta.id}>
          <Copy aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[96vw] max-w-3xl max-h-[92dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto p-4 sm:p-6">
        <DialogTitle>{titulo[fase]}</DialogTitle>
        <DialogDescription>
          {loja.nome} · #{oferta.id} · Horário de Brasília
        </DialogDescription>
        {fase === "datas" && (
          <>
            <div className="flex gap-2">
              {[true, false].map((v) => (
                <Button
                  key={String(v)}
                  size="sm"
                  aria-pressed={intervalo === v}
                  variant={intervalo === v ? "default" : "outline"}
                  onClick={() => {
                    modo(v);
                    marcarInicio("");
                    definir([]);
                  }}
                >
                  {v ? "Intervalo" : "Dias avulsos"}
                </Button>
              ))}
            </div>
            <div className="flex flex-col gap-3 md:flex-row md:justify-between">
              <div className="flex flex-wrap gap-1 md:flex-col md:border-r md:pr-3">
                {([0, 7, 30, "mes"] as const).map((v, i) => (
                  <Button
                    className="justify-start"
                    size="sm"
                    variant="ghost"
                    key={v}
                    onClick={() => {
                      const lista = atalho(parseISO(hoje), v);
                      definir(lista);
                      marcarInicio("");
                      mudarMes(parseISO(lista[0]));
                    }}
                  >
                    {["Hoje", "Próximos 7 dias", "Próximos 30 dias", "Este mês"][i]}
                  </Button>
                ))}
              </div>
              <Calendar
                className="mx-auto p-1 [--cell-size:min(10vw,2.1rem)]"
                locale={ptBR}
                weekStartsOn={1}
                showOutsideDays={false}
                today={parseISO(hoje)}
                startMonth={parseISO(hoje)}
                month={mes}
                onMonthChange={mudarMes}
                numberOfMonths={celular ? 1 : 2}
                mode="multiple"
                selected={dias.map((d) => parseISO(d))}
                onSelect={(_, d) => selecionar(chaveDia(d))}
                disabled={{ before: parseISO(hoje) }}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              {intervalo
                ? inicio
                  ? "Escolha o fim do período ou continue com um dia."
                  : "Marque o primeiro e o último dia."
                : "Toque nos dias para marcar ou desmarcar."}{" "}
              {dias.length > 0 && (
                <strong className="text-foreground">
                  {dias.length === 1 ? dataBR(dias[0]) : dias.length + " dias"}
                </strong>
              )}
            </p>
          </>
        )}
        {fase === "horarios" && (
          <>
            <Button
              className="w-fit"
              variant="outline"
              disabled={ocupado}
              onClick={() => {
                ir("datas");
                marcarInicio("");
              }}
            >
              <CalendarDays />
              {dataBR(dias[0])}
              {dias.length > 1 ? " → " + dataBR(dias[dias.length - 1]) : ""}
            </Button>
            <div className="text-sm" aria-live="polite">
              Selecionados · {escolhidas.length}
            </div>
            <div className="max-h-[45dvh] overflow-auto rounded-lg border text-sm">
              <label className="sticky top-0 flex items-center gap-3 bg-muted p-3 font-medium">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  aria-label="Selecionar todos os horários disponíveis"
                  disabled={ocupado || !aptas.length}
                  checked={todas}
                  ref={(el) => {
                    if (el) el.indeterminate = !todas && escolhidas.length > 0;
                  }}
                  onChange={() =>
                    exibir(linhas.map((l) => ({ ...l, marcada: !!l.slot && !todas })))
                  }
                />
                Intervalo de tempo
              </label>
              {linhas.map((l) => (
                <div
                  key={l.dia}
                  className="grid grid-cols-[auto_1fr] gap-2 border-t p-3 sm:grid-cols-[auto_8rem_1fr] items-center"
                >
                  <input
                    className="size-4 accent-primary"
                    type="checkbox"
                    aria-label={dataBR(l.dia)}
                    disabled={ocupado || !l.slot}
                    checked={l.marcada}
                    onChange={() =>
                      exibir(linhas.map((a) => (a === l ? { ...l, marcada: !l.marcada } : a)))
                    }
                  />
                  <span>{dataBR(l.dia)}</span>
                  {l.previa ? (
                    <select
                      className="col-start-2 rounded border bg-background p-2 sm:col-start-3"
                      aria-label={"Horário " + dataBR(l.dia)}
                      disabled={ocupado}
                      value={l.slot}
                      onChange={(e) => {
                        const slot = Number(e.target.value);
                        exibir(linhas.map((a) => (a === l ? { ...l, slot, marcada: !!slot } : a)));
                      }}
                    >
                      <option value={0}>Escolha um horário</option>
                      {l.previa.faixas.map((f) => (
                        <option key={f.timeslot_id} value={f.timeslot_id}>
                          {horario(f)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="col-start-2 text-muted-foreground sm:col-start-3">
                      {l.aviso}
                    </span>
                  )}
                </div>
              ))}
            </div>
            {conflito && <p role="alert">Os horários se sobrepõem. Escolha outros intervalos.</p>}
            <p className="text-xs text-muted-foreground">
              Apenas datas com horário definido entram em Selecionar todos. Você ainda vai revisar
              antes de publicar.
            </p>
          </>
        )}
        {(fase === "revisao" || fase === "fim") && (
          <div className="max-h-[35dvh] overflow-auto divide-y text-sm">
            {escolhidas.map((l) => (
              <div className="py-2" key={l.dia}>
                <strong>{dataBR(l.dia)}</strong> · {horario(faixa(l))}
                {fase === "fim" && <p>{retornos[l.dia] ?? "Aguardando…"}</p>}
              </div>
            ))}
          </div>
        )}
        {fase === "revisao" && (
          <>
            <p className="text-sm">
              Produtos e quantidades em cada uma das {escolhidas.length} ofertas
            </p>
            {escolhidas[0]?.previa?.lista.map((i) => (
              <div className="rounded-lg border p-3 text-sm space-y-2" key={i.item_id}>
                <strong>{i.nome}</strong>
                {i.modelos.map((m) => (
                  <p key={m.model_id}>
                    {m.nome} · {reais.format(m.input_promo_price)} · Qtd. {m.stock}
                  </p>
                ))}
                <p>Limite por comprador · {i.purchase_limit || "Sem limite"}</p>
              </div>
            ))}
          </>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {ocupado ? (
            <>
              <p role="status" className="mr-auto text-sm">
                {progresso}
              </p>
              <Button
                variant="outline"
                disabled={parando}
                onClick={() => {
                  cancelar.current = true;
                  parar(true);
                }}
              >
                {parando ? "Parando…" : "Parar após este dia"}
              </Button>
            </>
          ) : (
            <>
              {fase !== "fim" && (
                <Button
                  variant="outline"
                  onClick={() => (fase === "revisao" ? ir("horarios") : abrirModal(false))}
                >
                  {fase === "revisao" ? "Voltar" : "Cancelar"}
                </Button>
              )}
              {fase === "datas" && (
                <Button disabled={!dias.length} onClick={() => void consultar()}>
                  Ver horários
                </Button>
              )}
              {fase === "horarios" && (
                <Button disabled={!escolhidas.length || conflito} onClick={() => ir("revisao")}>
                  Criar
                </Button>
              )}
              {fase === "revisao" && (
                <Button onClick={() => void publicar()}>Confirmar e publicar na Shopee</Button>
              )}
              {fase === "fim" && (
                <Button onClick={() => abrirModal(false)}>Fechar e atualizar</Button>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
