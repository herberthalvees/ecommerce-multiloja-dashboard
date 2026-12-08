import { describe, expect, it } from "vitest";
import { ASSUNTO_COMPAT, dataEnvio, decidir, lerClassificacao, soTexto } from "./chat-auto";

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
