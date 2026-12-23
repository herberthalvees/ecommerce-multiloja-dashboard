import { it, expect } from "vitest";
import { lerItens, detalharItens } from "./itens-oferta";

const item = {
  item_id: 7,
  item_name: "Caderno",
  original_price: 50,
  input_promotion_price: 25,
  campaign_stock: 0,
  stock: 500,
};
const produto = {
  item_id: 7,
  model_id: 0,
  sku: "C7",
  imagem_url: "https://example.com/caderno",
  variacao: null,
  produto: "Caderno",
};

it("usa a quantidade promocional inclusive quando zero", async () => {
  const itens = await lerItens(async () => ({ response: { item_info: [item], models: null } }));
  const [p] = detalharItens(itens, [produto]);
  expect(p.imagem).toBe(produto.imagem_url);
  expect(p.variacoes[0]).toMatchObject({
    sku: "C7",
    preco: 25,
    original: 50,
    desconto: 50,
    quantidade: 0,
  });
});

it("separa os modelos por produto e não herda preço ou SKU de outro modelo", async () => {
  const itens = await lerItens(async () => ({
    response: {
      item_info: [item],
      models: [
        { item_id: 8, model_id: 1, model_name: "Outro" },
        { item_id: 7, model_id: 1, model_name: "Azul", campaign_stock: 3, original_price: 0 },
        { item_id: 7, model_id: 2, model_name: "Verde", status: 0 },
      ],
    },
  }));
  const [p] = detalharItens(itens, [produto, { ...produto, model_id: 1, sku: "AZ" }]);
  expect(p.variacoes).toHaveLength(2);
  expect(p.variacoes[0]).toMatchObject({
    nome: "Azul",
    sku: "AZ",
    quantidade: 3,
    preco: null,
    desconto: null,
  });
  expect(p.variacoes[1]).toMatchObject({ sku: null, inativa: true, quantidade: null });
});

it("busca todas as páginas da oferta", async () => {
  const itens = await lerItens(async (offset) => ({
    response: { total_count: 2, item_info: [{ ...item, item_id: offset + 1 }] },
  }));
  expect(itens.map((i) => i.item_id)).toEqual([1, 2]);
});
it("separa uma oferta vazia de uma consulta recusada ou incompleta", async () => {
  expect(await lerItens(async () => ({ response: { total_count: 0 } }))).toEqual([]);
  await expect(
    lerItens(async () => ({ error: "denied", response: { total_count: 0 } })),
  ).rejects.toThrow();
  await expect(
    lerItens(async () => ({ response: { total_count: 1, item_info: [] } })),
  ).rejects.toThrow();
});

it("lê um produto simples com modelo zero e campos numéricos em texto", async () => {
  const itens = await lerItens(async () => ({
    response: {
      total_count: "1",
      item_info: [{ item_id: "7", item_name: "Caderno" }],
      models: [
        {
          item_id: 7,
          model_id: 0,
          original_price: "50.00",
          input_promotion_price: "25.50",
          campaign_stock: "0",
        },
      ],
    },
  }));
  expect(detalharItens(itens, [produto])[0].variacoes[0]).toMatchObject({
    sku: "C7",
    original: 50,
    preco: 25.5,
    quantidade: 0,
  });
});

it("preserva o preço do produto se o modelo zero não informa preço", async () => {
  const itens = await lerItens(async () => ({
    response: {
      item_info: [item],
      models: [{ item_id: 7, model_id: 0, input_promotion_price: null }],
    },
  }));
  expect(detalharItens(itens, [])[0].variacoes[0].preco).toBe(25);
});

it("identifica permissão negada antes de validar os produtos e não expõe a mensagem bruta", async () => {
  await expect(
    lerItens(async () => ({ error: "error_permission", message: "privado" })),
  ).rejects.toThrow(/^A Shopee negou acesso aos produtos desta oferta\.$/);
});

it("não converte preço vazio em zero nem aceita identificador impreciso", async () => {
  for (const invalido of [
    { ...item, original_price: "" },
    { ...item, item_id: "9007199254740993" },
  ]) {
    await expect(lerItens(async () => ({ response: { item_info: [invalido] } }))).rejects.toThrow();
  }
});

it("destaca apenas modelos ativos do produto ativo, independentemente da quantidade", async () => {
  const itens = await lerItens(async () => ({
    response: {
      item_info: [{ ...item, status: 1 }],
      models: [1, 0, null].map((status, i) => ({
        ...item,
        model_id: i + 1,
        status,
        campaign_stock: i,
      })),
    },
  }));
  const [p] = detalharItens(itens, [{ ...produto, model_id: 1, estoque_disponivel: 12 }]);
  expect(p.variacoes.map((v) => v.ativa)).toEqual([true, false, false]);
  expect(p.variacoes.map((v) => v.estoque)).toEqual([12, null, null]);
  expect(detalharItens([{ ...itens[0], status: 0 }], [])[0].variacoes[0].ativa).toBe(false);
});
