import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { exigirDono } from "./dono-middleware";
const id = z.coerce.number().int().positive().safe();
const entrada = z.object({
  loja: id,
  origem: z.string().regex(/^[1-9]\d{0,19}$/),
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  confirmar: z.object({ slot: id, assinatura: z.string().length(64) }).optional(),
});
export type EntradaClone = z.output<typeof entrada>;
export const clonarOferta = createServerFn({ method: "POST" })
  .middleware([exigirDono])
  .validator((d: z.input<typeof entrada>) => entrada.parse(d))
  .handler(async ({ data }) => {
    const { executarClone } = await import("./clonar.server");
    return executarClone({ data });
  });
