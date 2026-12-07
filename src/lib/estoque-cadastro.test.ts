import { describe, expect, it } from "vitest";
import { itemCadastroSchema, quantidadeCadastroSchema } from "./estoque-cadastro";

const item = { nome: "SKU-A", descricao: "Produto azul", imagem_url: "https://example.com/produto.jpg", unidade: "un", saldo: "0", unidades_por_caixa: "100", ativo: true };

describe("cadastro de novos itens", () => {
  for (const campo of ["nome", "descricao", "imagem_url", "unidade", "saldo", "unidades_por_caixa"] as const) {
    it(`exige ${campo}`, () => {
      expect(itemCadastroSchema.safeParse({ ...item, [campo]: "" }).success).toBe(false);
    });
  }
  it("define mínimo de 100 para caixa de 100 unidades", () => {
    expect(itemCadastroSchema.parse(item).estoque_minimo).toBe(100);
  });
  it("aceita estoque atual explicitamente zero", () => {
    expect(itemCadastroSchema.parse(item).saldo).toBe(0);
  });
  it("não aceita caixa de zero unidades", () => {
    expect(itemCadastroSchema.safeParse({ ...item, unidades_por_caixa: "0" }).success).toBe(false);
  });
  it("não aceita estoque negativo", () => {
    expect(itemCadastroSchema.safeParse({ ...item, saldo: "-1" }).success).toBe(false);
  });
  it("exige estoque atual e caixa também no cadastro por produto", () => {
    expect(quantidadeCadastroSchema.safeParse({ saldo: "", unidades_por_caixa: "100" }).success).toBe(false);
    expect(quantidadeCadastroSchema.safeParse({ saldo: "0", unidades_por_caixa: "" }).success).toBe(false);
    expect(quantidadeCadastroSchema.parse({ saldo: "25", unidades_por_caixa: "100" }).estoque_minimo).toBe(100);
  });
});