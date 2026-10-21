import { createFileRoute } from "@tanstack/react-router";
import { checkCronSecret } from "@/lib/cron-auth.server";
import { credenciaisLoja } from "@/lib/shopee-credenciais.server";
import { hmacSha256Hex } from "@/lib/hmac-sha256";
import { listarLojasAtivas } from "@/lib/lojas.server";

// Snapshot diário da configuração das campanhas de Ads (somente leitura na Shopee).
// Percorre todas as lojas ativas com app de Ads conectado; se rodar de novo no
// mesmo dia, substitui a linha daquele dia (upsert por loja_id,dia,campaign_id).
const PAUSA_MS = 1200; // respeita o rate limit da API de Ads
const pausa = () => new Promise((r) => setTimeout(r, PAUSA_MS));

function responder(corpo: unknown, status = 200) {
  return Response.json(corpo, { status });
}

async function sincronizarLoja(lojaId: number, dia: string, coletadoEm: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: con } = await db
    .from("shopee_connection")
    .select("shop_id, access_token")
    .eq("loja_id", lojaId)
    .eq("app_tipo", "ads")
    .maybeSingle();
  if (!con?.access_token) return { loja_id: lojaId, ok: false, erro: "app de Ads não conectado" };
  const { partnerId, partnerKey, apiBase } = await credenciaisLoja(lojaId, "ads");
  if (!partnerId || !partnerKey || !apiBase)
    return { loja_id: lojaId, ok: false, erro: "credenciais ausentes" };

  const chamar = async (path: string, q: Record<string, string>) => {
    const ts = Math.floor(Date.now() / 1000);
    const sign = await hmacSha256Hex(
      partnerKey,
      `${partnerId}${path}${ts}${con.access_token}${con.shop_id}`,
    );
    const p = new URLSearchParams({
      partner_id: partnerId,
      timestamp: String(ts),
      access_token: con.access_token,
      shop_id: String(con.shop_id),
      sign,
      ...q,
    });
    const r = await fetch(`${apiBase}${path}?${p}`);
    const j: any = await r.json().catch(() => null);
    if (!j || j.error) throw new Error(`${path}: ${j?.error ?? r.status} ${j?.message ?? ""}`);
    return j.response;
  };

  const ids: number[] = [];
  for (let offset = 0, i = 0; i < 100; i++) {
    const resp = await chamar("/api/v2/ads/get_product_level_campaign_id_list", {
      ad_type: "all",
      offset: String(offset),
      limit: "500",
    });
    const lote: any[] = resp?.campaign_list ?? [];
    ids.push(...lote.map((c) => Number(c.campaign_id)).filter(Boolean));
    if (!resp?.has_next_page || lote.length === 0) break;
    offset += lote.length;
    await pausa();
  }

  const linhas: any[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    await pausa();
    const resp = await chamar("/api/v2/ads/get_product_level_campaign_setting_info", {
      info_type_list: "1,3,4",
      campaign_id_list: ids.slice(i, i + 100).join(","),
    });
    for (const c of resp?.campaign_list ?? []) {
      const ci = c.common_info ?? {};
      const orc = ci.campaign_budget == null ? null : Number(ci.campaign_budget);
      const itens =
        (ci.item_id_list?.length
          ? ci.item_id_list
          : (c.auto_product_ads_info ?? []).map((a: any) => a.item_id)) ?? [];
      linhas.push({
        loja_id: lojaId,
        dia,
        campaign_id: Number(c.campaign_id),
        nome: ci.ad_name ?? null,
        status: ci.campaign_status ?? null,
        metodo_lance: ci.bidding_method ?? null,
        roas_alvo: c.auto_bidding_info?.roas_target ?? null,
        orcamento_tipo: orc == null ? null : orc === 0 ? "ilimitado" : "limitado",
        orcamento_valor: orc,
        item_ids: itens.map(Number).filter(Boolean),
        coletado_em: coletadoEm,
      });
    }
  }
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await db
      .from("ads_campanha_config_hist")
      .upsert(linhas.slice(i, i + 500), { onConflict: "loja_id,dia,campaign_id" });
    if (error) throw new Error(error.message);
  }
  return { loja_id: lojaId, ok: true, campanhas: ids.length, gravadas: linhas.length };
}

async function handler({ request }: { request: Request }) {
  const unauth = checkCronSecret(request);
  if (unauth) return unauth;
  try {
    const dia = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const coletadoEm = new Date().toISOString();
    const lojas = await listarLojasAtivas();
    const resultados = [];
    for (const loja of lojas) {
      try {
        resultados.push(await sincronizarLoja(loja.id, dia, coletadoEm));
      } catch (e) {
        resultados.push({ loja_id: loja.id, ok: false, erro: String(e).slice(0, 300) });
      }
      await pausa();
    }
    return responder({ ok: resultados.every((r) => r.ok), dia, lojas: resultados });
  } catch (e) {
    console.error("sync-ads-config", String(e));
    return responder({ ok: false, erro: String(e).slice(0, 300) }, 500);
  }
}

export const Route = createFileRoute("/api/public/shopee/sync-ads-config")({
  server: { handlers: { GET: handler, POST: handler } },
});
