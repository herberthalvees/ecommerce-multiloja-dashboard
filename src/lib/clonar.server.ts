import { z } from "zod";
import type { EntradaClone } from "./clonar.functions";
import { AvisoClone, livres, preparar, montarItens } from "./clonar";
const id = z.coerce.number().int().positive().safe();
const envelope = z.object({ error: z.string().nullish(), response: z.unknown() });
function resposta(valor: unknown) {
  const x = envelope.parse(valor);
  if (x.error) throw new Error("Recusa da Shopee");
  return x.response;
}
export async function executarClone({
  data: { loja, origem, dia, confirmar },
  antesDeCriar,
}: {
  data: EntradaClone;
  antesDeCriar?: () => Promise<boolean>;
}) {
  const { listarLojasAtivas } = await import("./lojas.server");
  const { conexaoValida } = await import("./loja-conexao.server");
  const { chamadaClone, paginaItensOferta, paginaOfertasRelampago } =
    await import("./shopee.server");
  const { listarOfertas } = await import("./ofertas-relampago");
  const { lerItens } = await import("./itens-oferta");
  let aviso = "Não foi possível consultar a loja e os horários. Confira a conexão com a Shopee.";
  let envio = false;
  try {
    if (loja === 999 || !(await listarLojasAtivas()).some((l) => l.id === loja))
      throw new AvisoClone("Loja indisponível.");
    const acesso = await conexaoValida(loja);
    if (!acesso.ok) throw new AvisoClone("Reconecte a loja à Shopee.");
    const c = acesso.conn;
    const inicio = Date.parse(dia + "T00:00:00-03:00") / 1000;
    const agora = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(inicio) || inicio + 86400 <= agora)
      throw new AvisoClone("Escolha uma data válida.");
    const ofertas = await listarOfertas((tipo, offset, limit) =>
      paginaOfertasRelampago(c.access_token, c.shop_id, loja, tipo, offset, limit),
    );
    if (!ofertas.some((o) => o.id === origem))
      throw new AvisoClone("A oferta original não está mais disponível.");
    const bruto = resposta(
      await chamadaClone(c, loja, "get_time_slot_id", {
        start_time: Math.max(inicio, agora + 1),
        end_time: inicio + 86400,
      }),
    );
    const faixas = livres(
      z.array(z.object({ timeslot_id: id, start_time: id, end_time: id })).parse(bruto ?? []),
      ofertas,
      dia,
      agora,
    );
    if (!faixas.length) throw new AvisoClone("Nenhum horário livre nessa data. Escolha outro dia.");
    aviso = "Não foi possível ler os produtos da oferta original.";
    const lista = preparar(
      await lerItens((offset, limit) =>
        paginaItensOferta(c.access_token, c.shop_id, loja, origem, offset, limit),
      ),
    );
    if (!lista.length) throw new AvisoClone("Nenhum produto ativo para copiar.");
    const items = montarItens(lista);
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([loja, c.shop_id, origem, dia, lista, faixas])),
    );
    const assinatura = Array.from(new Uint8Array(hash), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
    if (!confirmar) return { tipo: "revisao" as const, lista, faixas, assinatura };
    const faixa = faixas.find((f) => f.timeslot_id === confirmar.slot);
    if (!faixa || faixa.start_time <= Date.now() / 1000 || assinatura !== confirmar.assinatura)
      throw new AvisoClone("Os dados mudaram. Reabra a revisão antes de confirmar.");
    if (antesDeCriar && !(await antesDeCriar()))
      throw new AvisoClone("Renovação interrompida ou já processada.");
    envio = true;
    aviso = "Criação sem confirmação. Verifique as ofertas na Shopee antes de tentar novamente.";
    const nova = z
      .object({ flash_sale_id: id, status: z.number().optional(), timeslot_id: id.optional() })
      .parse(
        resposta(
          await chamadaClone(c, loja, "create_shop_flash_sale", {
            timeslot_id: faixa.timeslot_id,
          }),
        ),
      );
    const flash_sale_id = nova.flash_sale_id;
    if (
      ofertas.some((o) => o.id === String(flash_sale_id)) ||
      (nova.timeslot_id != null && nova.timeslot_id !== faixa.timeslot_id) ||
      (nova.status != null && nova.status !== 1)
    )
      throw new Error();
    aviso =
      "Oferta #" +
      flash_sale_id +
      " criada. Inclusão de produtos incompleta ou sem confirmação. Confira na Shopee antes de repetir.";
    for (let i = 0; i < items.length; i += 10) {
      const retorno = resposta(
        await chamadaClone(c, loja, "add_shop_flash_sale_items", {
          flash_sale_id,
          items: items.slice(i, i + 10),
        }),
      );
      const r = z.object({ failed_items: z.array(z.unknown()).nullish() }).parse(retorno);
      if (r.failed_items?.length) throw new Error();
    }
    const copia = preparar(
      await lerItens((offset, limit) =>
        paginaItensOferta(c.access_token, c.shop_id, loja, String(flash_sale_id), offset, limit),
      ),
    );
    const normalizar = (it: typeof items) =>
      JSON.stringify(
        it
          .map((i) => ({
            ...i,
            models:
              "models" in i ? i.models?.slice().sort((a, b) => a.model_id - b.model_id) : undefined,
          }))
          .sort((a, b) => a.item_id - b.item_id),
      );
    if (normalizar(montarItens(copia)) !== normalizar(items)) throw new Error();
    return {
      tipo: "fim" as const,
      novaId: String(flash_sale_id),
      mensagem: "Oferta #" + flash_sale_id + " criada e produtos conferidos na Shopee.",
    };
  } catch (e) {
    return {
      tipo: envio ? ("fim" as const) : ("erro" as const),
      mensagem: !envio && e instanceof AvisoClone ? e.message : aviso,
    };
  }
}
