import type { UIMessage } from "ai";

const TURNOS_RECENTES = 12;
const LIMITE_RESUMO = 6000;

export function textoMensagem(mensagem: UIMessage): string {
  return mensagem.parts
    .filter((p) => p.type === "text")
    .map((p) => p.text)
    .join("\n");
}

/** Extractive context: no extra model call, no invented facts, no orphan tool results. */
export function compactarHistorico(
  mensagens: UIMessage[],
  recentes = TURNOS_RECENTES,
): UIMessage[] {
  const antigas = mensagens.slice(0, -recentes);
  const ultimas = mensagens.slice(-recentes);
  const resumo = antigas
    .map(
      (m) =>
        `${m.role === "user" ? "Dono" : "Resposta anterior"}: ${textoMensagem(m).slice(0, 700)}`,
    )
    .filter((t) => !t.endsWith(": "))
    .join("\n")
    .slice(-LIMITE_RESUMO);
  const contexto: UIMessage[] = resumo
    ? [
        {
          id: "contexto-anterior",
          role: "user",
          parts: [
            {
              type: "text",
              text: `Trechos do histórico anterior (podem estar incompletos; números antigos não são dados atuais):\n${resumo}`,
            },
          ],
        },
      ]
    : [];
  return [
    ...contexto,
    ...ultimas.map((m, i) => {
      // Only the latest assistant's complete tool cycles are useful for follow-ups.
      if (m.role !== "assistant" || i >= ultimas.length - 2) return m;
      const texto = textoMensagem(m);
      return {
        ...m,
        parts: [
          {
            type: "text" as const,
            text: texto || "Consulta anterior concluída; reconsultar se precisar dos dados.",
          },
        ],
      };
    }),
  ];
}

type Memoria = { tipo: string; chave: string; conteudo: string };
export function selecionarMemorias(memoria: Memoria[], pergunta: string): Memoria[] {
  const termos = pergunta.toLocaleLowerCase("pt-BR").match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const regras = memoria.filter((m) => m.tipo === "regra" || m.tipo === "preferencia");
  const outras = memoria
    .filter((m) => !regras.includes(m))
    .map((m, i) => ({
      m,
      i,
      peso: termos.reduce(
        (n, t) => n + Number(`${m.chave} ${m.conteudo}`.toLocaleLowerCase("pt-BR").includes(t)),
        0,
      ),
    }))
    .sort((a, b) => b.peso - a.peso || a.i - b.i)
    .slice(0, 8)
    .map(({ m }) => m);
  return [...regras, ...outras];
}

export function limitarResultado(dados: unknown[], limite: number, maxCaracteres = 18000) {
  const linhas: unknown[] = [];
  let tamanho = 0;
  for (const linha of dados.slice(0, limite)) {
    const bytes = JSON.stringify(linha).length;
    if (tamanho + bytes > maxCaracteres) break;
    linhas.push(linha);
    tamanho += bytes;
  }
  return {
    ok: true,
    linhas: linhas.length,
    dados: linhas,
    possivelmente_truncado: dados.length >= limite || linhas.length < dados.length,
    aviso:
      linhas.length < dados.length || dados.length >= limite
        ? "Resultado parcial. Para totais, agregue no banco; não some apenas estas linhas."
        : null,
  };
}
