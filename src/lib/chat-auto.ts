// Regras puras do atendimento automático do chat Shopee (sem acesso a banco).

export type AssuntoAuto = { id: string; titulo: string; quando_usar: string; resposta: string };

export type Classificacao = { assunto_id: string | null; certeza: number; compat_id?: string | null };

/** Fato de compatibilidade cadastrado: o anúncio serve (ou não) numa moto. */
export type CompatAuto = { id: string; moto: string; serve: boolean; observacao: string | null };

/** Id reservado que a IA usa para "pergunta se serve numa moto". */
export const ASSUNTO_COMPAT = "compatibilidade";

/** Abaixo desta certeza a conversa vai para atendimento humano. */
export const CERTEZA_MINIMA = 0.85;

/** Depois de encaminhar para humano, o robô fica quieto nesta conversa por este tempo. */
export const SILENCIO_APOS_HUMANO_MS = 24 * 60 * 60_000;

export const MENSAGEM_HUMANO =
  "Olá! Já encaminhei sua mensagem para nossa equipe. Em breve um atendente vai te responder por aqui.";

export type Decisao =
  | { tipo: "responder"; assunto: AssuntoAuto }
  | { tipo: "compat"; fato: CompatAuto; texto: string }
  | { tipo: "humano"; motivo: string };

/** Decide o que fazer: só responde quando o assunto existe, está ativo e a certeza é alta. */
export function decidir(c: Classificacao | null, assuntos: AssuntoAuto[], compat: CompatAuto[] = []): Decisao {
  if (!c) return { tipo: "humano", motivo: "não foi possível classificar" };
  if (c.assunto_id === ASSUNTO_COMPAT) {
    const fato = compat.find((f) => f.id === c.compat_id);
    if (!fato) return { tipo: "humano", motivo: "compatibilidade com moto sem resposta cadastrada" };
    if (!(c.certeza >= CERTEZA_MINIMA)) return { tipo: "humano", motivo: "pouca certeza na moto" };
    return { tipo: "compat", fato, texto: textoCompat(fato) };
  }
  if (!c.assunto_id) return { tipo: "humano", motivo: "assunto sem resposta cadastrada" };
  const assunto = assuntos.find((a) => a.id === c.assunto_id);
  if (!assunto) return { tipo: "humano", motivo: "assunto desconhecido" };
  if (!(c.certeza >= CERTEZA_MINIMA)) return { tipo: "humano", motivo: "pouca certeza" };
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
    return { assunto_id: id || null, certeza, compat_id: compat };
  } catch {
    return null;
  }
}

/** Mensagens que não são texto (foto, vídeo, pedido, figurinha) sempre vão para humano. */
/** Cards de anúncio (comprador abriu o chat pelo produto) são contexto, não anexo. */
export function soTexto(mensagens: { tipo: string; texto: string }[]) {
  const textos = mensagens.filter((m) => m.tipo !== "item" && m.tipo !== "product");
  return textos.length > 0 && textos.every((m) => m.tipo === "text" && m.texto.trim().length > 0);
}

/** Texto enviado ao comprador, montado só com o que está cadastrado. */
export function textoCompat(f: CompatAuto) {
  const base = f.serve ? `Olá, tudo bem? Serve sim na ${f.moto}!` : `Olá, tudo bem? Infelizmente não serve na ${f.moto}.`;
  return f.observacao?.trim() ? `${base}\n${f.observacao.trim()}` : base;
}
