import { describe, expect, it } from "vitest";
import { ASSUNTO_COMPAT, dataEnvio, decidir, envioRelativo, lerClassificacao, saudacaoCard, soCards, soTexto } from "./chat-auto";

const assuntos = [{ id: "a1", titulo: "Saudação", quando_usar: "oi", resposta: "Olá! Como podemos ajudar?" }];

describe("atendimento automático", () => {
  it("responde quando o assunto existe e a certeza é alta", () => {
    expect(decidir({ assunto_id: "a1", certeza: 0.95 }, assuntos)).toEqual({ tipo: "responder", assunto: assuntos[0] });
  });
  it("vai para humano quando não há resposta cadastrada", () => {
    expect(decidir({ assunto_id: null, certeza: 0.99 }, assuntos).tipo).toBe("humano");
  });
  it("vai para humano com pouca certeza", () => {
    expect(decidir({ assunto_id: "a1", certeza: 0.5 }, assuntos).tipo).toBe("humano");
  });
  it("vai para humano com assunto inexistente ou resposta inválida da IA", () => {
    expect(decidir({ assunto_id: "x", certeza: 1 }, assuntos).tipo).toBe("humano");
    expect(decidir(lerClassificacao("lixo"), assuntos).tipo).toBe("humano");
  });
  it("anexos sempre vão para humano", () => {
    expect(soTexto([{ tipo: "image", texto: "[image]" }])).toBe(false);
  });
  it("card do anúncio não manda para humano", () => {
    expect(soTexto([{ tipo: "text", texto: "serve na biz?" }, { tipo: "item", texto: "[item]" }])).toBe(true);
    expect(soTexto([{ tipo: "item", texto: "[item]" }])).toBe(false);
  });
  it("só o card abre a conversa com saudação", () => {
    expect(soCards([{ tipo: "product", texto: "[product]" }])).toBe(true);
    expect(soCards([{ tipo: "variation_card", texto: "[variation_card]" }])).toBe(true);
    expect(soCards([{ tipo: "order", texto: "[order]" }, { tipo: "text", texto: "oi" }])).toBe(false);
    expect(soCards([])).toBe(false);
    expect(saudacaoCard([{ tipo: "product", texto: "[product]" }])).toBe("Olá! Como podemos ajudar?");
    expect(saudacaoCard([{ tipo: "variation_card", texto: "[variation_card]" }])).toBe("Olá! Como podemos ajudar?");
    expect(saudacaoCard([{ tipo: "order", texto: "[order]", order_sn: "P1" }])).toBe("Olá! Como podemos ajudar com o seu pedido?");
  });
  const compat = [
    { id: "c1", moto: "Honda Biz 125 2010", serve: true, observacao: null },
    { id: "c2", moto: "Yamaha XRE 300", serve: false, observacao: "Precisa de adaptação." },
  ];
  it("responde compatibilidade só com moto cadastrada", () => {
    const r = decidir({ assunto_id: ASSUNTO_COMPAT, compat_id: "c1", certeza: 0.95 }, assuntos, compat);
    expect(r).toEqual({ tipo: "compat", fato: compat[0], texto: "Olá, tudo bem? Serve sim na Honda Biz 125 2010!" });
    const n = decidir({ assunto_id: ASSUNTO_COMPAT, compat_id: "c2", certeza: 0.95 }, assuntos, compat);
    expect(n.tipo === "compat" && n.texto).toBe("Olá, tudo bem? Infelizmente não serve na Yamaha XRE 300.\nPrecisa de adaptação.");
  });
  it("moto não cadastrada vai para humano", () => {
    expect(decidir({ assunto_id: ASSUNTO_COMPAT, compat_id: null, certeza: 0.99 }, assuntos, compat).tipo).toBe("humano");
    expect(decidir({ assunto_id: ASSUNTO_COMPAT, compat_id: "zz", certeza: 0.99 }, assuntos, compat).tipo).toBe("humano");
  });
  it("pergunta a moto ausente antes de encaminhar ao humano", () => {
    expect(decidir({ assunto_id: ASSUNTO_COMPAT, certeza: 0.99, acao: "perguntar", informacao_faltante: "modelo da moto", resposta: "Qual o modelo da sua moto?" }, assuntos).tipo).toBe("conversar");
  });
  it("compatibilidade desativada bloqueia inclusive perguntas", () => {
    expect(decidir({ assunto_id: ASSUNTO_COMPAT, certeza: 0.99, acao: "perguntar", informacao_faltante: "moto", resposta: "Qual sua moto?" }, assuntos, [], false).tipo).toBe("humano");
  });
  it("não permite pedir anúncio ou link ao comprador", () => {
    expect(decidir({ assunto_id: ASSUNTO_COMPAT, certeza: 0.99, acao: "perguntar", informacao_faltante: "anúncio", resposta: "Pode enviar o link?" }, assuntos).tipo).toBe("humano");
  });
  it("sem produto só recomenda compatibilidade positiva com referência do catálogo", () => {
    const c = { assunto_id: ASSUNTO_COMPAT, certeza: 0.99, acao: "responder" as const, compat_id: "c1" };
    expect(decidir(c, assuntos, [{ id: "c1", moto: "Honda Biz", serve: true, observacao: null, item_id: 321, produto: "Seta LED" }], true, true).tipo).toBe("recomendar");
    expect(decidir(c, assuntos, [{ id: "c1", moto: "Honda Biz", serve: false, observacao: null, item_id: 321, produto: "Seta LED" }], true, true).tipo).toBe("humano");
  });
  it("pergunta dados faltantes em outros assuntos também", () => {
    expect(decidir({ assunto_id: "a1", certeza: 0.99, acao: "perguntar", informacao_faltante: "detalhes", resposta: "Como podemos ajudar com esse produto?" }, assuntos).tipo).toBe("conversar");
  });
  it("assunto desativado não pode gerar resposta nem pergunta", () => {
    expect(decidir({ assunto_id: "a1", certeza: 0.99, acao: "responder", resposta: "Olá" }, []).tipo).toBe("humano");
    expect(decidir({ assunto_id: "a1", certeza: 0.99, acao: "perguntar", informacao_faltante: "detalhes", resposta: "Pode explicar?" }, []).tipo).toBe("humano");
  });
  it("segunda a sexta até 13h inclusive envia no mesmo dia", () => {
    for (const dia of [7, 8, 9, 10, 11]) {
      expect(dataEnvio(`2026-12-${String(dia).padStart(2, "0")}T13:00:00-03:00`)).toBe(`2026-12-${String(dia).padStart(2, "0")}`);
    }
  });
  it("depois das 13h envia no próximo dia útil", () => {
    expect(dataEnvio("2026-12-08T13:00:01-03:00")).toBe("2026-12-09");
  });
  it("sexta depois das 13h pula o final de semana", () => {
    expect(dataEnvio("2026-12-11T13:01:00-03:00")).toBe("2026-12-14");
  });
  it("sábado e domingo não contam", () => {
    expect(dataEnvio("2026-12-12T10:00:00-03:00")).toBe("2026-12-14");
    expect(dataEnvio("2026-12-13T10:00:00-03:00")).toBe("2026-12-14");
  });
  it("interpreta a data no horário de Brasília, não no fuso do dispositivo", () => {
    expect(dataEnvio("2026-12-08T16:00:00Z")).toBe("2026-12-08");
    expect(dataEnvio("2026-12-08T16:01:00Z")).toBe("2026-12-09");
    expect(dataEnvio("2026-12-08T13:00:00")).toBeNull();
  });
});

describe("card de pedido", () => {
  it("não é tratado como anexo", () => {
    expect(soTexto([{ tipo: "order", texto: "[order]" }, { tipo: "text", texto: "quando chega?" }])).toBe(true);
    expect(soTexto([{ tipo: "order", texto: "[order]" }])).toBe(false);
  });
});

describe("envio sem repetir perguntas", () => {
  const agora = "2026-12-08T13:59:00Z";
  const envio = [{ id: "envio", titulo: "Prazo de envio", quando_usar: "envio", resposta: "regra" }];
  const pergunta = { assunto_id: "envio", certeza: 0.99, acao: "perguntar" as const, informacao_faltante: "data e horário", resposta: "Quando comprou?" };
  it("ontem à tarde em terça prevê terça, sem horário inventado", () => {
    expect(envioRelativo([{ de_loja: false, texto: "Eu comprei ontem à tarde mas outro produto já despacharam" }], agora)).toBe("2026-12-08");
    expect(decidir(pergunta, envio, [], true, false, { agora, dia_previsto: "2026-12-08" }).tipo).toBe("conversar");
  });
  it("ontem à tarde em sábado prevê segunda", () => {
    expect(envioRelativo([{ de_loja: false, texto: "Comprei ontem à tarde" }], "2026-12-12T13:00:00Z")).toBe("2026-12-14");
  });
  it("ontem usa a data da mensagem mesmo se processada no dia seguinte", () => {
    expect(envioRelativo([{ de_loja: false, texto: "Comprei ontem à tarde", em: "2026-12-08T23:00:00-03:00" }], "2026-12-09T14:00:00Z")).toBe("2026-12-08");
  });
  it("ontem de manhã prevê o mesmo dia útil da compra", () => {
    expect(envioRelativo([{ de_loja: false, texto: "Comprei ontem de manhã" }], agora)).toBe("2026-12-07");
  });
  it("ontem sem período não inventa hora", () => {
    expect(envioRelativo([{ de_loja: false, texto: "Comprei ontem" }], agora)).toBeNull();
  });
  it("data real do pedido tem prioridade sobre o relato", () => {
    const r = decidir(pergunta, envio, [], true, false, { agora, dia_previsto: "2026-12-08", pedido: { order_sn: "teste", status: "PROCESSED", data_criacao_pedido: "2026-12-08T14:00:00-03:00" } });
    expect(r.tipo === "conversar" && r.texto.includes("amanhã")).toBe(true);
  });
  it.each(["UNPAID", "CANCELLED", "TO_RETURN"])("não prevê envio para %s", (status) => {
    expect(decidir(pergunta, envio, [], true, false, { agora, dia_previsto: "2026-12-08", pedido: { order_sn: "teste", status, data_criacao_pedido: "2026-12-07T14:00:00-03:00" } }).tipo).toBe("humano");
  });
  it("mantém o assunto desativado bloqueado", () => {
    expect(decidir(pergunta, [], [], true, false, { agora, dia_previsto: "2026-12-08" }).tipo).toBe("humano");
  });
  it("preserva encaminhamento humano explícito", () => {
    expect(decidir({ ...pergunta, acao: "humano" }, envio, [], true, false, { agora, dia_previsto: "2026-12-08" }).tipo).toBe("humano");
  });
});

import { semCancelar } from "./chat-auto";
describe("nunca usa cancelar", () => {
  it("troca por desistir", () => {
    expect(semCancelar("Você pode cancelar pela Shopee.")).toBe("Você pode desistir pela Shopee.");
    expect(semCancelar("Cancelamento em análise")).toBe("Desistência em análise");
    expect(semCancelar("pedido cancelado")).toBe("pedido desistido");
    expect(semCancelar("x")).toBe("x");
  });
});

import { abriuSoPeloAnuncio } from "./chat-auto";
describe("abriuSoPeloAnuncio", () => {
  it("reconhece product, variation_card e item como a mesma abertura pelo anúncio", () => {
    expect(abriuSoPeloAnuncio("product", false, [])).toBe(true);
    expect(abriuSoPeloAnuncio("variation_card", false, [])).toBe(true);
    expect(abriuSoPeloAnuncio("item", false, [])).toBe(true);
  });
  it("não conta se já tem pergunta real na conversa", () => {
    const mensagens = [{ de_loja: false, texto: "Serve na minha moto?" }];
    expect(abriuSoPeloAnuncio("item", false, mensagens)).toBe(false);
  });
  it("não conta se a última mensagem já é texto", () => {
    expect(abriuSoPeloAnuncio("item", true, [])).toBe(false);
  });
  it("não conta pra cartão de pedido (tratado à parte)", () => {
    expect(abriuSoPeloAnuncio("order", false, [])).toBe(false);
  });
});
