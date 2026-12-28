// Notifikasi push (Web Push: RFC 8291 untuk enkripsi, RFC 8292 untuk VAPID). Tanpa pustaka tambahan dan gratis.
export interface Device { endpoint: string; p256dh: string; auth: string; origin: string; owner: string; guest?: boolean }
export interface Vapid { publicKey: string; privateJwk: JsonWebKey }
export interface Message { title: string; body: string; tag: string; at: number }
export interface TradeEvent { type: "open" | "close" | "sinyal"; symbol: string; mint: string; at: number; mcap: number; size: number; ret?: number; pnl?: number; note?: string }

export const MAX_DEVICES = 5;
export const MAX_GUEST_DEVICES = 5; // kecil: tiap perangkat menambah subrequest tiap notifikasi
const MAX_SINGLE = 3; // lebih dari ini diringkas: batas subrequest Workers gratis 50 per siklus
const TTL_SECONDS = 6 * 3600;
// Hanya layanan push resmi browser; alamat lain ditolak supaya server tidak bisa disuruh menghubungi sembarang host.
const HOSTS = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

const text = new TextEncoder();
export const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64 = (s: string) => new Uint8Array([...atob(s.replace(/-/g, "+").replace(/_/g, "/"))].map((c) => c.charCodeAt(0)));
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

export function parseDevice(body: any): Pick<Device, "endpoint" | "p256dh" | "auth"> | null {
  const endpoint = body?.endpoint, p256dh = body?.keys?.p256dh, auth = body?.keys?.auth;
  if (typeof endpoint !== "string" || endpoint.length > 1000 || typeof p256dh !== "string" || typeof auth !== "string") return null;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || !HOSTS.some((h) => url.hostname === h || url.hostname.endsWith("." + h))) return null;
    const key = unb64(p256dh);
    return key.length === 65 && key[0] === 4 && unb64(auth).length === 16 ? { endpoint, p256dh, auth } : null;
  } catch { return null; }
}

export async function newVapid(): Promise<Vapid> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  return {
    publicKey: b64(await crypto.subtle.exportKey("raw", pair.publicKey) as ArrayBuffer),
    privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey) as JsonWebKey,
  };
}

async function authorization(endpoint: string, vapid: Vapid, subject: string) {
  const part = (o: object) => b64(text.encode(JSON.stringify(o)));
  const input = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })}`;
  const key = await crypto.subtle.importKey("jwk", vapid.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text.encode(input));
  return `vapid t=${input}.${b64(signature)}, k=${vapid.publicKey}`;
}

async function hkdf(salt: BufferSource, ikm: BufferSource, info: BufferSource, bytes: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Isi pesan dienkripsi khusus untuk satu perangkat; layanan push tidak bisa membacanya. */
export async function encrypt(payload: string, p256dh: string, auth: string): Promise<Uint8Array> {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const theirs = unb64(p256dh);
  const mine = await crypto.subtle.generateKey(curve, true, ["deriveBits"]) as CryptoKeyPair;
  const minePublic = new Uint8Array(await crypto.subtle.exportKey("raw", mine.publicKey) as ArrayBuffer);
  const theirKey = await crypto.subtle.importKey("raw", theirs, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: theirKey } as any, mine.privateKey, 256));
  const ikm = await hkdf(unb64(auth), shared, join(text.encode("WebPush: info\0"), theirs, minePublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, text.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, text.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, join(text.encode(payload), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, minePublic.length]), minePublic, sealed);
}

/** Mengembalikan status HTTP dari layanan push. */
export async function send(device: Device, message: Message, vapid: Vapid): Promise<number> {
  const res = await fetch(device.endpoint, {
    method: "POST",
    headers: {
      authorization: await authorization(device.endpoint, vapid, device.origin),
      "content-encoding": "aes128gcm", "content-type": "application/octet-stream",
      ttl: String(TTL_SECONDS), urgency: "high", // high: HP tidak menunda pengiriman saat hemat daya
    },
    body: await encrypt(JSON.stringify(message), device.p256dh, device.auth) as BodyInit,
    signal: AbortSignal.timeout(8000),
  });
  return res.status;
}

const compact = (x: number) => (x > 0 ? "$" + new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(x) : "—");
const sign = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "");

export function messagesFor(events: TradeEvent[]): Message[] {
  if (events.length > MAX_SINGLE) {
    const closed = events.filter((e) => e.type === "close"), pnl = closed.reduce((a, e) => a + (e.pnl ?? 0), 0);
    const title = closed.length === events.length ? `${events.length} posisi ditutup` : `${events.length} posisi open/close`;
    const body = `${events.map((e) => e.symbol).join(", ").slice(0, 160)}${closed.length ? ` · total ${sign(pnl)}$${Math.abs(pnl).toFixed(2)}` : ""}`;
    return [{ title, body, tag: `ringkas:${events[0].at}`, at: events[0].at }];
  }
  return events.map((e) => {
    if (e.type === "sinyal") return { title: `${e.symbol} sinyal proyek MC ${compact(e.mcap)}`, body: ["Simulasi, tanpa modal", e.note].filter(Boolean).join(" · "), tag: `${e.mint}:${e.type}:${e.at}`, at: e.at };
    const title = `${e.symbol} ${e.type} posisi MC ${compact(e.mcap)}`;
    const body = e.type === "open"
      ? [`Modal $${e.size.toFixed(2)}`, e.note].filter(Boolean).join(" · ")
      : `${(e.ret ?? 0) >= 0 ? "Untung" : "Rugi"} ${sign(e.ret ?? 0)}${Math.abs((e.ret ?? 0) * 100).toFixed(1)}% (${sign(e.pnl ?? 0)}$${Math.abs(e.pnl ?? 0).toFixed(2)}) · ${e.note ?? ""}`;
    return { title, body, tag: `${e.mint}:${e.type}:${e.at}`, at: e.at };
  });
}
