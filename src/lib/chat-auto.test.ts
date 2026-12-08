import { describe, expect, it } from "vitest";
import { ASSUNTO_COMPAT, decidir, lerClassificacao, soTexto } from "./chat-auto";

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
});
