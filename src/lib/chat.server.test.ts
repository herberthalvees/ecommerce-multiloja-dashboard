import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ eq: vi.fn(), send: vi.fn(), insert: vi.fn(), disponivel: true }));
vi.mock("./shopee.server", () => ({ sendChatMessage: mocks.send, getChatMessages: vi.fn(), getConversationList: vi.fn() }));
vi.mock("./loja-conexao.server", () => ({ conexaoValida: async () => ({ ok: true, conn: { access_token: "credencial-ficticia-teste", shop_id: 700 } }) }));
vi.mock("./lojas.server", () => ({ obterLojaPadraoId: async () => 1 }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => {
  const chain = {
    select: () => chain,
    eq: (column: string, value: unknown) => { mocks.eq(column, value); return chain; },
    gt: () => chain,
    limit: async () => ({ data: mocks.disponivel ? [{ item_id: 321 }] : [] }),
    insert: mocks.insert,
  };
  return chain;
} } }));

import { enviarMensagem } from "./chat.server";

describe("cartão de produto no chat", () => {
  it("valida o produto na loja da conversa e envia sua referência à Shopee", async () => {
    mocks.send.mockResolvedValue({});
    expect(await enviarMensagem({ toId: "123", lojaId: 2, itemId: 321, texto: "[Produto de teste]" })).toEqual({ ok: true });
    expect(mocks.eq).toHaveBeenCalledWith("loja_id", 2);
    expect(mocks.eq).toHaveBeenCalledWith("item_id", 321);
    expect(mocks.send).toHaveBeenCalledWith("credencial-ficticia-teste", 700, 2, "123", "[Produto de teste]", 321);
  });
  it("não envia produto ausente na loja selecionada", async () => {
    mocks.send.mockClear();
    mocks.disponivel = false;
    try {
      expect((await enviarMensagem({ toId: "123", lojaId: 2, itemId: 321, texto: "[Produto de teste]" })).ok).toBe(false);
      expect(mocks.send).not.toHaveBeenCalled();
    } finally { mocks.disponivel = true; }
  });
});