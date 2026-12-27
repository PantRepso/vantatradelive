import { TraderBot } from "./bot";
export { TraderBot };

const ROUTES = new Set(["GET /status", "POST /toggle", "POST /close", "POST /reset-paper"]);
const AUTH_WINDOW_MS = 5 * 60_000;
const AUTH_MAX_FAILURES = 8;
const authFailures = new Map<string, { count: number; until: number }>;
const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

// Pembatasan best-effort per IP/isolate. Aturan Cloudflare Rate Limiting tetap disarankan
// untuk perlindungan lintas isolate dan lintas lokasi edge.
function authKey(req: Request): string {
  return (req.headers.get("cf-connecting-ip") ?? "unknown").slice(0, 64);
}
function authLimited(req: Request, now = Date.now()): boolean {
  const key = authKey(req), entry = authFailures.get(key);
  if (!entry) return false;
  if (entry.until <= now) { authFailures.delete(key); return false; }
  return entry.count >= AUTH_MAX_FAILURES;
}
function noteAuthFailure(req: Request, now = Date.now()): number {
  const key = authKey(req), entry = authFailures.get(key);
  const next = !entry || entry.until <= now ? { count: 1, until: now + AUTH_WINDOW_MS } : { count: entry.count + 1, until: entry.until };
  authFailures.delete(key); authFailures.set(key, next);
  while (authFailures.size > 2_000) authFailures.delete(authFailures.keys().next().value!);
  return Math.max(1, Math.ceil((next.until - now) / 1000));
}
function clearAuthFailures(req: Request) { authFailures.delete(authKey(req)); }
function tooManyAuth(req: Request, requestId: string) {
  const seconds = Math.max(1, Math.ceil(((authFailures.get(authKey(req))?.until ?? Date.now() + 60_000) - Date.now()) / 1000));
  return Response.json({ error: "terlalu banyak percobaan kata sandi; coba lagi setelah jeda", requestId }, {
    status: 429, headers: { ...NO_STORE, "retry-after": String(seconds), "x-request-id": requestId },
  });
}

const fail = (error: string, status: number, requestId?: string) => Response.json(
  { error, ...(requestId ? { requestId } : {}) },
  { status, headers: { ...NO_STORE, ...(requestId ? { "x-request-id": requestId } : {}) } },
);

async function authorized(req: Request, secret: string): Promise<boolean> {
  const hash = async (v: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
  const [actual, expected] = await Promise.all([
    hash(req.headers.get("authorization") ?? ""),
    hash(`Bearer ${secret}`),
  ]);
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

function botStub(env: any) {
  if (!env?.BOT || typeof env.BOT.get !== "function" || typeof env.BOT.idFromName !== "function") {
    throw new Error("Binding Durable Object BOT tidak tersedia. Periksa wrangler.toml dan konfigurasi deploy.");
  }
  return env.BOT.get(env.BOT.idFromName("main"));
}

export default {
  async fetch(req: Request, env: any): Promise<Response> {
    const requestId = crypto.randomUUID();
    try {
      const url = new URL(req.url);
      if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);

      const action = url.pathname.slice(4);

      const secret: string | undefined = env?.DASHBOARD_PASSWORD;
      if (!secret || secret.length < 20) {
        return fail("DASHBOARD_PASSWORD belum diset atau kurang dari 20 karakter. Atur sebagai Secret di Cloudflare Workers > Settings > Variables and Secrets.", 503, requestId);
      }

      // Login hanya memvalidasi password. Tidak memanggil /status atau Durable Object,
      // sehingga kegagalan database/bot tidak lagi disalahartikan sebagai password salah.
      if (action === "/auth" && req.method === "POST") {
        if (authLimited(req)) return tooManyAuth(req, requestId);
        if (!(await authorized(req, secret))) {
          const retry = noteAuthFailure(req);
          return Response.json({ error: "kata sandi salah", requestId }, {
            status: 401, headers: { ...NO_STORE, "retry-after": String(retry), "x-request-id": requestId },
          });
        }
        clearAuthFailures(req);
        return Response.json({ ok: true }, { headers: { ...NO_STORE, "x-request-id": requestId } });
      }

      // Seluruh API khusus pemilik (developer): tidak ada mode tamu.
      if (authLimited(req)) return tooManyAuth(req, requestId);
      if (!(await authorized(req, secret))) { noteAuthFailure(req); return fail("kata sandi salah", 401, requestId); }
      clearAuthFailures(req);
      if (!ROUTES.has(`${req.method} ${action}`)) return fail("tidak ditemukan", 404, requestId);
      const res: Response = await botStub(env).fetch(`https://bot${action}${url.search}`, { method: req.method });
      return new Response(res.body, { status: res.status, headers: { ...NO_STORE, "content-type": "application/json" } });
    } catch (error) {
      console.error(`[VantaTrade] request ${requestId} failed`, error);
      return fail(`Server mengalami kesalahan internal. ID laporan: ${requestId}`, 500, requestId);
    }
  },

  /** Penjaga: hidupkan lagi alarm bila bot seharusnya berjalan. */
  async scheduled(_: unknown, env: any): Promise<void> {
    try {
      await botStub(env).fetch("https://bot/ensure");
    } catch (error) {
      console.error("[VantaTrade] scheduled ensure failed", error);
    }
  },
};
