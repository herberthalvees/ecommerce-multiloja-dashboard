import { describe, expect, it } from "vitest";
import { destinoEntrada } from "./auth-entrada";

describe("abertura com sessão persistida", () => {
  it("vai direto ao dashboard quando já está conectado", async () => {
    expect(await destinoEntrada(async () => ({ data: { session: { user: { id: "usuario" } } }, error: null }))).toBe("/dashboard");
  });

  it("mostra login somente quando não há sessão", async () => {
    expect(await destinoEntrada(async () => ({ data: { session: null }, error: null }))).toBe("/auth");
  });

  it("não permite acesso quando a recuperação da sessão informa erro", async () => {
    expect(await destinoEntrada(async () => ({ data: { session: { user: { id: "usuario" } } }, error: new Error("Sessão inválida") }))).toBe("/auth");
  });

  it("aguarda a recuperação sem decidir antecipadamente pelo login", async () => {
    let concluir: ((value: { data: { session: { user: { id: string } } }; error: null }) => void) | undefined;
    let decidido = false;
    const consulta = new Promise<{ data: { session: { user: { id: string } } }; error: null }>((resolve) => { concluir = resolve; });
    const destino = destinoEntrada(() => consulta).then((value) => { decidido = true; return value; });
    await Promise.resolve();
    expect(decidido).toBe(false);
    if (!concluir) throw new Error("Consulta não iniciada");
    concluir({ data: { session: { user: { id: "usuario" } } }, error: null });
    expect(await destino).toBe("/dashboard");
  });

  it("consulta novamente após sair, sem guardar uma autorização antiga", async () => {
    const consultar = async () => ({ data: { session: null }, error: null });
    await destinoEntrada(async () => ({ data: { session: { user: { id: "usuario" } } }, error: null }));
    expect(await destinoEntrada(consultar)).toBe("/auth");
  });
});