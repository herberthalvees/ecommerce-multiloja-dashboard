import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { loadEnv } from "vite";
import { createClient } from "@supabase/supabase-js";
import { describe, it, expect } from "vitest";
import type { PedidoContato } from "./pos-venda.functions";
import { resumirPedidosContato } from "./pos-venda-historico";

// Local authenticated integration check; no credentials are stored in the project.
const sessionPath = `${homedir()}/.cache/lovable-auth/session.json`;
describe.skipIf(!existsSync(sessionPath))("histórico real de contatos", () => {
  it("retorna todos os pedidos e itens somente da loja do contato", async () => {
    const { session } = JSON.parse(readFileSync(sessionPath, "utf8"));
    const env = loadEnv("development", process.cwd(), "VITE_");
    const db = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${session.access_token}` } },
    });
    const { data: contatos, error } = await db.from("pv_contatos")
      .select("to_id,loja_id,comprador_username").eq("comprador_username", "joooohenrique").eq("loja_id", 1);
    expect(error).toBeNull();
    const contato = contatos?.[0];
    expect(contato).toBeDefined();
    if (!contato) throw new Error("Contato de verificação não encontrado");
    const { data: resultado, error: erroHistorico } = await db.rpc("pv_contato_pedidos", {
      _loja_id: 1, _to_id: contato.to_id,
    });
    expect(erroHistorico).toBeNull();
    const historico = resultado as PedidoContato[];
    expect(resumirPedidosContato(historico)).toEqual({ total: 5, validos: 4, cancelados: 1, naoPagos: 0, devolucoes: 0 });
    const { data: pedidos, error: erroPedidos } = await db.from("pedidos")
      .select("order_sn,status").eq("loja_id", 1).eq("comprador_username", contato.comprador_username);
    expect(erroPedidos).toBeNull();
    expect(historico.map((p) => p.order_sn).sort()).toEqual((pedidos ?? []).map((p) => p.order_sn).sort());
    expect(historico.some((p) => p.status === "CANCELLED")).toBe(true);
    expect(new Set(historico.flatMap((p) => p.produtos.map((item) => item.model_id))).size).toBeGreaterThan(1);
    const { data: outraLoja, error: erroOutraLoja } = await db.rpc("pv_contato_pedidos", {
      _loja_id: 2, _to_id: contato.to_id,
    });
    expect(erroOutraLoja).toBeNull();
    const outros = outraLoja as PedidoContato[];
    expect(outros.some((p) => historico.some((original) => original.order_sn === p.order_sn))).toBe(false);
  }, 30_000);
});