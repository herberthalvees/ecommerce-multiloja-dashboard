import { describe, expect, it, vi } from "vitest";
import { ASSUNTO_COMPAT, decidir, REGRA_ENVIO, envioRelativo } from "./chat-auto";

const mocks = vi.hoisted(() => ({ stream: vi.fn(), send: vi.fn(), list: vi.fn(), update: vi.fn(), eq: vi.fn(), reservation: 0,
  fatos: [] as { id: string; item_id: number; produto: string; moto: string; serve: boolean; observacao: string | null }[],
  produtos: [] as { item_id: number; produto: string }[],
  pedido: null as { order_sn: string; status: string; data_criacao_pedido: string } | null,
  decisao: null as string | null, humanoRecente: false, saudacaoRecente: false,
}));
vi.mock("@lovable.dev/ai-gateway", async (original) => {
  const actual = await original<typeof import("@lovable.dev/ai-gateway")>();
  mocks.stream.mockImplementation(actual.streamResponse);
  return { ...actual, streamResponse: mocks.stream };
});
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => {
    const chain = {
      select: () => chain, eq: (column: string, value: unknown) => { if (column === "decisao") mocks.decisao = String(value); mocks.eq(table, column, value); return chain; }, gte: () => chain,
      order: () => chain, gt: () => chain, in: () => chain, not: () => chain,
      limit: async () => ({ data: table === "chat_auto_compat" ? mocks.fatos : table === "produtos" ? mocks.produtos
        : mocks.humanoRecente && mocks.decisao === "humano" ? [{ id: "h" }]
        : mocks.saudacaoRecente && mocks.decisao === "saudacao" ? [{ id: "s" }] : [] }),
      insert: () => { mocks.reservation++; return chain; },
      update: (value: unknown) => { mocks.update(value); return chain; },
      maybeSingle: async () => ({ data: table === "pedidos" ? mocks.pedido : table === "config" ? { chat_auto_regras: "Peça dados faltantes, sem inventar.", chat_auto_compat_ativo: true, webhook_whatsapp_url: "https://whatsapp-teste.invalid/aviso" } : { id: String(mocks.reservation) } }),
    };
    return chain;
  } },
}));
vi.mock("./chat.server", () => ({ enviarMensagem: mocks.send, listarMensagens: mocks.list }));

import { atenderConversa, carregarCatalogoCompat, classificar } from "./chat-auto.server";

function resposta(value: unknown) {
  mocks.stream.mockImplementation(async () => (async function* () {
    yield { type: "response.output_text.delta", delta: JSON.stringify(value) };
  })());
}

describe("continuidade do atendimento sem envio real", () => {
  it("consulta o pedido da mesma loja e responde sem repetir data/hora", async () => {
    mocks.pedido = { order_sn: "PEDIDO-TESTE", status: "PROCESSED", data_criacao_pedido: "2026-12-07T14:00:00-03:00" };
    mocks.send.mockClear(); mocks.eq.mockClear(); mocks.update.mockClear();
    mocks.send.mockResolvedValue({ ok: true });
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-08T13:59:00Z"));
    mocks.list.mockResolvedValue({ ok: true, mensagens: [
      { id: "card", tipo: "order", order_sn: "PEDIDO-TESTE", de_loja: false, texto: "[order]", em: "2026-12-08T12:00:00Z" },
      { id: "pergunta", tipo: "text", de_loja: false, texto: "Será despachado hoje?", em: "2026-12-08T12:01:00Z" },
    ] });
    resposta({ assunto_id: "envio", certeza: 0.99, acao: "perguntar", informacao_faltante: "horário", resposta: "Quando comprou?" });
    try {
      const c = { conversation_id: "envio-teste", to_id: "teste", to_name: "Teste", to_avatar: null, ultima_mensagem: "", nao_lidas: 1, ultima_em: null, pendente: true };
      expect(await atenderConversa(c, 2, "Loja teste", [{ id: "envio", titulo: "Prazo de envio", quando_usar: "envio", resposta: REGRA_ENVIO }])).toBe("respondido");
      expect(mocks.eq).toHaveBeenCalledWith("pedidos", "loja_id", 2);
      expect(mocks.eq).toHaveBeenCalledWith("pedidos", "order_sn", "PEDIDO-TESTE");
      expect(mocks.send).toHaveBeenCalledTimes(1);
      const enviado = mocks.send.mock.calls[0]?.[0];
      expect(enviado?.texto).toBe("A previsão de envio do seu pedido é hoje, conforme nossa regra de envio.");
      expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ decisao: "respondido", assunto_id: "envio" }));
    } finally { mocks.pedido = null; vi.useRealTimers(); }
  });
  it("sem cartão recomenda e anexa o produto compatível da mesma loja", async () => {
    mocks.fatos = [{ id: "seta", item_id: 321, produto: "Seta LED", moto: "Honda Biz 125 2010", serve: true, observacao: null }];
    mocks.produtos = [{ item_id: 321, produto: "Seta LED" }];
    mocks.send.mockClear();
    mocks.eq.mockClear();
    mocks.send.mockResolvedValue({ ok: true });
    mocks.list.mockResolvedValue({ ok: true, mensagens: [{ id: "recomendacao", de_loja: false, texto: "Preciso de seta para Honda Biz 125 2010", tipo: "text", em: "2026-12-08T12:00:00Z" }] });
    resposta({ assunto_id: ASSUNTO_COMPAT, certeza: 0.99, acao: "responder", compat_id: "seta" });
    const conversa = { conversation_id: "recomendacao", to_id: "comprador-teste", to_name: "Teste", to_avatar: null, ultima_mensagem: "", nao_lidas: 1, ultima_em: null, pendente: true };
    try {
      expect(await atenderConversa(conversa, 2, "Loja teste", [])).toBe("respondido");
      expect(mocks.send).toHaveBeenCalledTimes(2);
      expect(mocks.send).toHaveBeenLastCalledWith(expect.objectContaining({ itemId: 321, lojaId: 2 }));
      expect(mocks.eq).toHaveBeenCalledWith("chat_auto_compat", "loja_id", 2);
      expect(mocks.eq).toHaveBeenCalledWith("produtos", "loja_id", 2);
    } finally { mocks.fatos = []; mocks.produtos = []; }
  });
  it("não recomenda produtos sem disponibilidade no catálogo", async () => {
    mocks.fatos = [{ id: "indisponivel", item_id: 999, produto: "Seta LED", moto: "Honda Biz", serve: true, observacao: null }];
    mocks.produtos = [];
    try { expect(await carregarCatalogoCompat(2)).toEqual([]); }
    finally { mocks.fatos = []; }
  });
  it.each(["sem resposta", "anexo", "falha de envio"])("encaminha internamente sem aviso ao comprador: %s", async (cenario) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    mocks.send.mockClear();
    mocks.update.mockClear();
    mocks.send.mockResolvedValue({ ok: false, error: "falha de teste" });
    const conversa = { conversation_id: "teste-interno", to_id: "comprador-teste", to_name: "Teste", to_avatar: null, ultima_mensagem: "", nao_lidas: 1, ultima_em: null, pendente: true };
    mocks.list.mockResolvedValue({ ok: true, mensagens: [{ id: "silencioso", de_loja: false, texto: "Preciso de ajuda", tipo: cenario === "anexo" ? "image" : "text", em: "2026-12-08T12:00:00Z" }] });
    resposta(cenario === "falha de envio" ? { assunto_id: "saudacao", certeza: 0.99, acao: "responder" } : { assunto_id: null, certeza: 0.99, acao: "humano" });
    try {
      expect(await atenderConversa(conversa, 2, "Loja teste", [{ id: "saudacao", titulo: "Saudação", quando_usar: "oi", resposta: "Olá!" }])).toBe("humano");
      // Uma tentativa da resposta normal em falha; zero mensagens nos demais casos.
      expect(mocks.send).toHaveBeenCalledTimes(cenario === "falha de envio" ? 1 : 0);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith("https://whatsapp-teste.invalid/aviso", expect.objectContaining({ method: "POST" }));
      expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ decisao: "humano", resposta: null }));
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("pergunta, registra e continua após o comprador informar a moto", async () => {
    const conversa = { conversation_id: "teste", to_id: "comprador-teste", to_name: "Teste", to_avatar: null, ultima_mensagem: "", nao_lidas: 1, ultima_em: null, pendente: true };
    mocks.send.mockResolvedValue({ ok: true });
    const pergunta = { assunto_id: ASSUNTO_COMPAT, certeza: 0.99, acao: "perguntar", resposta: "Qual o modelo e ano da sua moto?", informacao_faltante: "moto e ano", compat_id: null, pedido_em: null };
    resposta(pergunta);
    mocks.list.mockResolvedValue({ ok: true, mensagens: [{ id: "1", de_loja: false, texto: "Essa seta serve na minha moto?", tipo: "text", em: "2026-12-08T12:00:00Z" }] });
    expect(await atenderConversa(conversa, 1, "Loja teste", [])).toBe("respondido");
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ texto: pergunta.resposta, lojaId: 1 }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ assunto_titulo: "Aguardando: moto e ano" }));
    const historico = [
      { de_loja: false, texto: "Essa seta serve?", tipo: "text" },
      { de_loja: true, texto: pergunta.resposta, tipo: "text" },
      { de_loja: false, texto: "Biz 125 2010", tipo: "text" },
    ];
    resposta({ assunto_id: ASSUNTO_COMPAT, certeza: 0.99, acao: "responder", compat_id: "c1", resposta: null, informacao_faltante: null, pedido_em: null });
    const classificacao = await classificar(historico, [], [{ id: "c1", moto: "Honda Biz 125 2010", serve: true, observacao: null }]);
    expect(classificacao?.compat_id).toBe("c1");
    const call = mocks.stream.mock.calls.at(-1)?.[0];
    expect(call.input[0].content).toContain("LOJA: Qual o modelo e ano");
    expect(call.input[0].content).toContain("COMPRADOR: Biz 125 2010");
  });
});

describe("saudação quando chega só o card", () => {
  const conversa = { conversation_id: "card-so", to_id: "comprador-teste", to_name: "Teste", to_avatar: null, ultima_mensagem: "", nao_lidas: 1, ultima_em: null, pendente: true };
  function limpar() {
    mocks.send.mockClear(); mocks.stream.mockClear(); mocks.update.mockClear(); mocks.decisao = null;
    mocks.humanoRecente = false; mocks.saudacaoRecente = false;
  }
  it("abre a conversa no card do anúncio, sem chamar a IA", async () => {
    limpar();
    mocks.send.mockResolvedValue({ ok: true });
    mocks.list.mockResolvedValue({ ok: true, mensagens: [{ id: "card", tipo: "product", item_id: 55, de_loja: false, texto: "[product]", em: "2026-12-09T00:00:00Z" }] });
    expect(await atenderConversa(conversa, 2, "Loja teste", [])).toBe("respondido");
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ texto: "Olá! Como podemos ajudar?", lojaId: 2 }));
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ decisao: "saudacao", resposta: "Olá! Como podemos ajudar?" }));
  });
  it("card de pedido saúda sobre o pedido", async () => {
    limpar();
    mocks.send.mockResolvedValue({ ok: true });
    mocks.list.mockResolvedValue({ ok: true, mensagens: [{ id: "card2", tipo: "order", order_sn: "PED-CARD", de_loja: false, texto: "[order]", em: "2026-12-09T00:00:00Z" }] });
    expect(await atenderConversa(conversa, 2, "Loja teste", [])).toBe("respondido");
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ texto: "Olá! Como podemos ajudar com o seu pedido?" }));
  });
  it("não repete a saudação já enviada na conversa", async () => {
    limpar();
    mocks.saudacaoRecente = true;
    mocks.list.mockResolvedValue({ ok: true, mensagens: [{ id: "card3", tipo: "item", item_id: 55, de_loja: false, texto: "[item]", em: "2026-12-09T00:00:00Z" }] });
    expect(await atenderConversa(conversa, 2, "Loja teste", [])).toBe("ignorado");
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("não cumprimenta enquanto a conversa está em pausa após humano", async () => {
    limpar();
    mocks.humanoRecente = true;
    mocks.list.mockResolvedValue({ ok: true, mensagens: [{ id: "card4", tipo: "variation_card", item_id: 55, de_loja: false, texto: "[variation_card]", em: "2026-12-09T00:00:00Z" }] });
    expect(await atenderConversa(conversa, 2, "Loja teste", [])).toBe("aguardando humano");
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

// Opt-in: chamadas reais ao modelo, sem acesso à Shopee e sem gravar dados reais.
describe.skipIf(process.env["RUN_CHAT_AI"] !== "1")("agente com IA real", () => {
  it("entende ontem à tarde e encerra a repetição do exemplo", async () => {
    const actual = await vi.importActual<typeof import("@lovable.dev/ai-gateway")>("@lovable.dev/ai-gateway");
    mocks.stream.mockImplementation(actual.streamResponse);
    const assuntos = [{ id: "envio", titulo: "Prazo de envio", quando_usar: "Quando será enviado", resposta: REGRA_ENVIO }];
    const historico = [
      { de_loja: false, tipo: "text", texto: "Esse produto vai ser despachado hoje?", em: "2026-12-08T12:22:00Z" },
      { de_loja: true, tipo: "text", texto: "Qual foi a data e horário da compra?", em: "2026-12-08T12:25:00Z" },
      { de_loja: false, tipo: "text", texto: "Eu comprei ontem à tarde mas eu comprei outro produto no mesmo horário já despacharam", em: "2026-12-08T12:32:00Z" },
      { de_loja: true, tipo: "text", texto: "Pode confirmar a data e horário exato?", em: "2026-12-08T12:35:00Z" },
      { de_loja: false, tipo: "text", texto: "Mas será que vocês conseguem fazer o encaminhamento hoje?", em: "2026-12-08T12:38:00Z" },
    ];
    const agora = "2026-12-08T13:59:00Z";
    const contexto = { agora, dia_previsto: envioRelativo(historico, agora) };
    const resultado = await classificar(historico, assuntos, null, "anuncio", contexto);
    expect(resultado?.acao).toBe("responder");
    expect(resultado?.assunto_id).toBe("envio");
    const decisao = decidir(resultado, assuntos, [], true, false, contexto);
    expect(decisao.tipo === "conversar" && decisao.texto).toBe("A previsão de envio do seu pedido é hoje, conforme nossa regra de envio.");
  }, 120_000);
  it("sem anúncio seleciona seta compatível, não antena da mesma moto", async () => {
    const actual = await vi.importActual<typeof import("@lovable.dev/ai-gateway")>("@lovable.dev/ai-gateway");
    mocks.stream.mockImplementation(actual.streamResponse);
    const fatos = [
      { id: "antena", item_id: 111, produto: "Antena corta pipa", moto: "Honda Biz 125 2010", serve: true, observacao: null },
      { id: "seta", item_id: 222, produto: "Seta LED", moto: "Honda Biz 125 2010", serve: true, observacao: null },
    ];
    const resultado = await classificar([{ de_loja: false, texto: "Quero uma seta que sirva na Honda Biz 125 ano 2010", tipo: "text" }], [], fatos, "catalogo");
    expect(resultado?.compat_id).toBe("seta");
    const decisao = decidir(resultado, [], fatos, true, true);
    expect(decisao.tipo).toBe("recomendar");
    expect(decisao.tipo === "recomendar" && decisao.itemId).toBe(222);
  }, 120_000);
  it("pede a moto e usa a resposta curta seguinte para consultar o fato", async () => {
    const actual = await vi.importActual<typeof import("@lovable.dev/ai-gateway")>("@lovable.dev/ai-gateway");
    mocks.stream.mockImplementation(actual.streamResponse);
    const fatos = [{ id: "c1", moto: "Honda Biz 125 2010", serve: true, observacao: null }];
    const inicial = [{ de_loja: false, texto: "Essa seta serve na minha moto?", tipo: "text" }];
    const primeira = await classificar(inicial, [], fatos);
    expect(primeira?.acao).toBe("perguntar");
    expect(decidir(primeira, [], fatos).tipo).toBe("conversar");
    const continuacao = await classificar([...inicial, { de_loja: true, texto: primeira?.resposta ?? "Qual sua moto?", tipo: "text" }, { de_loja: false, texto: "Honda Biz 125, ano 2010", tipo: "text" }], [], fatos);
    expect(decidir(continuacao, [], fatos).tipo).toBe("compat");
  }, 120_000);
  it("pede data e horário em envio e calcula sexta após 13h para segunda", async () => {
    const assuntos = [{ id: "envio", titulo: "Prazo de envio", quando_usar: "Quando será enviado", resposta: REGRA_ENVIO }];
    const inicial = [{ de_loja: false, texto: "Quando vocês vão enviar meu pedido?", tipo: "text" }];
    const primeira = await classificar(inicial, assuntos, null);
    expect(primeira?.acao).toBe("perguntar");
    const seguinte = await classificar([...inicial, { de_loja: true, texto: primeira?.resposta ?? "Quando comprou?", tipo: "text" }, { de_loja: false, texto: "Comprei em 11/12/2026 às 14h, horário de Brasília", tipo: "text" }], assuntos, null);
    expect(seguinte?.pedido_em).toBe("2026-12-11T14:00:00-03:00");
    const resultado = decidir(seguinte, assuntos);
    expect(resultado.tipo).toBe("conversar");
    expect(resultado.tipo === "conversar" && resultado.texto).toContain("14/12/2026");
  }, 120_000);
});