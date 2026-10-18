import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, stepCountIs, tool, type UIMessage } from "ai";
import { z } from "zod";
import { createLovableAiGatewayProvider, getLovableAiGatewayRunId } from "@/lib/ai-gateway.server";
import { clienteUsuario, memoriaAtual, promptSistema, resumoSchema } from "@/lib/ia-chat.server";
import { consultaAdsSchema, sqlAdsSeguro, usaAdsBrutos } from "@/lib/ia-ads";

type CorpoChat = { messages?: unknown; conversaId?: unknown };

const MODELO_IA = "openai/gpt-5.6-sol";
// Tarifa aproximada em créditos Lovable por 1k tokens (calibrada pelos logs do gateway).
const MODELO_DEMO = "openai/gpt-6-astra";
const LIMITE_DEMO_DIA = 10;
const CREDITOS_POR_1K_ENTRADA = 0.02;
const CREDITOS_POR_1K_SAIDA = 0.12;

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
        if (!token) return new Response("Não autenticado", { status: 401 });

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) return new Response("LOVABLE_API_KEY ausente", { status: 500 });

        const corpo = (await request.json()) as CorpoChat;
        if (!Array.isArray(corpo.messages)) {
          return new Response("messages obrigatório", { status: 400 });
        }
        const conversaId = typeof corpo.conversaId === "string" ? corpo.conversaId : null;
        const mensagens = corpo.messages as UIMessage[];

        const supabase = clienteUsuario(token);

        // Confirma que o chamador é o dono do painel antes de dar acesso ao banco.
        const { data: ehOwner } = await supabase.rpc("eh_owner");
        const { data: ehDemoData } = await supabase.rpc("eh_demo" as never);
        const ehDemo = ehOwner !== true && ehDemoData === true;
        if (ehOwner !== true && !ehDemo) {
          return new Response("Acesso restrito ao dono do painel", { status: 403 });
        }
        if (ehDemo) {
          // Limite diário de perguntas da conta demo (controle de custo).
          const inicioDia = new Date(Date.now() - 3 * 3600_000);
          inicioDia.setUTCHours(3, 0, 0, 0);
          if (inicioDia.getTime() > Date.now()) inicioDia.setUTCDate(inicioDia.getUTCDate() - 1);
          const { count } = await supabase
            .from("ia_mensagens")
            .select("id", { count: "exact", head: true })
            .eq("role", "user")
            .gte("created_at", inicioDia.toISOString());
          if ((count ?? 0) >= LIMITE_DEMO_DIA) {
            return new Response(
              `Limite da demonstração atingido (${LIMITE_DEMO_DIA} perguntas por dia). Volte amanhã!`,
              { status: 429 },
            );
          }
        }

        if (conversaId) {
          const { data: conversa } = await supabase
            .from("ia_conversas")
            .select("id")
            .eq("id", conversaId)
            .maybeSingle();
          if (!conversa) return new Response("Conversa não encontrada", { status: 404 });
        }

        const [schema, memoria] = ehDemo
          ? ["", ""]
          : await Promise.all([resumoSchema(supabase), memoriaAtual(supabase)]);

        const gateway = createLovableAiGatewayProvider(apiKey, getLovableAiGatewayRunId(request));

        const consultar_banco = tool({
          description:
            "Executa uma consulta SELECT/WITH somente-leitura no banco do painel e devolve as linhas em JSON. Use nomes de tabela do schema informado.",
          inputSchema: z.object({
            titulo: z.string().describe("Resumo curto do que a consulta busca, em português."),
            sql: z.string().describe("Uma única instrução SELECT ou WITH, sem ponto e vírgula."),
            limite: z.number().int().describe("Máximo de linhas a retornar (1 a 1000)."),
          }),
          execute: async ({ sql, limite }) => {
            if (usaAdsBrutos(sql)) {
              return { ok: false, erro: "Ads brutos têm níveis sobrepostos. Use consultar_ads para totais ou produtos; para cruzamentos, use ia_ads_diarios (totais) ou ia_ads_produtos (campanhas), agregados antes de qualquer JOIN." };
            }
            const { data, error } = await supabase.rpc("ia_sql", {
              consulta: sql,
              limite: Math.min(Math.max(Math.trunc(limite || 200), 1), 1000),
            });
            if (error) return { ok: false, erro: error.message };
            const linhas = Array.isArray(data) ? data : [];
            return { ok: true, linhas: linhas.length, dados: linhas };
          },
        });

        const consultar_ads = tool({
          description: "Consulta Ads sem contar o mesmo gasto duas vezes. Totais preferem total da loja por dia; produtos usam apenas campanhas. Retorna ROAS e CTR ponderados. Não some resultado por produto ao total da loja.",
          inputSchema: consultaAdsSchema,
          execute: async (input) => {
            const { data, error } = await supabase.rpc("ia_sql", { consulta: sqlAdsSeguro(input), limite: 1000 });
            if (error) return { ok: false, erro: error.message };
            const dados = Array.isArray(data) ? data : [];
            return { ok: true, dados, possivelmente_truncado: dados.length === 1000, criterio: input.agrupamento === "produto" ? "Somente detalhamento de campanhas; item_id nulo significa produto não identificado, não duplicação." : "Total por loja/dia quando existe, campanhas apenas na ausência do total. Não dividir por dois." };
          },
        });

        const listar_tabelas = tool({
          description: "Lista todas as tabelas e colunas disponíveis no banco do painel.",
          inputSchema: z.object({
            filtro: z.string().describe("Parte do nome da tabela; use string vazia para tudo."),
          }),
          execute: async ({ filtro }) => {
            const { data, error } = await supabase.rpc("ia_schema");
            if (error) return { ok: false, erro: error.message };
            const tabelas = (Array.isArray(data) ? data : []) as { tabela: string }[];
            const f = (filtro || "").toLowerCase();
            return { ok: true, tabelas: f ? tabelas.filter((t) => t.tabela.toLowerCase().includes(f)) : tabelas };
          },
        });

        const salvar_memoria = tool({
          description:
            "Guarda um aprendizado estável sobre o negócio para reutilizar nas próximas conversas (regra, apelido de produto, consulta que funcionou, preferência do dono).",
          inputSchema: z.object({
            tipo: z.string().describe("Um de: fato, regra, consulta, preferencia."),
            chave: z.string().describe("Identificador curto e único do aprendizado."),
            conteudo: z.string().describe("O aprendizado em si, claro e autoexplicativo."),
          }),
          execute: async ({ tipo, chave, conteudo }) => {
            const { error } = await supabase
              .from("ia_memoria")
              .upsert({ tipo, chave, conteudo }, { onConflict: "tipo,chave" });
            if (error) return { ok: false, erro: error.message };
            return { ok: true, salvo: `${tipo}/${chave}` };
          },
        });

        const esquecer_memoria = tool({
          description: "Remove um aprendizado da memória quando ele ficou incorreto ou obsoleto.",
          inputSchema: z.object({
            tipo: z.string(),
            chave: z.string(),
          }),
          execute: async ({ tipo, chave }) => {
            const { error } = await supabase
              .from("ia_memoria")
              .delete()
              .eq("tipo", tipo)
              .eq("chave", chave);
            return error ? { ok: false, erro: error.message } : { ok: true };
          },
        });

        // Demo: sem SQL livre; só um resumo da Loja Demo (o banco força a loja demo).
        const resumo_loja = tool({
          description:
            "Retorna KPIs (faturamento, pedidos, lucro, taxas, Ads) e os produtos mais vendidos da loja num período.",
          inputSchema: z.object({
            de: z.string().describe("Data inicial AAAA-MM-DD"),
            ate: z.string().describe("Data final AAAA-MM-DD"),
          }),
          execute: async ({ de, ate }) => {
            const a = { p_de: de, p_ate: ate, p_loja_id: 999 };
            const [k, t, ads] = await Promise.all([
              supabase.rpc("dashboard_kpis_periodo" as never, { ...a, p_marketplace: null } as never),
              supabase.rpc("dashboard_top_produtos_periodo" as never, { ...a, p_limite: 10, p_marketplace: null } as never),
              supabase.rpc("ads_resumo" as never, a as never),
            ]);
            return { kpis: k.data, top_produtos: t.data, ads: ads.data, erro: k.error?.message };
          },
        });

        const hojeBr = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
        const resultado = streamText({
          model: gateway(ehDemo ? MODELO_DEMO : MODELO_IA),
          system: ehDemo
            ? `Você é a DreamAI em modo demonstração, assistente de uma loja Shopee fictícia ("Loja Demo"). Hoje é ${hojeBr}. Responda em português do Brasil, curto e claro, com valores em R$. Use a ferramenta resumo_loja para buscar números. Se pedirem algo fora do escopo da loja, diga educadamente que na demo só é possível falar dos dados da loja.`
            : promptSistema(schema, memoria),
          messages: await convertToModelMessages(mensagens.slice(ehDemo ? -6 : 0)),
          tools: ehDemo
            ? { resumo_loja }
            : { consultar_ads, consultar_banco, listar_tabelas, salvar_memoria, esquecer_memoria },
          stopWhen: stepCountIs(ehDemo ? 4 : 50),
          providerOptions: { lovable: { reasoningEffort: "none" } },
          onFinish: async ({ totalUsage, steps }) => {
            const entrada = totalUsage?.inputTokens ?? 0;
            const saida = totalUsage?.outputTokens ?? 0;
            const raciocinio =
              (totalUsage as { reasoningTokens?: number } | undefined)?.reasoningTokens ?? 0;
            const custo =
              (entrada / 1000) * CREDITOS_POR_1K_ENTRADA + (saida / 1000) * CREDITOS_POR_1K_SAIDA;
            const { error } = await supabase.from("ia_uso").insert({
              conversa_id: conversaId,
              modelo: ehDemo ? MODELO_DEMO : MODELO_IA,
              tokens_entrada: entrada,
              tokens_saida: saida,
              tokens_raciocinio: raciocinio,
              passos: steps?.length ?? 1,
              custo_creditos: Number(custo.toFixed(6)),
            });
            if (error) console.error("falha ao registrar uso ia", error.message);
          },
        });

        return resultado.toUIMessageStreamResponse({
          originalMessages: mensagens,
          onFinish: async ({ messages }) => {
            if (!conversaId) return;
            const novas = messages.slice(-2);
            for (const m of novas) {
              const { error } = await supabase.from("ia_mensagens").insert({
                conversa_id: conversaId,
                msg_id: m.id,
                role: m.role,
                parts: m.parts as unknown as object,
              });
              if (error) console.error("falha ao salvar mensagem ia", error.message);
            }
            const primeiroTexto = novas
              .find((m) => m.role === "user")
              ?.parts.find((p) => p.type === "text");
            const titulo =
              primeiroTexto && "text" in primeiroTexto ? primeiroTexto.text.slice(0, 60) : null;
            const { count } = await supabase
              .from("ia_mensagens")
              .select("id", { count: "exact", head: true })
              .eq("conversa_id", conversaId);
            await supabase
              .from("ia_conversas")
              .update({
                updated_at: new Date().toISOString(),
                ...(titulo && (count ?? 0) <= 2 ? { titulo } : {}),
              })
              .eq("id", conversaId);
          },
        });
      },
    },
  },
});