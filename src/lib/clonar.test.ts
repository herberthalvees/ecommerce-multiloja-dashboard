import { describe, it, expect, vi, beforeEach } from "vitest";
import { diaBrasilia, livres, preparar, montarItens } from "./clonar";
import { lerItens } from "./itens-oferta";
import { executarClone as clonarOferta } from "./clonar.server";
const api = vi.hoisted(() => ({
  chamadaClone: vi.fn(),
  paginaItensOferta: vi.fn(),
  paginaOfertasRelampago: vi.fn(),
}));
vi.mock("./shopee.server", () => api);
vi.mock("./lojas.server", () => ({ listarLojasAtivas: async () => [{ id: 1 }, { id: 2 }] }));
vi.mock("./loja-conexao.server", () => ({
  conexaoValida: async () => ({ ok: true, conn: { shop_id: 15, access_token: "teste" } }),
}));
const inicio = Date.parse("2035-01-01T03:00:00Z") / 1000;
const faixa = { timeslot_id: 17, start_time: inicio, end_time: inicio + 86399 };
const data = { loja: 2, origem: "123", dia: "2035-01-01" };
const modelo = {
  item_id: 1,
  model_id: 3,
  purchase_limit: 2,
  status: 1,
  campaign_stock: 1,
  input_promotion_price: 24.97,
};
const exemplo = {
  response: {
    item_info: [{ item_id: 1, status: 1 }],
    models: [modelo, { ...modelo, model_id: 4, status: 0, campaign_stock: 6345 }],
  },
};
beforeEach(() => {
  vi.resetAllMocks();
  api.paginaItensOferta.mockResolvedValue(exemplo);
  api.paginaOfertasRelampago.mockResolvedValue({
    response: {
      total_count: 1,
      flash_sale_list: [
        { flash_sale_id: 123, status: 1, type: 2, start_time: inicio - 86400, end_time: inicio },
      ],
    },
  });
  api.chamadaClone.mockImplementation(async (_, loja, op) => ({
    response:
      op === "get_time_slot_id"
        ? [faixa]
        : op === "create_shop_flash_sale"
          ? { flash_sale_id: 321, status: 1, timeslot_id: 17 }
          : { failed_items: [] },
  }));
});
async function revisar() {
  const r = await clonarOferta({ data });
  if (r.tipo !== "revisao") throw Error(r.mensagem);
  return { ...data, confirmar: { slot: 17, assinatura: r.assinatura } };
}
describe("Clonagem manual", () => {
  it("trata virada de ano em Brasília", () => {
    expect(diaBrasilia(inicio - 1)).toBe("2034-12-31");
    expect(diaBrasilia(inicio)).toBe(data.dia);
  });
  it("exclui conflito e horário passado", () => {
    expect(livres([faixa], [{ inicio: inicio - 1, fim: inicio + 2 }], data.dia, 0)).toEqual([]);
    expect(livres([faixa], [], data.dia, inicio)).toEqual([]);
  });
  it("preserva produto simples", async () => {
    const lista = await lerItens(async () => ({
      response: { item_info: [{ ...modelo, model_id: 0 }] },
    }));
    expect(montarItens(preparar(lista))).toEqual([
      { item_id: 1, item_stock: 1, item_input_promo_price: 24.97, purchase_limit: 2 },
    ]);
  });
  it("impede demo", async () => {
    expect((await clonarOferta({ data: { ...data, loja: 999 } })).tipo).toBe("erro");
    expect(api.chamadaClone).not.toHaveBeenCalled();
  });
  it("só escreve após confirmar e exclui a variação inativa", async () => {
    const confirmado = await revisar();
    expect(api.chamadaClone).toHaveBeenCalledTimes(1);
    const r = await clonarOferta({ data: confirmado });
    expect(r).toMatchObject({ tipo: "fim", mensagem: expect.stringContaining("conferidos") });
    expect(api.chamadaClone).toHaveBeenCalledWith(
      expect.anything(),
      2,
      "add_shop_flash_sale_items",
      {
        flash_sale_id: 321,
        items: [
          {
            item_id: 1,
            purchase_limit: 2,
            models: [{ model_id: 3, input_promo_price: 24.97, stock: 1 }],
          },
        ],
      },
    );
  });
  it("bloqueia mudança de preço", async () => {
    const confirmado = await revisar();
    api.paginaItensOferta.mockResolvedValueOnce({
      response: { ...exemplo.response, models: [{ ...modelo, input_promotion_price: 10 }] },
    });
    expect((await clonarOferta({ data: confirmado })).tipo).toBe("erro");
    expect(api.chamadaClone).toHaveBeenCalledTimes(2);
  });
  it("alerta sobre criação parcial", async () => {
    const confirmado = await revisar();
    api.chamadaClone
      .mockResolvedValueOnce({ response: [faixa] })
      .mockResolvedValueOnce({ response: { flash_sale_id: 321 } })
      .mockResolvedValueOnce({ response: { failed_items: [{ item_id: 1 }] } });
    expect(await clonarOferta({ data: confirmado })).toMatchObject({
      mensagem: expect.stringContaining("#321 criada. Inclusão"),
    });
  });
});

it("interrompe a renovação antes de criar quando a reserva é negada", async () => {
  const confirmado = await revisar();
  const antesDeCriar = vi.fn(async () => false);
  const resultado = await clonarOferta({ data: confirmado, antesDeCriar });
  expect(antesDeCriar).toHaveBeenCalledTimes(1);
  expect(resultado.tipo).toBe("erro");
  expect(api.chamadaClone.mock.calls.map((c) => c[2])).toEqual([
    "get_time_slot_id",
    "get_time_slot_id",
  ]);
});

it("só transfere a renovação para o ID da cópia conferida", async () => {
  const confirmado = await revisar();
  const resultado = await clonarOferta({ data: confirmado, antesDeCriar: async () => true });
  expect(resultado).toMatchObject({ tipo: "fim", novaId: "321" });
});
