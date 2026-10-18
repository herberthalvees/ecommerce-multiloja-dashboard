import { test } from "node:test";
import { strict as assert } from "node:assert";
import type { UIMessage } from "ai";
import { compactarHistorico, limitarResultado, selecionarMemorias } from "./ia-contexto";
import { parametrosResumo } from "./ia-resumo";

test("reduz histórico sem alterar mensagem atual nem separar ciclos de ferramentas", () => {
  const mensagens: UIMessage[] = Array.from({ length: 30 }, (_, i) => ({
    id: String(i),
    role: i % 2 ? "assistant" : "user",
    parts: [{ type: "text", text: `Pergunta ${i}` }],
  }));
  const resultado = compactarHistorico(mensagens);
  assert.equal(resultado.length, 13);
  assert.deepEqual(resultado.at(-1), mensagens.at(-1));
  assert.ok(JSON.stringify(resultado).includes("Pergunta 0"));
  const ciclo: UIMessage = {
    id: "tool",
    role: "assistant",
    parts: [
      {
        type: "tool-consultar_banco",
        toolCallId: "a",
        state: "output-available",
        input: {},
        output: { dados: [1] },
      },
    ],
  };
  assert.deepEqual(compactarHistorico([ciclo, mensagens[0]])[0], ciclo);
  assert.equal(compactarHistorico([ciclo, ...mensagens.slice(0, 4)])[0].parts[0].type, "text");
});
test("resultados parciais sinalizam truncamento, sem inventar totais", () => {
  assert.equal(limitarResultado([1, 2, 3], 2).possivelmente_truncado, true);
  assert.deepEqual(limitarResultado([1, 2, 3], 2).dados, [1, 2]);
  assert.equal(limitarResultado([1], 2).possivelmente_truncado, false);
  assert.equal(limitarResultado(["a".repeat(100)], 2, 10).dados.length, 0);
});
test("seleção mantém regras e prioriza memórias relacionadas à pergunta", () => {
  const regras = { tipo: "regra", chave: "taxas", conteudo: "Usar taxas reais" };
  const ads = { tipo: "fato", chave: "ads", conteudo: "Ads consolidados" };
  const outras = Array.from({ length: 15 }, (_, i) => ({
    tipo: "fato",
    chave: String(i),
    conteudo: "Produto",
  }));
  const selecionadas = selecionarMemorias([regras, ...outras, ads], "ads");
  assert.ok(selecionadas.includes(regras));
  assert.ok(selecionadas.includes(ads));
  assert.equal(selecionadas.length, 9);
});
const entrada = { de: "2026-10-01", ate: "2026-10-18", loja_id: null, visao: "vendas" as const };
test("demo sempre consulta 999", () =>
  assert.equal(parametrosResumo({ ...entrada, loja_id: 1 }, true, 2).loja_id, 999));
test("respeita filtro de loja selecionado", () =>
  assert.equal(parametrosResumo({ ...entrada, loja_id: 2 }, false, 1).loja_id, 1));
test("todas as lojas reais não seleciona demo", () => {
  assert.equal(parametrosResumo(entrada, false, null).loja_id, null);
  assert.throws(() => parametrosResumo({ ...entrada, loja_id: 999 }, false, null));
});
test("DRE usa somente um mês e rejeita datas impossíveis", () => {
  assert.throws(() =>
    parametrosResumo({ ...entrada, visao: "dre", de: "2026-09-01" }, false, null),
  );
  assert.throws(() => parametrosResumo({ ...entrada, de: "2026-02-30" }, false, null));
});
