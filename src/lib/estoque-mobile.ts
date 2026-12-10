export const ESTOQUE_MOBILE = "/estoque-mobile";
export const ESTOQUE_MOBILE_LOGIN = "/estoque-mobile/login";

/** Presentation boundary only; authorization remains in the existing auth/RLS checks. */
export function ehEstoqueMobile(pathname: string) {
  return pathname === ESTOQUE_MOBILE || pathname === ESTOQUE_MOBILE_LOGIN;
}

export function deveAtualizarAoConectar(reconectando: boolean, atualizadoEm: number | undefined, buscando: boolean, agora: number) {
  return reconectando || (!buscando && (!atualizadoEm || agora - atualizadoEm > 10_000));
}