import { timingSafeEqual } from "crypto";

export function checkCronSecret(request: Request): Response | null {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return new Response(
      JSON.stringify({ ok: false, erro: "CRON_SECRET nao configurado" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
  const url = new URL(request.url);
  const provided = url.searchParams.get("s");
  // Comparação em tempo constante: evita medir o tempo de resposta para
  // descobrir o segredo caractere por caractere (timing attack).
  const a = Buffer.from(provided ?? "");
  const b = Buffer.from(expected);
  const ok = a.length === b.length && timingSafeEqual(a, b);
  if (!ok) {
    return new Response(
      JSON.stringify({ ok: false, erro: "nao autorizado" }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
  }
  return null;
}