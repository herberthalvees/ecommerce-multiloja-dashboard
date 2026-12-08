type ConsultaSessao = () => Promise<{
  data: { session: { user: unknown } | null };
  error: unknown;
}>;

/** Aguarda a sessão persistida/renovada antes de escolher a tela inicial. */
export async function destinoEntrada(consultarSessao: ConsultaSessao): Promise<"/dashboard" | "/auth"> {
  const { data, error } = await consultarSessao();
  return !error && data.session?.user ? "/dashboard" : "/auth";
}