import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { listarLojasAtivas } from "./lojas.server";
import { conexaoValida } from "./loja-conexao.server";
import { paginaOfertasRelampago } from "./shopee.server";
import { listarOfertas } from "./ofertas-relampago";
import { executarClone } from "./clonar.server";
import { janela, verificar } from "./renovar";

// Tabelas novas, ainda ausentes no arquivo gerado do Supabase.
const db = supabaseAdmin as any;
const tabela = () => db.from("renovacao_ofertas");
const agora = () => Math.floor(Date.now() / 1000);
type Regra = {
  loja: number; oferta: string; shop: string; ativa: boolean; versao: string;
  anterior: string | null; estado: string; mensagem: string; atualizado: string;
};

async function lerLoja(loja: number) {
  if (loja === 999 || !(await listarLojasAtivas()).some(l => l.id === loja)) throw new Error();
  const acesso = await conexaoValida(loja);
  if (!acesso.ok) throw new Error();
  const c = acesso.conn;
  const ofertas = await listarOfertas((tipo, offset, limit) =>
    paginaOfertasRelampago(c.access_token, c.shop_id, loja, tipo, offset, limit));
  return { ofertas, shop: String(c.shop_id) };
}

export async function consultarRegras(loja: number) {
  const { data, error } = await tabela().select("oferta,anterior,ativa,estado,mensagem,atualizado")
    .eq("loja", loja).neq("loja", 999).order("atualizado", { ascending: false });
  if (error) throw new Error("Configuração da renovação indisponível.");
  return data as Pick<Regra,"oferta"|"anterior"|"ativa"|"estado"|"mensagem"|"atualizado">[];
}

export async function definirRegra(loja: number, oferta: string, ativa: boolean) {
  if (loja === 999) throw new Error();
  const mudanca = { ativa, estado: ativa ? "ativa" : "desligada", mensagem: "",
    atualizado: new Date().toISOString(), versao: crypto.randomUUID() };
  if (!ativa) {
    const { error, data } = await tabela().update(mudanca).eq("loja", loja)
      .eq("oferta", oferta).select("oferta").single();
    if (error || !data) throw new Error("Atualize as ofertas.");
    return;
  }
  const { ofertas, shop } = await lerLoja(loja);
  if (!ofertas.some(o => o.id === oferta)) throw new Error("Oferta indisponível.");
  const { error } = await tabela().upsert({ loja, oferta, shop, ...mudanca }, { onConflict: "loja,oferta" });
  if (error) throw new Error("Falha ao salvar a renovação.");
}

async function processar(r: Regra) {
  const j = janela(agora());
  const alterar = async (campos: Partial<Regra>) => {
    const { error, data } = await tabela().update({ ...campos, atualizado: new Date().toISOString() })
      .eq("loja", r.loja).eq("oferta", r.oferta).eq("versao", r.versao).eq("ativa", true)
      .select("oferta").maybeSingle();
    if (error) throw new Error();
    return !!data;
  };
  const falha = (mensagem: string) => alterar({ estado: "falha", mensagem });
  let reservado = false;
  let repetida = false;
  try {
    const { ofertas, shop } = await lerLoja(r.loja);
    if (shop !== r.shop) return falha("A conta vinculada mudou. Confira a loja.");
    const reserva = await db.from("renovacao_reservas").select("origem")
      .eq("loja", r.loja).eq("destino", j.dia).maybeSingle();
    if (reserva.error) throw new Error();
    if (reserva.data?.origem === r.oferta) return;
    const situacao = verificar(ofertas, r.oferta, agora());
    if (situacao === "inativa") return;
    if (situacao === "ocupada") {
      return alterar({ estado: "ocupada", ativa: false, mensagem: "Já existe oferta amanhã. A oferta agendada foi mantida sem alteração." });
    }
    const base = { loja: r.loja, origem: r.oferta, dia: j.dia };
    const previa = await executarClone({ data: base });
    if (previa.tipo !== "revisao") return falha(previa.mensagem);
    const faixa = previa.faixas.find(f => f.start_time === j.inicio && [j.fim, j.fim-1].includes(f.end_time));
    if (!faixa) return falha("Sem horário de dia inteiro para amanhã.");
    const resultado = await executarClone({
      data: { ...base, confirmar: { slot: faixa.timeslot_id, assinatura: previa.assinatura } },
      antesDeCriar: async () => {
        if (!janela(agora()).permitida) return false;
        const { error } = await db.from("renovacao_reservas").insert({
          loja: r.loja, destino: j.dia, origem: r.oferta,
        });
        if (error?.code === "23505") {
          repetida = true;
          return false;
        }
        if (error) throw new Error();
        reservado = true;
        return alterar({ estado: "enviando", mensagem: "Renovação em andamento." });
      },
    });
    if (repetida) return;
    if ("novaId" in resultado && resultado.novaId) {
      await alterar({ oferta: resultado.novaId, anterior: r.oferta, estado: "ativa",
        mensagem: resultado.mensagem, versao: crypto.randomUUID() });
    } else if (reservado || resultado.tipo === "erro") {
      await falha(resultado.tipo === "revisao" ? "Confira a oferta na Shopee." : resultado.mensagem);
    }
  } catch {
    await falha("Não foi possível concluir a renovação. Confira a Shopee.");
  }
}

export async function renovarPendentes() {
  if (!janela(agora()).permitida) return;
  const { data, error } = await tabela().select("*").eq("ativa", true).neq("loja",999);
  if (error) throw new Error();
  const regras = data as Regra[];
  await Promise.all([...new Set(regras.map(r => r.loja))].map(async loja => {
    for (const r of regras.filter(r => r.loja === loja)) {
      if (r.estado === "enviando") {
        if (Date.now() - Date.parse(r.atualizado) > 240000)
          await tabela().update({estado:"falha",mensagem:"Envio sem confirmação. Confira a Shopee."})
            .eq("versao",r.versao).eq("estado","enviando");
        continue;
      }
      await processar(r);
    }
  }));
}
