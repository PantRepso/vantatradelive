// Penanganan kuota harian gratis Cloudflare. Kuota dihitung per akun dan direset pukul 00:00 UTC (07:00 WIB).
export const isQuotaError = (error: unknown) =>
  /exceeded allowed (rows read|rows written|duration)|exceeded .*free tier/i.test(String(error instanceof Error ? error.message : error));

export const quotaResetAt = (now = Date.now()) => (Math.floor(now / 86_400_000) + 1) * 86_400_000;

export function quotaResponse(now = Date.now()): Response {
  const resetAt = quotaResetAt(now);
  return Response.json({
    error: "Kuota gratis harian Cloudflare (Durable Object) habis. Data Anda tetap tersimpan dan bisa dibaca lagi setelah kuota direset pukul 07.00 WIB (00.00 UTC).",
    code: "quota", resetAt,
  }, { status: 503, headers: { "cache-control": "no-store", "retry-after": String(Math.ceil((resetAt - now) / 1000)) } });
}
