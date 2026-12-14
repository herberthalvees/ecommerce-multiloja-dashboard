import { describe, expect, it } from "vitest";
import {
  calcularCustoMedioPonderado,
  agruparProdutosEstoque,
  agruparEntradaCaixaPorItem,
  calcularEntradaCaixaPredefinida,
  converterCaixasParaUnidades,
  calcularValorEstoque,
  custosPorProdutoEstoque,
  fatorDoSku,
  ordenarEstoquePorSaldo,
  resolverSkuReferenciaEstoque,
  validarComposicaoCaixa,
  validarEntradaEstoque,
  type ProdutoEstoqueBase,
} from "./estoque-calculo";

const variacao = (model_id: number, sku: string): ProdutoEstoqueBase => ({
  item_id: 123,
  model_id,
  marketplace: "shopee",
  loja_id: 1,
  produto: "Antena corta pipa retrátil para moto",
  variacao: model_id === 1 ? "2 unidades" : "3 unidades",
  sku,
  imagem_url: null,
});

describe("estoque compartilhado por produto", () => {
  it("impede entrada sem SKU selecionado", () => {
    expect(validarEntradaEstoque("", 10)).toBe("Selecione um SKU");
  });
  it("impede entrada com quantidade zero ou negativa", () => {
    expect(validarEntradaEstoque("item-1", 0)).toBe("Informe uma quantidade maior que zero");
    expect(validarEntradaEstoque("item-1", -1)).toBe("Informe uma quantidade maior que zero");
  });
  it("aceita entrada positiva para um SKU selecionado", () => {
    expect(validarEntradaEstoque("item-1", 3)).toBeNull();
    expect(validarEntradaEstoque("item-1", NaN)).toBe("Informe uma quantidade maior que zero");
  });
  it("usa o número de unidades do SKU, nunca os dígitos do código ZE-0874", () => {
    expect(fatorDoSku("ZE-0874-2UN")).toBe(2);
    expect(fatorDoSku("ZE-0874-4UN")).toBe(4);
    expect(fatorDoSku("ZE-0874")).toBe(1);
    expect(calcularValorEstoque(20, [{ custo: 10.3, fator: fatorDoSku("ZE-0874-2UN") }, { custo: 20.6, fator: fatorDoSku("ZE-0874-4UN") }])).toBe(103);
  });

  it("usa o custo de Produtos por loja e reaproveita o mesmo SKU da loja principal quando ausente", () => {
    const produtos = [variacao(1, "ZE-0874-2UN"), { ...variacao(1, "ZE-0874-2UN"), loja_id: 2 }];
    const custos = custosPorProdutoEstoque(produtos, [{ loja_id: 1, item_id: 123, model_id: 1, custo_unitario: 10.3 }], 1);
    expect(custos.get("1:123:1")).toBe(10.3);
    expect(custos.get("2:123:1")).toBe(10.3);
    expect(calcularValorEstoque(820, [{ custo: custos.get("2:123:1") ?? null, fator: 2 }])).toBe(4223);
  });

  it("valoriza 892 unidades pelo custo de compra cadastrado de R$ 5", () => {
    expect(calcularValorEstoque(892, [{ custo: 5, fator: 1 }])).toBe(4460);
  });

  it("valoriza o saldo físico de 829 pelo custo cadastrado de R$ 10,30 por kit de 2", () => {
    expect(calcularValorEstoque(829, [{ custo: 10.3, fator: 2 }, { custo: 20.6, fator: 4 }])).toBeCloseTo(4269.35, 2);
  });

  it("não duplica o saldo entre variações e converte custo de kit para unidade", () => {
    expect(calcularValorEstoque(892, [{ custo: 10, fator: 2 }, { custo: 20, fator: 4 }])).toBe(4460);
  });

  it("não inventa valor quando o SKU não tem custo ou os custos são incompatíveis", () => {
    expect(calcularValorEstoque(892, [])).toBeNull();
    expect(calcularValorEstoque(892, [{ custo: 10, fator: 2 }, { custo: 24, fator: 4 }])).toBeNull();
  });
  it("agrupa as variações 2un e 3un no mesmo produto, sem criar saldos separados", () => {
    const grupos = agruparProdutosEstoque([
      variacao(1, "ANTENA-2UN"),
      variacao(2, "ANTENA-3UN"),
    ]);

    expect(grupos).toHaveLength(1);
    expect(grupos[0]?.variacoes.map((v) => v.model_id)).toEqual([1, 2]);
  });

  it("converte 3 caixas com 100 antenas em 300 unidades", () => {
    expect(converterCaixasParaUnidades(3, 100)).toBe(300);
  });

  it("não aceita caixa sem quantidade de unidades válida", () => {
    expect(() => converterCaixasParaUnidades(3, 0)).toThrow(
      "Informe quantas unidades vêm em cada caixa",
    );
  });

  it("preserva a referência de SKU original quando título e descrição mudam", () => {
    expect(resolverSkuReferenciaEstoque("Novo título", "SKU NOVO-SKU", "ZE-0874")).toBe("ZE-0874");
    expect(resolverSkuReferenciaEstoque("Antena", "SKU ANTENA-100")).toBe("ANTENA-100");
  });

  it("ordena do menor para o maior saldo, com zerados antes dos positivos", () => {
    const itens = [
      { id: "c", saldo: 12 },
      { id: "a", saldo: 0 },
      { id: "b", saldo: 3 },
    ];
    expect(ordenarEstoquePorSaldo(itens).map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(itens.map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("reposiciona o mesmo identificador interno quando seu saldo muda", () => {
    const atualizados = [
      { id: "item-a", saldo: 20 },
      { id: "item-b", saldo: 2 },
    ];
    expect(ordenarEstoquePorSaldo(atualizados).map((item) => item.id)).toEqual(["item-b", "item-a"]);
  });
});

describe("entrada por caixa predefinida", () => {
  const composicao = [
    { id: "linha-vermelha", estoque_item_id: "item-a", sku: "ANTENA-VERMELHA", quantidade: 2 },
    { id: "linha-azul", estoque_item_id: "item-b", sku: "ANTENA-AZUL", quantidade: 3 },
  ];

  it("multiplica cada variação pelo número de caixas recebidas", () => {
    expect(calcularEntradaCaixaPredefinida(composicao, 2).map((item) => item.quantidadeEntrada)).toEqual([4, 6]);
  });

  it("permite ajustar manualmente a quantidade calculada antes de confirmar", () => {
    const entrada = calcularEntradaCaixaPredefinida(composicao, 2, { "linha-azul": 5 });
    expect(entrada.map((item) => item.quantidadeEntrada)).toEqual([4, 5]);
  });

  it("soma SKUs diferentes que pertencem ao mesmo saldo físico", () => {
    const entrada = calcularEntradaCaixaPredefinida([
      { ...composicao[0]!, quantidade: 2 },
      { id: "linha-preta", estoque_item_id: "item-a", sku: "ANTENA-PRETA", quantidade: 3 },
    ], 2);
    expect(agruparEntradaCaixaPorItem(entrada)).toEqual([{ estoque_item_id: "item-a", quantidade: 10 }]);
  });

  it("não permite confirmar sem caixas, com quantidade negativa ou com todos os SKUs zerados", () => {
    expect(() => calcularEntradaCaixaPredefinida(composicao, 0)).toThrow("Informe um número de caixas maior que zero");
    expect(() => calcularEntradaCaixaPredefinida(composicao, 1, { "linha-azul": -1 })).toThrow("As quantidades da entrada não podem ser negativas");
    expect(() => calcularEntradaCaixaPredefinida(composicao, 1, { "linha-vermelha": 0, "linha-azul": 0 })).toThrow("Informe uma quantidade maior que zero para pelo menos um SKU");
  });

  it("exige nome, SKU e quantidade positiva e não repete SKU na composição", () => {
    expect(validarComposicaoCaixa("", composicao)).toBe("Informe o nome da caixa");
    expect(validarComposicaoCaixa("Caixa master", [{ ...composicao[0]!, quantidade: 0 }])).toBe("Informe uma quantidade maior que zero para cada SKU");
    expect(validarComposicaoCaixa("Caixa master", [composicao[0]!, composicao[0]!])).toBe("Não repita o mesmo SKU na composição");
    expect(validarComposicaoCaixa("Caixa master", composicao)).toBeNull();
  });
});

describe("calcularCustoMedioPonderado", () => {
  it("2.000 a R$10 + 1.000 a R$9 = 3.000 a R$9,666666..., total R$29.000", () => {
    const resultado = calcularCustoMedioPonderado(2000, 10, 1000, 9);
    expect(resultado.saldo).toBe(3000);
    expect(resultado.custoMedio).toBeCloseTo(29 / 3, 12);
    expect(resultado.valorTotal).toBeCloseTo(29000, 8);
  });
  it("2.000 a R$10 + 1.000 a R$7 = 3.000 a R$9, total R$27.000", () => {
    expect(calcularCustoMedioPonderado(2000, 10, 1000, 7)).toEqual({ saldo: 3000, custoMedio: 9, valorTotal: 27000 });
  });
  it("sem saldo anterior usa o preço da entrada", () => {
    expect(calcularCustoMedioPonderado(0, 10, 50, 7).custoMedio).toBe(7);
  });
});

describe("custo médio: compra, saída e nova compra", () => {
  it("2.000 a R$10, sai 1.500, entra 1.000 a R$10,50", () => {
    const inicial = calcularCustoMedioPonderado(0, null, 2000, 10);
    expect(inicial.custoMedio).toBe(10);
    const restante = inicial.saldo - 1500; // saída mantém o custo médio
    const r = calcularCustoMedioPonderado(restante, inicial.custoMedio, 1000, 10.5);
    expect(r.saldo).toBe(1500);
    expect(r.valorTotal).toBeCloseTo(15500, 6);
    expect(r.custoMedio).toBeCloseTo(10.333333, 6);
  });
  it("estoque zerado usa o custo da nova compra", () => {
    expect(calcularCustoMedioPonderado(0, 9, 100, 12).custoMedio).toBe(12);
  });
});
