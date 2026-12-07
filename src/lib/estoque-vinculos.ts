import { z } from "zod";

export const fatorEstoqueSchema = z.coerce.number().finite().positive("Informe um fator maior que zero");

export type IdentidadeVariacao = { marketplace: string; item_id: number; model_id: number };

export function chaveVariacaoEstoque(v: IdentidadeVariacao): string {
  return `${v.marketplace}:${v.item_id}:${v.model_id}`;
}

/** Só o item de destino define duplicidade; vínculos de outros saldos são permitidos. */
export function variacaoVinculadaNoItem(vinculos: IdentidadeVariacao[], variacao: IdentidadeVariacao): boolean {
  return vinculos.some((v) => chaveVariacaoEstoque(v) === chaveVariacaoEstoque(variacao));
}