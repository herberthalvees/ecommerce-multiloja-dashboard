import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { exigirDono } from "./dono-middleware";
import { FalhaOferta, listarOfertas, paginaFinalizadas } from "./ofertas-relampago";

export const consultarOfertas = createServerFn({ method: "POST" })
  .middleware([exigirDono])
  .validator((id: number | null) => z.number().int().positive().nullable().parse(id))
  .handler(async ({ data }) => {
    const { listarLojasAtivas } = await import("./lojas.server");
    const { conexaoValida } = await import("./loja-conexao.server");
    const { paginaOfertasRelampago } = await import("./shopee.server");
    const lojas = (await listarLojasAtivas()).filter(
      (l) => l.id !== 999 && (data === null || l.id === data),
    );
    return Promise.all(
      lojas.map(async (loja) => {
        try {
          const acesso = await conexaoValida(loja.id);
          if (!acesso.ok)
            throw new FalhaOferta(
              "Conexão da loja indisponível. Confira a integração com a Shopee.",
            );
          const { access_token, shop_id } = acesso.conn;
          const ofertas = await listarOfertas((tipo, offset, limite) =>
            paginaOfertasRelampago(access_token, shop_id, loja.id, tipo, offset, limite),
          );
          return { loja, ofertas, erro: null };
        } catch (e) {
          let erro = "Não foi possível concluir a consulta. Tente atualizar.";
          if (e instanceof FalhaOferta) erro = e.message;
          else if (e instanceof z.ZodError || e instanceof SyntaxError)
            erro = "A Shopee retornou dados em formato inesperado.";
          else if (e instanceof Error && e.name === "TimeoutError")
            erro = "A Shopee demorou para responder. Tente atualizar.";
          return { loja, ofertas: null, erro };
        }
      }),
    );
  });

export const consultarItensOferta = createServerFn({ method: "POST" })
  .middleware([exigirDono])
  .validator((data: { lojaId: number; ofertaId: string }) =>
    z
      .object({
        lojaId: z.number().int().positive(),
        ofertaId: z.string().regex(/^[1-9]\d{0,19}$/),
      })
      .parse(data),
  )
  .handler(async ({ data: { lojaId, ofertaId }, context }) => {
    const { listarLojasAtivas } = await import("./lojas.server");
    if (lojaId === 999 || !(await listarLojasAtivas()).some((l) => l.id === lojaId))
      throw new Error("Loja indisponível");
    const { conexaoValida } = await import("./loja-conexao.server");
    const { paginaItensOferta } = await import("./shopee.server");
    const { lerItens, detalharItens, FalhaItens } = await import("./itens-oferta");
    try {
      const acesso = await conexaoValida(lojaId);
      if (!acesso.ok)
        throw new FalhaItens("Conexão da loja indisponível. Confira a integração com a Shopee.");
      const { access_token, shop_id } = acesso.conn;
      const itens = await lerItens((offset, limite) =>
        paginaItensOferta(access_token, shop_id, lojaId, ofertaId, offset, limite),
      );
      const catalogo = [];
      let incompleto = false;
      for (let i = 0; i < itens.length; i += 50) {
        const { data: produtos, error } = await context.supabase
          .from("produtos")
          .select("item_id,model_id,sku,imagem_url,produto,variacao,estoque_disponivel")
          .eq("loja_id", lojaId)
          .in(
            "item_id",
            itens.slice(i, i + 50).map((item) => item.item_id),
          );
        if (error) incompleto = true;
        else catalogo.push(...produtos);
      }
      return { produtos: detalharItens(itens, catalogo), incompleto, erro: null };
    } catch (e) {
      let erro = "Não foi possível concluir a consulta dos produtos. Tente novamente.";
      if (e instanceof FalhaItens) erro = e.message;
      else if (e instanceof z.ZodError) {
        const campo = e.issues[0]?.path.join(".");
        erro = "Formato inesperado na resposta da Shopee" + (campo ? " (" + campo + ")" : "") + ".";
      } else if (e instanceof SyntaxError)
        erro = "A resposta da consulta de produtos não é um JSON válido.";
      else if (e instanceof Error && e.name === "TimeoutError")
        erro = "A Shopee demorou para responder. Tente novamente.";
      return { produtos: [], incompleto: false, erro };
    }
  });

export const consultarFinalizadas = createServerFn({ method: "POST" })
  .middleware([exigirDono])
  .validator((d: { loja: number; offset: number }) =>
    z
      .object({ loja: z.number().int().positive(), offset: z.number().int().nonnegative().safe() })
      .parse(d),
  )
  .handler(async ({ data: { loja, offset } }) => {
    const { listarLojasAtivas } = await import("./lojas.server");
    if (loja === 999 || !(await listarLojasAtivas()).some((l) => l.id === loja))
      throw new Error("Loja indisponível");
    const { conexaoValida } = await import("./loja-conexao.server");
    const acesso = await conexaoValida(loja);
    if (!acesso.ok) throw new Error("Conexão indisponível");
    const { paginaOfertasRelampago } = await import("./shopee.server");
    const { access_token, shop_id } = acesso.conn;
    const limite = 20;
    return paginaFinalizadas(
      await paginaOfertasRelampago(access_token, shop_id, loja, 3, offset, limite),
      offset,
      limite,
    );
  });
