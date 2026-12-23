import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { exigirDono } from "./dono-middleware";
import { FalhaOferta, listarOfertas } from "./ofertas-relampago";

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
