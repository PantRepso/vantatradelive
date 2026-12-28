import { TraderBot } from "./bot";
import { isQuotaError, quotaResponse } from "./quota";
export { TraderBot };

const GET = new Set(["/status", "/history", "/signals", "/export", "/backup", "/push"]);
const POST = new Set(["/toggle", "/sell", "/reset-sim", "/start", "/watch", "/pause", "/panic", "/close", "/settings", "/restore", "/reset", "/ticket", "/push-on", "/push-off", "/push-test"]);
// Tamu (tanpa kata sandi): hanya melihat, dan mengatur notifikasi perangkatnya sendiri.
// Daftar izin, bukan daftar larangan: endpoint baru otomatis tertutup untuk tamu.
const GUEST = new Set(["GET /status", "GET /history", "GET /signals", "GET /push", "POST /ticket", "POST /push-on", "POST /push-off", "POST /push-test"]);
const MAX_BODY = 3_000_000;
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
      // Endpoint diagnostik tidak pernah mengembalikan secret atau nilai konfigurasi sensitif.
      if (action === "/health" && req.method === "GET") {
        const configured = typeof env?.DASHBOARD_PASSWORD === "string" && env.DASHBOARD_PASSWORD.length >= 20;
        const hasBot = !!env?.BOT && typeof env.BOT.get === "function" && typeof env.BOT.idFromName === "function";
        if (!configured || !hasBot) {
          return Response.json({ ok: false, worker: true, authConfigured: configured, botBinding: hasBot, requestId }, {
            status: 503, headers: { ...NO_STORE, "x-request-id": requestId },
          });
        }
        if (url.searchParams.get("deep") === "1") {
          const durable = await botStub(env).fetch("https://bot/health");
          const raw = await durable.text();
          let details: any = null;
          try { details = JSON.parse(raw); } catch { /* bukan JSON */ }
          // Tanpa kata sandi hanya ringkasan; pesan error dan metrik internal butuh autentikasi.
          // Jawaban tanpa "ok" bukan dari healthCheck versi ini: laporkan bentuknya (tanpa isi), jangan dianggap sehat.
          const valid = typeof details?.ok === "boolean";
          const d = valid ? details : { ok: false, failedStep: "durableResponse", response: {
            status: durable.status, type: durable.headers.get("content-type"), bytes: raw.length,
            keys: Object.keys(details ?? {}).slice(0, 8) } };
          const shown = (await authorized(req, env.DASHBOARD_PASSWORD)) ? d : { ok: d.ok, failedStep: d.failedStep, quota: d.quota, response: d.response };
          return Response.json({ ok: durable.ok && d.ok, worker: true, authConfigured: true, botBinding: true, durableObject: shown, requestId }, {
            status: durable.ok && valid ? 200 : 503, headers: { ...NO_STORE, "x-request-id": requestId },
          });
        }
        return Response.json({ ok: true, worker: true, authConfigured: true, botBinding: true,
          guestModeAvailable: env?.ALLOW_GUEST_MODE === "true", requestId }, {
          headers: { ...NO_STORE, "x-request-id": requestId },
        });
      }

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

      // Aliran live memakai tiket sekali pakai karena browser tidak bisa mengirim header pada WebSocket.
      if (action === "/stream" && req.method === "GET") {
        const origin = req.headers.get("origin");
        if (origin && new URL(origin).host !== url.host) return fail("asal tidak diizinkan", 403, requestId);
        // Tiket yang bentuknya salah ditolak di sini, tanpa memakai kuota Durable Object.
        if (!/^[0-9a-f-]{36}$/.test(url.searchParams.get("ticket") ?? "")) return fail("tiket tidak berlaku", 401, requestId);
        return await botStub(env).fetch(new Request(`https://bot/stream${url.search}`, req));
      }

      const guest = req.headers.get("authorization") === "Bearer guest";
      if (guest && env?.ALLOW_GUEST_MODE !== "true") return fail("mode tamu dinonaktifkan oleh pemilik dashboard", 403, requestId);
      if (!guest) {
        if (authLimited(req)) return tooManyAuth(req, requestId);
        if (!(await authorized(req, secret))) {
          noteAuthFailure(req);
          return fail("kata sandi salah", 401, requestId);
        }
        clearAuthFailures(req);
      }
      if (guest && !GUEST.has(`${req.method} ${action}`)) return fail("mode tamu hanya bisa melihat", 403, requestId);
      if (!((req.method === "GET" && GET.has(action)) || (req.method === "POST" && POST.has(action)))) {
        return fail("tidak ditemukan", 404, requestId);
      }

      let body: string | undefined;
      if (action === "/restore" || action === "/settings" || action.startsWith("/push-")) {
        const contentLength = Number(req.headers.get("content-length") ?? 0);
        if (contentLength > MAX_BODY) return fail("file terlalu besar", 413, requestId);
        body = await req.text();
        if (body.length > MAX_BODY) return fail("file terlalu besar", 413, requestId);
      }

      // Alamat dashboard dipakai sebagai identitas pengirim notifikasi (VAPID).
      // Untuk tamu, parameter disusun di sini saja supaya tidak bisa diisi dari luar.
      const query = action === "/push-on" ? `?origin=${encodeURIComponent(url.origin)}${guest ? "&guest=1" : ""}` : guest ? "" : url.search;
      const res: Response = await botStub(env).fetch(`https://bot${action}${query}`, { method: req.method, body });
      // Kuota habis diteruskan apa adanya agar dashboard menampilkan penyebab dan waktu pulihnya.
      if (res.status === 503 && ["quota", "recorder"].includes(((await res.clone().json().catch(() => ({}))) as any).code)) return res;
      if (res.status >= 500) {
        console.error(`[VantaTrade] Durable Object returned HTTP ${res.status}; request ${requestId}`);
        return fail(`Layanan dashboard gagal memproses permintaan (HTTP ${res.status}). ID laporan: ${requestId}`, 502, requestId);
      }
      const headers = new Headers(res.headers);
      for (const [key, value] of Object.entries(NO_STORE)) headers.set(key, value);
      headers.set("x-request-id", requestId);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    } catch (error) {
      // Error penuh dicatat di Worker Logs; browser hanya menerima ID korelasi, bukan stack/secret.
      console.error(`[VantaTrade] request ${requestId} failed`, error);
      if (isQuotaError(error)) return quotaResponse();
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
