// Server-only: lista as lojas ativas para as rotinas de sincronização
// percorrerem uma a uma, em vez de assumirem uma única loja "principal".
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type Loja = { id: number; nome: string };

export async function listarLojasAtivas(): Promise<Loja[]> {
  const { data, error } = await supabaseAdmin
    .from("lojas" as any)
    .select("id, nome")
    .eq("status", "ativa")
    .order("id");
  if (error) throw new Error(`falha ao listar lojas: ${error.message}`);
  return (data ?? []) as unknown as Loja[];
}

/**
 * Loja usada quando uma tela/ação ainda não deixa o usuário escolher qual
 * loja (chat, avaliações, pós-venda) — a primeira loja ativa cadastrada.
 * Isso será substituído por um seletor real na Etapa 4.
 */
export async function obterLojaPadraoId(): Promise<number | null> {
  const lojas = await listarLojasAtivas();
  return lojas[0]?.id ?? null;
}

/** Resolve qual loja é dona de um shop_id da Shopee (usado pelo webhook,
 * que só recebe o shop_id no payload, nunca o loja_id). */
export async function lojaIdPorShopId(shopId: number): Promise<number | null> {
  const db = supabaseAdmin as any;
  const { data } = await db
    .from("shopee_connection")
    .select("loja_id")
    .eq("shop_id", shopId)
    .eq("app_tipo", "principal")
    .maybeSingle();
  return data?.loja_id ?? null;
}
