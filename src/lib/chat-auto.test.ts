import { describe, expect, it } from "vitest";
import { decidir, lerClassificacao, soTexto } from "./chat-auto";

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
});
