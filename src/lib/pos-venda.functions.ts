import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { exigirDono } from "@/lib/dono-middleware";

export type FiltrosPublico = {
  data_de?: string | null;
  data_ate?: string | null;
  pedidos_min?: number | null;
  pedidos_max?: number | null;
  gasto_min?: number | null;
  ticket_min?: number | null;
  ticket_max?: number | null;
  inativo_dias?: number | null;
  avaliacao?: "avaliou" | "positiva" | "negativa" | "sem" | null;
  recorrente?: boolean | null;
  sku?: string | null;
  janela_dias?: number | null;
};

export type AmostraPublico = {
  comprador: string | null;
  alcancavel: boolean;
  pedidos: number;
  total_gasto: number;
  ultimo_em: string | null;
  ultimo_produto: string | null;
};

export type PreviewPublico = {
  total: number;
  alcancaveis: number;
  amostra: AmostraPublico[];
};

export type ResultadoCampanha = {
  total: number;
  enviados: number;
  pendentes: number;
  erros: number;
  pedidos_pos: number;
  receita_pos: number;
};

function limparFiltros(f: unknown): Record<string, unknown> {
  const src = (f ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (v === null || v === undefined || v === "") continue;
    out[k] = v;
  }
  return out;
}

function validarUuid(v: unknown) {
  const id = String(v ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("campanha inválida");
  }
  return id;
}

export const previewPublicoPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { filtros: FiltrosPublico }) => ({ filtros: limparFiltros(data?.filtros) }))
  .handler(async ({ data, context }) => {
    const { data: res, error } = await context.supabase.rpc("pv_publico_preview", {
      _f: data.filtros as never,
    });
    if (error) throw new Error(error.message);
    return res as unknown as PreviewPublico;
  });

export const materializarPublicoPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { campanhaId: string }) => ({ campanhaId: validarUuid(data?.campanhaId) }))
  .handler(async ({ data, context }) => {
    const { data: res, error } = await context.supabase.rpc("pv_materializar_publico", {
      _campanha: data.campanhaId,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const, pendentes: Number(res ?? 0) };
  });

export const resultadoCampanhaPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { campanhaId: string }) => ({ campanhaId: validarUuid(data?.campanhaId) }))
  .handler(async ({ data, context }) => {
    const { data: res, error } = await context.supabase.rpc("pv_campanha_resultado", {
      _campanha: data.campanhaId,
    });
    if (error) throw new Error(error.message);
    return res as unknown as ResultadoCampanha;
  });

export const sincronizarContatosPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .handler(async () => {
    const { sincronizarContatos } = await import("./pos-venda.server");
    return await sincronizarContatos();
  });

export const processarFilaPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .handler(async () => {
    const { processarFila } = await import("./pos-venda.server");
    return await processarFila();
  });

export const enviarTestePosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { toId: string; texto: string }) => {
    const toId = String(data?.toId ?? "").trim();
    const texto = String(data?.texto ?? "").trim();
    if (!toId) throw new Error("contato inválido");
    if (texto.length < 1) throw new Error("texto vazio");
    return { toId, texto };
  })
  .handler(async ({ data }) => {
    const { enviarTeste } = await import("./pos-venda.server");
    return await enviarTeste(data);
  });

export const sugerirVariacoesPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { briefing: string }) => {
    const briefing = String(data?.briefing ?? "").trim();
    if (briefing.length < 5) throw new Error("descreva a mensagem que você quer");
    return { briefing: briefing.slice(0, 600) };
  })
  .handler(async ({ data }) => {
    const { sugerirVariacoes } = await import("./pos-venda.server");
    return await sugerirVariacoes(data.briefing, 3);
  });

export type ContatoDetalhe = {
  to_id: string;
  conversation_id: string | null;
  loja_id: number | null;
  loja_nome: string | null;
  comprador: string | null;
  ultima_em: string | null;
  pedidos: number;
  total_gasto: number;
  ultimo_pedido_em: string | null;
  ultimo_ticket: number | null;
  ultimo_produto: string | null;
  nota_media: number | null;
  imagem_produto?: string | null;
  avaliacoes: number;
  ultimo_contato_em: string | null;
  optout: boolean;
  bloqueado: boolean;
};

export type ListaContatos = { total: number; itens: ContatoDetalhe[] };

export const listarContatosPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator(
    (data: {
      busca?: string;
      janelaDias?: number;
      limite?: number;
      offset?: number;
      soAvaliaram?: boolean;
      soRecorrentes?: boolean;
      ordem?: string;
      direcao?: string;
    }) => ({
      busca: String(data?.busca ?? "").trim().slice(0, 60),
      janelaDias: Math.min(Math.max(Number(data?.janelaDias ?? 30) || 30, 0), 365),
      limite: Math.min(Math.max(Number(data?.limite ?? 50) || 50, 1), 200),
      offset: Math.max(Number(data?.offset ?? 0) || 0, 0),
      soAvaliaram: data?.soAvaliaram === true,
      soRecorrentes: data?.soRecorrentes === true,
      ordem: String(data?.ordem ?? "pedidos"),
      direcao: String(data?.direcao ?? "desc") === "asc" ? "asc" : "desc",
    }),
  )
  .handler(async ({ data, context }) => {
    const { data: res, error } = await context.supabase.rpc("pv_contatos_lista", {
      _busca: data.busca || undefined,
      _janela_dias: data.janelaDias,
      _limite: data.limite,
      _offset: data.offset,
      _so_avaliaram: data.soAvaliaram,
      _so_recorrentes: data.soRecorrentes,
      _ordem: data.ordem,
      _direcao: data.direcao,
    });
    if (error) throw new Error(error.message);
    const lista = res as unknown as ListaContatos;
    const lojas = [...new Set(lista.itens.map((c) => c.loja_id).filter((id) => id != null))];
    const fotos = await Promise.all(lojas.map(async (lojaId) => {
      const nomes = [...new Set(lista.itens.filter((c) => c.loja_id === lojaId)
        .map((c) => c.ultimo_produto).filter((nome): nome is string => Boolean(nome)))];
      if (!nomes.length) return [];
      const { data: produtos } = await context.supabase.from("produtos")
        .select("loja_id,produto,imagem_url").eq("loja_id", lojaId).in("produto", nomes);
      return produtos ?? [];
    }));
    const imagens = new Map(fotos.flat().filter((p) => p.imagem_url)
      .map((p) => [`${p.loja_id}:${p.produto}`, p.imagem_url]));
    return { ...lista, itens: lista.itens.map((c) => ({ ...c,
      imagem_produto: imagens.get(`${c.loja_id}:${c.ultimo_produto}`) ?? null,
    })) };
  });

export type PedidoContato = {
  order_sn: string;
  data: string | null;
  status: string | null;
  valor_total: number | null;
  produtos: {
    item_id: number;
    model_id: number;
    produto: string;
    sku: string | null;
    variacao: string | null;
    quantidade: number;
    imagem_url: string | null;
  }[];
};

export const listarPedidosContatoPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator((data: { lojaId: number; toId: string }) => {
    const lojaId = Number(data?.lojaId);
    const toId = String(data?.toId ?? "").trim();
    if (!Number.isSafeInteger(lojaId) || lojaId < 1 || !toId || toId.length > 100) {
      throw new Error("Contato inválido");
    }
    return { lojaId, toId };
  })
  .handler(async ({ data, context }) => {
    const { data: pedidos, error } = await context.supabase.rpc("pv_contato_pedidos", {
      _loja_id: data.lojaId, _to_id: data.toId,
    });
    if (error) throw new Error("Não foi possível carregar os pedidos deste contato");
    return pedidos as unknown as PedidoContato[];
  });

export const statusEnvioIndividual = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .handler(async () => {
    const { statusManual } = await import("./pos-venda.server");
    return await statusManual();
  });

export const enviarIndividualPosVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, exigirDono])
  .inputValidator(
    (data: { toId: string; texto: string; conversationId?: string | null; comprador?: string | null }) => {
      const toId = String(data?.toId ?? "").trim();
      const texto = String(data?.texto ?? "").trim();
      if (!toId) throw new Error("contato inválido");
      if (!texto) throw new Error("texto vazio");
      return {
        toId,
        texto,
        conversationId: data?.conversationId ? String(data.conversationId) : null,
        comprador: data?.comprador ? String(data.comprador) : null,
      };
    },
  )
  .handler(async ({ data }) => {
    const { enviarManual } = await import("./pos-venda.server");
    return await enviarManual(data);
  });
