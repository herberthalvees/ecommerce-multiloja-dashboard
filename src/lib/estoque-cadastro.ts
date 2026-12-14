import { z } from "zod";

const numeroObrigatorio = (rotulo: string, positivo: boolean) => z.string()
  .trim().min(1, `Informe ${rotulo}`)
  .refine((v) => Number.isFinite(Number(v)) && (positivo ? Number(v) > 0 : Number(v) >= 0),
    `${rotulo} deve ser ${positivo ? "maior que zero" : "zero ou maior"}`)
  .transform(Number);

export const quantidadeCadastroSchema = z.object({
  saldo: numeroObrigatorio("o estoque atual", false),
  unidades_por_caixa: numeroObrigatorio("a quantidade por caixa", true),
}).transform((v) => ({ ...v, estoque_minimo: v.unidades_por_caixa }));

export const imagemCadastroSchema = z.string().trim().min(1, "Informe a URL da imagem")
  .max(2048).url("Informe uma URL de imagem válida")
  .refine((v) => /^https?:\/\//i.test(v), "Use uma URL de imagem http ou https");

export const itemCadastroSchema = z.object({
  nome: z.string().trim().min(1, "Informe o SKU do Produto").max(200),
  descricao: z.string().trim().max(2000).optional().transform((v) => v || null),
  imagem_url: z.string().trim().pipe(z.union([z.literal(""), imagemCadastroSchema])).optional().transform((v) => v || null),
  unidade: z.string().trim().min(1, "Informe a unidade").max(20),
  saldo: numeroObrigatorio("o estoque atual", false),
  unidades_por_caixa: numeroObrigatorio("a quantidade por caixa", true),
  ativo: z.boolean(),
}).transform((v) => ({ ...v, estoque_minimo: v.unidades_por_caixa }));