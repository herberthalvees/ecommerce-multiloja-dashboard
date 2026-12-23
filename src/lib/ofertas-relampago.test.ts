import { expect, it, vi } from "vitest";
import { listarOfertas, paginaFinalizadas, separarOfertas } from "./ofertas-relampago";

const agora = Math.floor(Date.now() / 1000);
const ativa = {
  flash_sale_id: 7,
  type: 2,
  status: 1,
  start_time: agora - 600,
  end_time: agora + 600,
  item_count: 3,
};
const futura = {
  ...ativa,
  type: 1,
  flash_sale_id: 8,
  start_time: agora + 700,
  end_time: agora + 900,
};

it("consulta apenas agendadas e em andamento e ignora encerradas, desativadas e rejeitadas", async () => {
  const buscar = vi.fn(async (tipo: number) => ({
    response: {
      flash_sale_list:
        tipo === 1
          ? [
              futura,
              { ...futura, status: 2, flash_sale_id: 9 },
              { ...futura, status: 3, flash_sale_id: 10 },
            ]
          : [
              ativa,
              { ...ativa, end_time: agora - 5, flash_sale_id: 11 },
              { ...ativa, type: 3, flash_sale_id: 12 },
            ],
    },
  }));
  const lista = await listarOfertas(buscar);
  expect(buscar.mock.calls.map((c) => c[0])).toEqual([1, 2]);
  expect(lista.map((o) => o.id)).toEqual(["7", "8"]);
  expect(lista[0].produtos).toBe(3);
});

it("percorre páginas e evita repetir uma oferta que mudou de fase", async () => {
  const lista = await listarOfertas(async (tipo, offset) => ({
    response: {
      total_count: tipo === 1 ? 2 : 1,
      flash_sale_list: [tipo === 1 && offset === 0 ? futura : ativa],
    },
  }));
  expect(lista).toHaveLength(2);
});
it("distingue lista vazia de falha da API", async () => {
  expect(await listarOfertas(async () => ({ response: { flash_sale_list: [] } }))).toEqual([]);
  await expect(listarOfertas(async () => ({ error: "denied" }))).rejects.toThrow();
});

it.each([{ total_count: 0 }, { total_count: 0, flash_sale_list: null }])(
  "aceita total zero sem lista %o",
  async (response) => {
    expect(await listarOfertas(async () => ({ error: "", response }))).toEqual([]);
  },
);

it("não confunde uma resposta incompleta com uma loja sem ofertas", async () => {
  await expect(
    listarOfertas(async () => ({ response: { flash_sale_list: null } })),
  ).rejects.toThrow("não trouxe");
});

it("preserva a falha de permissão mesmo com total zero", async () => {
  await expect(
    listarOfertas(async () => ({ error: "error_permission", response: { total_count: 0 } })),
  ).rejects.toThrow("permissão");
});

it("pagina o histórico sem exibir ofertas rejeitadas ou futuras", () => {
  const item = { ...ativa, type: 3, end_time: agora - 1 };
  const r = paginaFinalizadas(
    { response: { total_count: 4, flash_sale_list: [item, { ...item, status: 3 }, futura] } },
    0,
    3,
  );
  expect(r.proximo).toBe(3);
  expect(r.ofertas.map((o) => o.id)).toEqual(["7"]);
});
it("separa os estados sem repetir a mesma oferta ao encerrar", () => {
  const o = { id: "1", inicio: 1, fim: 10, produtos: 1 };
  const r = separarOfertas(
    [o, { ...o, id: "2", inicio: 10, fim: 12 }, { ...o, id: "3", inicio: 12, fim: 15 }],
    [o],
    10,
  );
  expect(r.Todos.map((i) => i.id)).toEqual(["3", "2"]);
  expect(r.Finalizadas).toEqual([o]);
  expect(r.Agendadas[0].id).toBe("3");
  expect(r["Em andamento"][0].id).toBe("2");
});
it("mostra falhas no histórico sem tratá-las como lista vazia", () => {
  expect(() => paginaFinalizadas({ error: "denied" }, 0, 20)).toThrow();
  expect(() =>
    paginaFinalizadas({ response: { total_count: 10, flash_sale_list: [] } }, 0, 20),
  ).toThrow();
});

it("retira de Todos no instante do fim mesmo com histórico em cache", () => {
  const o = { id: "42", inicio: 10, fim: 20, produtos: 1 };
  expect(separarOfertas([o], [], 19).Todos).toEqual([o]);
  expect(separarOfertas([o], [o], 20).Todos).toEqual([]);
  expect(separarOfertas([], [o], 21).Finalizadas).toEqual([o]);
});
