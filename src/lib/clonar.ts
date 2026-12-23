import type { lerItens } from "./itens-oferta";
export class AvisoClone extends Error {}
export const diaBrasilia = (segundos: number) =>
  new Date((segundos - 10800) * 1000).toISOString().slice(0, 10);
export function preparar(itens: Awaited<ReturnType<typeof lerItens>>) {
  return itens
    .filter((i) => i.status === 1)
    .flatMap((i) => {
      const linhas = i.modelos.length
        ? i.modelos.filter((m) => m.status === 1)
        : [{ ...i, model_id: 0, model_name: null }];
      if (!linhas.length) return [];
      const limite = linhas[0].purchase_limit ?? i.purchase_limit;
      if (limite == null || linhas.some((m) => (m.purchase_limit ?? i.purchase_limit) !== limite))
        throw new AvisoClone(
          "Não foi possível preservar o limite de compra do produto " + i.item_id + ".",
        );
      const modelos = linhas.map((m) => {
        const preco = m.input_promotion_price,
          qtd = m.campaign_stock;
        if (!preco || !qtd)
          throw new AvisoClone("Preço ou quantidade indisponível no produto " + i.item_id + ".");
        return {
          model_id: m.model_id,
          input_promo_price: preco,
          stock: qtd,
          nome: m.model_name || (m.model_id ? "Variação " + m.model_id : "Sem variação"),
        };
      });
      return [
        {
          item_id: i.item_id,
          nome: i.item_name || "Produto " + i.item_id,
          purchase_limit: limite,
          modelos,
        },
      ];
    });
}
export function montarItens(lista: ReturnType<typeof preparar>) {
  return lista.map(({ item_id, purchase_limit, modelos }) => ({
    item_id,
    purchase_limit,
    ...(modelos[0].model_id
      ? {
          models: modelos.map(({ model_id, input_promo_price, stock }) => ({
            model_id,
            input_promo_price,
            stock,
          })),
        }
      : { item_input_promo_price: modelos[0].input_promo_price, item_stock: modelos[0].stock }),
  }));
}
export type Faixa = { timeslot_id: number; start_time: number; end_time: number };
export function livres(
  faixas: Faixa[],
  ocupadas: { inicio: number; fim: number }[],
  dia: string,
  agora: number,
) {
  return faixas
    .filter(
      (f) =>
        f.start_time > agora &&
        diaBrasilia(f.start_time) === dia &&
        f.end_time > f.start_time &&
        !ocupadas.some((o) => o.inicio < f.end_time && o.fim > f.start_time),
    )
    .sort((a, b) => a.start_time - b.start_time);
}
