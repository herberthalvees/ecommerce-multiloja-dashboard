import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { exigirDono } from "./dono-middleware";

const idLoja = z.number().int().positive().refine(n => n !== 999);
export const listarRenovacoes = createServerFn({method:"POST"})
  .middleware([exigirDono])
  .validator((loja:number) => idLoja.parse(loja))
  .handler(async ({data}) => (await import("./renovar.server")).consultarRegras(data));

export const ajustarRenovacao = createServerFn({method:"POST"})
  .middleware([exigirDono])
  .validator((entrada:{loja:number;oferta:string;ativa:boolean}) =>
    z.object({loja:idLoja,oferta:z.string().regex(/^[1-9]\d{0,19}$/),ativa:z.boolean()}).parse(entrada))
  .handler(async ({data}) => {
    const { definirRegra } = await import("./renovar.server");
    await definirRegra(data.loja,data.oferta,data.ativa);
    return {ok:true};
  });
