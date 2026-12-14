// Regras puras do atendimento automático do chat Shopee (sem acesso a banco).

export type AssuntoAuto = { id: string; titulo: string; quando_usar: string; resposta: string };

export type Classificacao = {
  assunto_id: string | null; certeza: number; compat_id?: string | null;
  acao?: "responder" | "perguntar" | "humano";
  resposta?: string | null;
  informacao_faltante?: string | null;
  pedido_em?: string | null;
};

export const ASSUNTO_ESCLARECER = "esclarecer";
export const REGRA_ENVIO = "Pedidos realizados até as 13h (inclusive), de segunda a sexta, são enviados no mesmo dia. Depois das 13h ou no sábado/domingo, o envio é no próximo dia útil. Horário de Brasília. Essa regra é de envio, não de entrega.";

/** Data prevista pela política; não comprova postagem nem rastreamento. */
export function dataEnvio(pedidoEm: string): string | null {
  if (!/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(pedidoEm)) return null;
  const instante = new Date(pedidoEm);
  if (!Number.isFinite(instante.getTime())) return null;
  const brasilia = new Date(instante.getTime() - 3 * 60 * 60_000);
  const dia = brasilia.getUTCDay();
  const ate13 = brasilia.getUTCHours() * 3600 + brasilia.getUTCMinutes() * 60 + brasilia.getUTCSeconds() <= 13 * 3600;
  if (dia === 0 || dia === 6 || !ate13) {
    do { brasilia.setUTCDate(brasilia.getUTCDate() + 1); } while ([0, 6].includes(brasilia.getUTCDay()));
  }
  return brasilia.toISOString().slice(0, 10);
}

export type ContextoEnvio = {
  agora: string;
  pedido?: { order_sn: string; status: string | null; data_criacao_pedido: string | null; situacao?: string; nf_emitida?: boolean } | null;
  dia_previsto?: string | null;
};

/** Resolve períodos sem inventar hora; tarde/noite seguem o próximo dia útil. */
export function envioRelativo(historico: { de_loja: boolean; texto: string; em?: string | null }[], agora: string): string | null {
  for (const m of [...historico].reverse()) {
    if (m.de_loja) continue;
    const texto = m.texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const periodo = texto.match(/\b(anteontem|ontem|hoje)\s+(?:(?:a|na|pela|de)\s+)?(tarde|noite|manha)\b/);
    if (!periodo) continue;
    const referencia = new Date(m.em ?? agora);
    if (!Number.isFinite(referencia.getTime())) continue;
    const dia = new Date(referencia.getTime() - 3 * 60 * 60_000);
    dia.setUTCDate(dia.getUTCDate() - (periodo[1] === "anteontem" ? 2 : periodo[1] === "ontem" ? 1 : 0));
    if (periodo[2] !== "manha" || [0, 6].includes(dia.getUTCDay())) {
      do { dia.setUTCDate(dia.getUTCDate() + 1); } while ([0, 6].includes(dia.getUTCDay()));
    }
    return dia.toISOString().slice(0, 10);
  }
  return null;
}

/** Resposta determinística (sem depender do "humor" do modelo) pra pergunta
 * de prazo/status de envio quando já se sabe o status real do pedido —
 * respondida na hora, sem precisar de confiança da IA pra isso. */
export function respostaEnvio(contexto: ContextoEnvio, pedidoEm?: string | null): string | null {
  const status = contexto.pedido?.status;
  if (["UNPAID", "CANCELLED", "TO_RETURN"].includes(status ?? "")) return null;
  if (["SHIPPED", "TO_CONFIRM_RECEIVE", "COMPLETED"].includes(status ?? "")) {
    return "Seu pedido já consta como enviado. Você pode acompanhar o andamento pelo rastreamento na Shopee.";
  }
  const dia = (contexto.pedido?.data_criacao_pedido ? dataEnvio(contexto.pedido.data_criacao_pedido) : null)
    ?? contexto.dia_previsto ?? (pedidoEm ? dataEnvio(pedidoEm) : null);
  if (!dia) return null;
  const base = new Date(new Date(contexto.agora).getTime() - 3 * 60 * 60_000);
  const hoje = base.toISOString().slice(0, 10);
  base.setUTCDate(base.getUTCDate() + 1);
  const amanha = base.toISOString().slice(0, 10);
  const data = dia.split("-").reverse().join("/");
  if (dia < hoje) return `Pela nossa regra, o envio estava previsto para ${data}. Ainda não tenho confirmação de postagem.`;
  const quando = dia === hoje ? "hoje" : dia === amanha ? "amanhã" : `dia ${data}`;
  return `A previsão de envio do seu pedido é ${quando}, conforme nossa regra de envio.`;
}

/** Fato de compatibilidade cadastrado: o anúncio serve (ou não) numa moto. */
export type CompatAuto = { id: string; moto: string; serve: boolean; observacao: string | null; item_id?: number; produto?: string };

/** Id reservado que a IA usa para "pergunta se serve numa moto". */
export const ASSUNTO_COMPAT = "compatibilidade";

/** Abaixo desta certeza a conversa vai para atendimento humano. */
export const CERTEZA_MINIMA = 0.85;

/** Depois de encaminhar para humano, o robô fica quieto nesta conversa por este tempo. */
export const SILENCIO_APOS_HUMANO_MS = 24 * 60 * 60_000;

export type Decisao =
  | { tipo: "responder"; assunto: AssuntoAuto }
  | { tipo: "compat"; fato: CompatAuto; texto: string }
  | { tipo: "recomendar"; fato: CompatAuto; texto: string; itemId: number }
  | { tipo: "conversar"; texto: string; titulo: string; assuntoId: string | null }
  | { tipo: "humano"; motivo: string };

/** Decide o que fazer: só responde quando o assunto existe, está ativo e a certeza é alta. */
export function decidir(c: Classificacao | null, assuntos: AssuntoAuto[], compat: CompatAuto[] = [], permitirCompat = true, buscarProduto = false, contextoEnvio?: ContextoEnvio): Decisao {
  if (!c) return { tipo: "humano", motivo: "não foi possível classificar" };
  const envio = assuntos.find((a) => a.id === c.assunto_id && a.titulo === "Prazo de envio");
  if (envio && c.acao !== "humano" && c.certeza >= CERTEZA_MINIMA && contextoEnvio) {
    const texto = respostaEnvio(contextoEnvio, c.pedido_em);
    if (texto) return { tipo: "conversar", texto, titulo: envio.titulo, assuntoId: envio.id };
    if (["UNPAID", "CANCELLED", "TO_RETURN"].includes(contextoEnvio.pedido?.status ?? "")) {
      return { tipo: "humano", motivo: "pedido sem previsão de envio aplicável ao status atual" };
    }
  }
  if (c.assunto_id === ASSUNTO_COMPAT && !permitirCompat) return { tipo: "humano", motivo: "compatibilidade desativada" };
  if (c.acao === "humano") return { tipo: "humano", motivo: "informação não disponível nas fontes cadastradas" };
  if (c.acao === "perguntar") {
    if (/\ban[uú]ncio\b|\blink\b/i.test(`${c.informacao_faltante ?? ""} ${c.resposta ?? ""}`)) {
      return { tipo: "humano", motivo: "pergunta de anúncio bloqueada; avaliação interna necessária" };
    }
    const conhecido = c.assunto_id === ASSUNTO_ESCLARECER || c.assunto_id === ASSUNTO_COMPAT || assuntos.some((a) => a.id === c.assunto_id);
    if (!conhecido || c.certeza < CERTEZA_MINIMA || !c.informacao_faltante?.trim() || !c.resposta?.trim() || c.resposta.length > 1200) {
      return { tipo: "humano", motivo: "pergunta sem contexto confiável" };
    }
    return { tipo: "conversar", texto: c.resposta.trim(), titulo: `Aguardando: ${c.informacao_faltante}`, assuntoId: assuntos.find((a) => a.id === c.assunto_id)?.id ?? null };
  }
  if (c.assunto_id === ASSUNTO_COMPAT) {
    const fato = compat.find((f) => f.id === c.compat_id);
    if (!fato) return { tipo: "humano", motivo: "compatibilidade com moto sem resposta cadastrada" };
    if (!(c.certeza >= CERTEZA_MINIMA)) return { tipo: "humano", motivo: "pouca certeza na moto" };
    if (buscarProduto) {
      if (!fato.serve || !fato.item_id || !fato.produto) return { tipo: "humano", motivo: "sem produto compatível confirmado para recomendar" };
      return { tipo: "recomendar", fato, itemId: fato.item_id, texto: `Para sua ${fato.moto}, temos este produto compatível: ${fato.produto}.${fato.observacao?.trim() ? `\n${fato.observacao.trim()}` : ""}` };
    }
    return { tipo: "compat", fato, texto: textoCompat(fato) };
  }
  if (!c.assunto_id) return { tipo: "humano", motivo: "assunto sem resposta cadastrada" };
  const assunto = assuntos.find((a) => a.id === c.assunto_id);
  if (!assunto) return { tipo: "humano", motivo: "assunto desconhecido" };
  if (!(c.certeza >= CERTEZA_MINIMA)) return { tipo: "humano", motivo: "pouca certeza" };
  if (assunto.titulo === "Prazo de envio") {
    const dia = c.pedido_em ? dataEnvio(c.pedido_em) : null;
    const data = dia?.split("-").reverse().join("/");
    return { tipo: "conversar", texto: data ? `Pela data e horário informados, a previsão de envio é ${data}. Essa previsão segue nossa regra de envio e não confirma que o pedido já foi postado.` : REGRA_ENVIO, titulo: assunto.titulo, assuntoId: assunto.id };
  }
  if (c.resposta?.trim() && c.resposta.length <= 2000) {
    return { tipo: "conversar", texto: c.resposta.trim(), titulo: assunto.titulo, assuntoId: assunto.id };
  }
  return { tipo: "responder", assunto };
}

/** Lê a resposta JSON do modelo; qualquer formato inválido vira null (vai para humano). */
export function lerClassificacao(texto: string): Classificacao | null {
  try {
    const j = JSON.parse(texto.trim());
    const id = j?.assunto_id;
    const certeza = Number(j?.certeza);
    if (id !== null && typeof id !== "string") return null;
    if (!Number.isFinite(certeza)) return null;
    const compat = typeof j?.compat_id === "string" && j.compat_id ? j.compat_id : null;
    if (j.acao !== undefined && !["responder", "perguntar", "humano"].includes(j.acao)) return null;
    return {
      assunto_id: id || null, certeza, compat_id: compat,
      ...(j.acao ? { acao: j.acao } : {}),
      resposta: typeof j.resposta === "string" ? j.resposta : null,
      informacao_faltante: typeof j.informacao_faltante === "string" ? j.informacao_faltante : null,
      pedido_em: typeof j.pedido_em === "string" ? j.pedido_em : null,
    };
  } catch {
    return null;
  }
}

/** Mensagens que não são texto (foto, vídeo, pedido, figurinha) sempre vão para humano. */
/** Cards de anúncio (comprador abriu o chat pelo produto) são contexto, não anexo. */
/** Cards de contexto (anúncio ou pedido) não são anexos do comprador. */
export const CARDS = ["item", "product", "order", "variation_card"];

export function soTexto(mensagens: { tipo: string; texto: string }[]) {
  const textos = mensagens.filter((m) => !CARDS.includes(m.tipo));
  return textos.length > 0 && textos.every((m) => m.tipo === "text" && m.texto.trim().length > 0);
}

/** Só o card chegou: o comprador abriu o chat pelo anúncio ou pelo pedido, sem escrever. */
export function soCards(mensagens: { tipo: string; texto: string }[]) {
  return mensagens.length > 0 && mensagens.every((m) => CARDS.includes(m.tipo));
}

/** Abre a conversa quando chega só o card, sem esperar o comprador escrever. */
export const SAUDACAO_PRODUTO = "Olá! Como podemos ajudar?";
export const SAUDACAO_PEDIDO = "Olá! Como podemos ajudar com o seu pedido?";
/** Não repete a saudação na mesma conversa dentro deste tempo. */
export const SAUDACAO_REPETIR_MS = 24 * 60 * 60_000;

export function saudacaoCard(mensagens: { tipo: string; texto: string; order_sn?: string | null }[]): string {
  const ultimo = [...mensagens].reverse().find((m) => CARDS.includes(m.tipo));
  return ultimo?.tipo === "order" || ultimo?.order_sn ? SAUDACAO_PEDIDO : SAUDACAO_PRODUTO;
}

/** Texto enviado ao comprador, montado só com o que está cadastrado. */
export function textoCompat(f: CompatAuto) {
  const base = f.serve ? `Olá, tudo bem? Serve sim na ${f.moto}!` : `Olá, tudo bem? Infelizmente não serve na ${f.moto}.`;
  return f.observacao?.trim() ? `${base}\n${f.observacao.trim()}` : base;
}

const SITUACOES: Record<string, string> = {
  UNPAID: "aguardando pagamento", READY_TO_SHIP: "pago, em preparação para envio",
  PROCESSED: "em preparação, aguardando coleta", RETRY_SHIP: "reenvio em andamento", SHIPPED: "enviado, em transporte",
  TO_CONFIRM_RECEIVE: "entregue, aguardando confirmação", COMPLETED: "concluído", IN_CANCEL: "cancelamento em análise",
  CANCELLED: "cancelado", TO_RETURN: "em devolução",
};
/** Situação do pedido em português para o atendimento, sem perguntar ao comprador. */
export function situacaoPedido(status: string | null | undefined): string | undefined {
  return status ? (SITUACOES[status] ?? status) : undefined;
}

/** Lê o motivo de cancelamento direto do payload bruto do pedido (a Shopee já
 * manda isso no get_order_detail, sem precisar de busca nova) — só usa texto
 * real vindo da API, nunca inventa um motivo que não está lá. */
export function motivoCancelamento(payload: unknown): { motivo: string; por: string | null } | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const motivo = [p.cancel_reason, p.buyer_cancel_reason].find(
    (v) => typeof v === "string" && v.trim().length > 0,
  ) as string | undefined;
  if (!motivo) return null;
  const por = typeof p.cancel_by === "string" ? p.cancel_by.trim().toLowerCase() : null;
  return { motivo: motivo.trim(), por };
}

/** O comprador abriu o chat só pelo cartão do anúncio/variação (sem card de
 * pedido) e, em toda a conversa, nunca escreveu nada de verdade — é só uma
 * abertura, não uma pergunta. Nesse caso a saudação padrão resolve sozinha,
 * sem precisar da IA nem de escalar pra humano. */
export function abriuSoPeloAnuncio(
  tipoMsg: string,
  ehTexto: boolean,
  mensagens: { de_loja: boolean; texto: string }[],
): boolean {
  // "item" é o mesmo caso de "product"/"variation_card" (abriu pelo anúncio) —
  // a Shopee usa os três nomes pro mesmo tipo de abertura dependendo da tela.
  if (ehTexto || !["item", "product", "variation_card"].includes(tipoMsg)) return false;
  return !mensagens.some((m) => !m.de_loja && m.texto.trim().length > 0 && !/^\[.+\]$/.test(m.texto.trim()));
}

/** Troca "cancelar" e derivados por "desistir" nas mensagens ao comprador. */
export function semCancelar(texto: string): string {
  const mapa: [RegExp, string][] = [
    [/cancelamentos/gi, "desistências"], [/cancelamento/gi, "desistência"],
    [/cancelad([oa]s?)/gi, "desistid$1"], [/cancelar/gi, "desistir"],
    [/cancel(e|em|ou|a|am|ando)\b/gi, "desist$1"], [/cancel\w*/gi, "desistir"],
  ];
  let r = texto;
  for (const [re, novo] of mapa) r = r.replace(re, (m, ...g) => {
    const out = novo.replace("$1", typeof g[0] === "string" ? g[0] : "");
    return m[0] === m[0].toUpperCase() ? out[0].toUpperCase() + out.slice(1) : out;
  });
  return r;
}
