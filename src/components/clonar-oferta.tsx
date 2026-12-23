import { Copy, CalendarDays } from "lucide-react";
import { parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Calendar } from "./ui/calendar";
import { useIsMobile } from "@/hooks/use-mobile";
import { atalho, chaveDia, periodo, mesmoHorario } from "@/lib/agenda-clone";
const dataBR = (d: string) => d.split("-").reverse().join("/");
import { useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { clonarOferta } from "@/lib/clonar.functions";
import { diaBrasilia } from "@/lib/clonar";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "./ui/dialog";
const horarioFixo = "00:00 – 00:00 (+1)";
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
  const [fase, ir] = useState<"datas" | "horarios" | "fim">("datas");
  const [dias, definir] = useState([inicial]);
  const [mes, mudarMes] = useState(parseISO(inicial));
  const [intervalo, modo] = useState(true);
  const [inicio, marcarInicio] = useState("");
  const [progresso, informar] = useState("");
  const trava = useRef(false);
  const cancelar = useRef(false);
  const chamar = useServerFn(clonarOferta);
  const cache = useQueryClient();
  type Linha = { dia: string; marcada: boolean };
  const [linhas, exibir] = useState<Linha[]>([]);
  const [retornos, relatar] = useState<Record<string, string>>({});
  const [parando, parar] = useState(false);
  const ocupado = !!progresso;
  const escolhidas = linhas.filter((l) => l.marcada);
  const todas = linhas.length > 0 && linhas.length === escolhidas.length;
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
  function listarDatas() {
    exibir(dias.map((dia) => ({ dia, marcada: false })));
    ir("horarios");
  }
  async function publicar() {
    if (trava.current || fase !== "horarios" || !escolhidas.length) return;
    let produtos = "";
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
          const base = { loja: loja.id, origem: oferta.id, dia: l.dia };
          const previa = await chamar({ data: base });
          if (previa.tipo !== "revisao") {
            mensagem = previa.mensagem;
          } else {
            const inicio = Date.parse(l.dia + "T00:00:00-03:00") / 1000;
            const faixa = previa.faixas.find((f) =>
              f.start_time === inicio && f.end_time <= inicio + 86400 &&
              mesmoHorario(f, { inicio, fim: inicio + 86400 }),
            );
            const lista = JSON.stringify(previa.lista);
            if (!faixa) {
              mensagem = "Dia inteiro indisponível na Shopee. Oferta não criada.";
            } else if (produtos && produtos !== lista) {
              mensagem = "Os produtos mudaram durante o lote. Oferta não criada.";
            } else {
              produtos = lista;
              const r = await chamar({
                data: {
                  ...base,
                  confirmar: { slot: faixa.timeslot_id, assinatura: previa.assinatura },
                },
              });
              mensagem = r.tipo === "revisao" ? "Sem confirmação. Confira a Shopee." : r.mensagem;
            }
          }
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
    horarios: "Selecione as datas para publicar",
    fim: "Resultado por dia",
  };
  return (
    <Dialog open={aberto} onOpenChange={abrirModal}>
      <DialogTrigger asChild>
        <Button size="icon" variant="outline" className="size-10 rounded-lg bg-muted/40" title="Clonar oferta" aria-label={"Clonar oferta " + oferta.id}>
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
                  aria-label="Selecionar todas as datas"
                  disabled={ocupado || !linhas.length}
                  checked={todas}
                  ref={(el) => {
                    if (el) el.indeterminate = !todas && escolhidas.length > 0;
                  }}
                  onChange={() =>
                    exibir(linhas.map((l) => ({ ...l, marcada: !todas })))
                  }
                />
                Data e horário fixo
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
                    disabled={ocupado}
                    checked={l.marcada}
                    onChange={() =>
                      exibir(linhas.map((a) => (a === l ? { ...l, marcada: !l.marcada } : a)))
                    }
                  />
                  <span>{dataBR(l.dia)}</span>
                  <span className="col-start-2 tabular-nums sm:col-start-3">{horarioFixo}</span>
                </div>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              Ao clicar em Criar, você publica a oferta nos dias marcados, da meia-noite até a
              meia-noite seguinte. Dias sem esse horário serão ignorados.
            </p>
          </>
        )}
        {fase === "fim" && (
          <div className="max-h-[35dvh] overflow-auto divide-y text-sm">
            {escolhidas.map((l) => (
              <div className="py-2" key={l.dia}>
                <strong>{dataBR(l.dia)}</strong> · {horarioFixo}
                <p>{retornos[l.dia] ?? "Aguardando…"}</p>
              </div>
            ))}
          </div>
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
                <Button variant="outline" onClick={() => abrirModal(false)}>Cancelar</Button>
              )}
              {fase === "datas" && (
                <Button disabled={!dias.length} onClick={listarDatas}>Avançar</Button>
              )}
              {fase === "horarios" && (
                <Button disabled={!escolhidas.length} onClick={() => void publicar()}>Criar</Button>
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
