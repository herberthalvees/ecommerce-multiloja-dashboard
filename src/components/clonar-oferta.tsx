import { useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { clonarOferta } from "@/lib/clonar.functions";
import { diaBrasilia } from "@/lib/clonar";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "./ui/dialog";
const hora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function ClonarOferta({
  loja,
  oferta,
}: {
  loja: { id: number; nome: string };
  oferta: { id: string; inicio: number; fim: number };
}) {
  const sugerido = oferta.inicio + 86400;
  const [dia, data] = useState(diaBrasilia(sugerido));
  const [aberto, abrir] = useState(false);
  const [ocupado, aguardar] = useState(false);
  const trava = useRef(false);
  const [slot, escolher] = useState(0);
  const chamar = useServerFn(clonarOferta);
  const cache = useQueryClient();
  const [resultado, mostrar] = useState<Awaited<ReturnType<typeof chamar>>>();
  const previa = resultado?.tipo === "revisao" ? resultado : null;
  const fim = resultado?.tipo === "fim";
  async function executar(publicar: boolean) {
    if (trava.current || (publicar && (!previa || !slot))) return;
    trava.current = true;
    aguardar(true);
    try {
      const r = await chamar({
        data: {
          loja: loja.id,
          origem: oferta.id,
          dia,
          confirmar: publicar && previa ? { slot, assinatura: previa.assinatura } : undefined,
        },
      });
      mostrar(r);
      if (r.tipo === "revisao")
        escolher(
          r.faixas.find(
            (f) =>
              f.start_time % 86400 === sugerido % 86400 &&
              Math.abs(f.end_time - f.start_time - (oferta.fim - oferta.inicio)) <= 1,
          )?.timeslot_id ?? 0,
        );
    } catch {
      mostrar({
        tipo: publicar ? "fim" : "erro",
        mensagem: publicar
          ? "Sem confirmação. Confira a Shopee antes de repetir."
          : "Falha na consulta. Tente novamente.",
      });
    } finally {
      aguardar(false);
      trava.current = false;
    }
  }
  return (
    <Dialog
      open={aberto}
      onOpenChange={(v) => {
        if (trava.current) return;
        abrir(v);
        if (v) {
          data(diaBrasilia(sugerido));
          mostrar(undefined);
          escolher(0);
        } else if (fim) void cache.invalidateQueries({ queryKey: ["ofertas-relampago"] });
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Clonar oferta
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogTitle>Clonar oferta</DialogTitle>
        <DialogDescription>
          {loja.nome} · Origem #{oferta.id} · Horário de Brasília
        </DialogDescription>
        {!fim && (
          <label className="grid gap-2 text-sm">
            Data de início
            <input
              type="date"
              className="rounded-md border bg-background p-2"
              min={diaBrasilia(Date.now() / 1000)}
              value={dia}
              disabled={ocupado}
              onChange={(e) => {
                data(e.target.value);
                mostrar(undefined);
                escolher(0);
              }}
            />
          </label>
        )}
        {resultado && resultado.tipo !== "revisao" && <p role="status">{resultado.mensagem}</p>}
        {previa && (
          <>
            <label className="grid gap-2 text-sm">
              Horário disponível
              <select
                className="rounded-md border bg-background p-2"
                disabled={ocupado}
                value={slot}
                onChange={(e) => escolher(Number(e.target.value))}
              >
                <option value={0}>Escolha um horário</option>
                {previa.faixas.map((f) => (
                  <option key={f.timeslot_id} value={f.timeslot_id}>
                    {hora.format(f.start_time * 1000)} até {hora.format(f.end_time * 1000)}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm">Revise os produtos ativos. A oferta original será mantida.</p>
            {previa.lista.map((i) => (
              <div className="rounded-lg border p-3 text-sm space-y-2" key={i.item_id}>
                <strong>{i.nome}</strong>
                {i.modelos.map((m) => (
                  <div className="flex flex-wrap justify-between gap-2" key={m.model_id}>
                    <span>{m.nome}</span>
                    <span>
                      {reais.format(m.input_promo_price)} · Qtd. {m.stock}
                    </span>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">
                  Limite por comprador · {i.purchase_limit || "Sem limite"}
                </p>
              </div>
            ))}
          </>
        )}
        {fim ? (
          <Button
            onClick={() => {
              abrir(false);
              void cache.invalidateQueries({ queryKey: ["ofertas-relampago"] });
            }}
          >
            Fechar e atualizar
          </Button>
        ) : (
          <Button
            disabled={ocupado || !dia || Boolean(previa && !slot)}
            onClick={() => void executar(!!previa)}
          >
            {ocupado
              ? previa
                ? "Enviando…"
                : "Consultando…"
              : previa
                ? "Confirmar e publicar na Shopee"
                : "Consultar horários e revisar"}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
