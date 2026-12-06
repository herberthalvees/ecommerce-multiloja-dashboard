import { describe, expect, it } from "vitest";
import {
  agruparProdutosEstoque,
  converterCaixasParaUnidades,
  rotuloCompactoEstoque,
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

  it("usa somente o SKU no rótulo compacto do celular", () => {
    expect(
      rotuloCompactoEstoque("Nome muito longo do produto", "SKU ANTENA-100", []),
    ).toBe("ANTENA-100");
  });
});
