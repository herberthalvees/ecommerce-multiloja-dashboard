// Monta e envia o resumo diario para o webhook de WhatsApp. Server-only.
const TZ = "America/Sao_Paulo";

export function hojeSaoPaulo(): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return partes;
}

export function ontemSaoPaulo(): string {
  const [ano, mes, dia] = hojeSaoPaulo().split("-").map(Number);
  const d = new Date(Date.UTC(ano!, mes! - 1, dia!));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function brl(valor: unknown): string {
  return Number(valor ?? 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function pct(valor: unknown): string {
  return Number(valor ?? 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function dataExtenso(iso: string): string {
  const [ano, mes, dia] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(ano!, mes! - 1, dia!));
  const semana = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][
    d.getUTCDay()
  ];
  return `${semana}, ${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}

function dataCurta(iso: string): string {
  const [, mes, dia] = iso.split("-");
  return `${dia}/${mes}`;
}

export function diaAnterior(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function nomeLojaResumo(nome: string): string {
  const limpo = nome.trim();
  if (limpo.toLocaleLowerCase("pt-BR") === "loja principal") return "DREAM ICE";
  return limpo.replace(/^loja\s+/i, "");
}

export function montarMensagemResumo(opts: {
  dataRef: string;
  kpis: Record<string, unknown>;
  lucroAnterior: number | null;
  nomeLoja?: string;
  parcial?: boolean;
  hora?: string;
}): string {
  const { dataRef, kpis: k, lucroAnterior, nomeLoja = "DREAM ICE", parcial = false, hora } = opts;
  const lucro = Number(k["lucro_com_ads"] ?? 0);
  const semana = dataExtenso(dataRef).split(",")[0];
  // Zero/negativo não fornecem uma base percentual de crescimento válida.
  const variacao = lucroAnterior != null && lucroAnterior > 0
    ? ((lucro - lucroAnterior) / lucroAnterior) * 100
    : null;
  const comparacao = variacao == null
    ? "↔️ Comparação com ontem indisponível"
    : `${variacao > 0 ? "🚀" : variacao < 0 ? "📉" : "↔️"} ${variacao > 0 ? "+" : ""}${pct(variacao)}% em relação a ontem${parcial ? " (dia completo)" : ""}`;
  const linhas = [
    `📊 *${nomeLoja} | ${dataCurta(dataRef)} — ${semana}*`,
    `📅 ${dataExtenso(dataRef)}`,
    "",
    `${lucro < 0 ? "🔴" : "🟢"} *Lucro líquido: R$ ${brl(lucro)}*`,
    "",
    `📈 Margem: ${pct(k["lucro_com_ads_pct"])}%`,
    comparacao,
    "",
    `💰 Faturamento: R$ ${brl(k["faturamento"])}`,
    `📦 Pedidos: ${Number(k["pedidos_validos"] ?? 0)}`,
    `📢 Ads: R$ ${brl(k["ads_investimento"])}`,
  ];
  if (parcial) linhas.push("", `_Dados parciais do dia em andamento${hora ? ` — às ${hora}` : ""}_`);
  return linhas.join("\n");
}

export function horaSaoPaulo(): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

export type ResultadoResumoLoja = {
  loja_id: number;
  loja_nome: string;
  ok: boolean;
  enviado: boolean;
  erro?: string;
};

export type ResultadoResumo = {
  ok: boolean;
  data_referencia: string;
  enviado: boolean;
  lojas?: ResultadoResumoLoja[];
  mensagem?: string;
  erro?: string;
};

async function enviarResumoLoja(opts: {
  dataRef: string;
  parcial: boolean;
  ignorarToggle?: boolean;
  webhook: string;
  lojaId: number;
  lojaNome: string;
}): Promise<ResultadoResumoLoja & { mensagem?: string }> {
  const { dataRef, parcial, ignorarToggle, webhook, lojaId, lojaNome } = opts;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const hora = horaSaoPaulo();
  const tipoAlerta = parcial ? "resumo_parcial" : "resumo_diario";
  const chaveAlerta = parcial ? `${dataRef} ${hora} loja${lojaId}` : `${dataRef} loja${lojaId}`;

  // Reivindica a chave antes de gastar tempo montando a mensagem: se essa
  // janela (mesma data+loja, ou mesma data+hora+loja no caso parcial) já foi
  // reivindicada por outra execução — reentrega da plataforma, corrida entre
  // duas invocações etc. — não manda de novo. `insert` (não upsert) porque a
  // unicidade de (tipo, chave) é o que garante o envio único. `ignorarToggle`
  // (envio manual/teste) pode sobrescrever uma janela já reivindicada.
  const { error: erroReivindicar } = await (supabaseAdmin.from("alertas_enviados") as any)[
    ignorarToggle ? "upsert" : "insert"
  ](
    { tipo: tipoAlerta, chave: chaveAlerta, loja_id: lojaId, enviado: false },
    ignorarToggle ? { onConflict: "tipo,chave" } : undefined,
  );
  if (erroReivindicar) {
    if (erroReivindicar.code === "23505") {
      return {
        loja_id: lojaId,
        loja_nome: lojaNome,
        ok: true,
        enviado: false,
        erro: "ja enviado para esta janela (idempotente)",
      };
    }
    console.error("falha ao reivindicar alerta de resumo", erroReivindicar.message);
  }

  const { data: kpisRaw, error: erroKpis } = await supabaseAdmin.rpc("dashboard_kpis_periodo", {
    p_de: dataRef,
    p_ate: dataRef,
    p_loja_id: lojaId,
  } as never);
  async function abortar(motivo: string) {
    await (supabaseAdmin.from("alertas_enviados") as any)
      .update({ erro: motivo })
      .eq("tipo", tipoAlerta)
      .eq("chave", chaveAlerta);
    return { loja_id: lojaId, loja_nome: lojaNome, ok: false, enviado: false, erro: motivo };
  }

  if (erroKpis) {
    return await abortar(erroKpis.message);
  }
  const k = (Array.isArray(kpisRaw) ? kpisRaw[0] : kpisRaw) as Record<string, unknown> | null;
  if (!k) {
    return await abortar("sem dados para o periodo");
  }

  const semMovimento =
    Number(k["pedidos_validos"] ?? 0) === 0 &&
    Number(k["pedidos_cancelados"] ?? 0) === 0 &&
    Number(k["faturamento"] ?? 0) === 0;
  if (semMovimento) {
    return await abortar(
      "nenhum pedido registrado nessa data — resumo nao enviado para evitar valores zerados",
    );
  }

  const { data: anteriorRaw, error: erroAnterior } = await supabaseAdmin.rpc("dashboard_kpis_periodo", {
    p_de: diaAnterior(dataRef),
    p_ate: diaAnterior(dataRef),
    p_loja_id: lojaId,
  } as never);
  const anterior = (Array.isArray(anteriorRaw) ? anteriorRaw[0] : anteriorRaw) as Record<string, unknown> | null;
  const mensagem = montarMensagemResumo({
    dataRef,
    kpis: k,
    lucroAnterior: erroAnterior || !anterior ? null : Number(anterior["lucro_com_ads"] ?? 0),
    nomeLoja: nomeLojaResumo(lojaNome),
    parcial,
    hora,
  });

  let enviado = false;
  let erro: string | null = null;
  let respostaWebhook: { status?: number; corpo?: string } = {};
  try {
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        evento: "resumo_diario",
        tipo: "resumo_diario",
        parcial,
        mensagem,
        data: dataRef,
        data_referencia: dataRef,
      }),
    });
    const corpo = (await res.text()).slice(0, 2_000);
    respostaWebhook = { status: res.status, corpo };
    enviado = res.ok;
    if (!res.ok) erro = `Webhook respondeu HTTP ${res.status}${corpo ? `: ${corpo}` : ""}`;
  } catch (e) {
    erro = (e as Error).message;
  }

  await (supabaseAdmin.from("alertas_enviados") as any)
    .update({ enviado, erro, detalhe: { mensagem, webhook: respostaWebhook } })
    .eq("tipo", tipoAlerta)
    .eq("chave", chaveAlerta);

  return {
    loja_id: lojaId,
    loja_nome: lojaNome,
    ok: enviado,
    enviado,
    mensagem,
    ...(erro ? { erro } : {}),
  };
}

export async function enviarResumoDiario(opts?: {
  dataRef?: string;
  ignorarToggle?: boolean;
  parcial?: boolean;
}): Promise<ResultadoResumo> {
  const parcial = !!opts?.parcial;
  const dataRef = opts?.dataRef ?? (parcial ? hojeSaoPaulo() : ontemSaoPaulo());
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  if (dataRef > hojeSaoPaulo()) {
    return {
      ok: false,
      data_referencia: dataRef,
      enviado: false,
      erro: "data no futuro — nao existem dados para essa data",
    };
  }

  const { data: cfg } = await supabaseAdmin
    .from("config")
    .select("webhook_whatsapp_url, eventos, notificacoes_ativas")
    .eq("id", 1)
    .maybeSingle();

  const webhook = cfg?.webhook_whatsapp_url?.trim();
  if (!webhook) {
    return { ok: false, data_referencia: dataRef, enviado: false, erro: "webhook nao configurado" };
  }

  if (!opts?.ignorarToggle) {
    const eventos = (cfg?.eventos ?? {}) as Record<string, unknown>;
    const chaveEvento = parcial ? "resumo_parcial" : "resumo_diario";
    if (eventos[chaveEvento] === false) {
      return {
        ok: false,
        data_referencia: dataRef,
        enviado: false,
        erro: "resumo diario desativado",
      };
    }
  }

  const { listarLojasAtivas } = await import("./lojas.server");
  const lojas = await listarLojasAtivas();
  if (lojas.length === 0) {
    return { ok: false, data_referencia: dataRef, enviado: false, erro: "nenhuma loja cadastrada" };
  }

  const resultados = await Promise.all(
    lojas.map((loja) =>
      enviarResumoLoja({
        dataRef,
        parcial,
        ignorarToggle: opts?.ignorarToggle,
        webhook,
        lojaId: loja.id,
        lojaNome: loja.nome,
      }),
    ),
  );

  return {
    ok: resultados.every((r) => r.ok),
    data_referencia: dataRef,
    enviado: resultados.some((r) => r.enviado),
    lojas: resultados.map(({ mensagem: _omitida, ...resto }) => resto),
  };
}
