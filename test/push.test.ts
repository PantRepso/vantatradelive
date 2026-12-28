import { describe, it, expect, vi } from "vitest";
// Dekripsi memakai crypto bawaan Node, implementasi yang terpisah dari kode yang diuji.
import { createECDH, createDecipheriv, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { TraderBot } from "../src/bot";
import worker from "../src/index";
import { fresh } from "../src/engine";
import { resetFeeds } from "../src/feeds";
import { parseDevice, messagesFor, TradeEvent } from "../src/push";
import { newWatch } from "../src/guard";
import { PRICE } from "../src/feeds";
PRICE.holdSameMs = 0; // tes lama memakai satu sumber; jeda konfirmasi diuji di price.test.ts

const PASSWORD = "k".repeat(24);
const url64 = (b: Buffer) => b.toString("base64url");

function phone(endpoint = "https://fcm.googleapis.com/fcm/send/abc") {
  const ecdh = createECDH("prime256v1"); ecdh.generateKeys();
  const auth = randomBytes(16);
  const subscription = { endpoint, keys: { p256dh: url64(ecdh.getPublicKey()), auth: url64(auth) } };
  const open = (body: Uint8Array) => {
    const b = Buffer.from(body), salt = b.subarray(0, 16), sender = b.subarray(21, 21 + b[20]), sealed = b.subarray(21 + b[20]);
    const derive = (s: Buffer, ikm: Buffer, info: Buffer, n: number) => Buffer.from(hkdfSync("sha256", ikm, s, info, n));
    const ikm = derive(auth, ecdh.computeSecret(sender), Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), sender]), 32);
    const d = createDecipheriv("aes-128-gcm", derive(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), derive(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12));
    d.setAuthTag(sealed.subarray(-16));
    const plain = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]);
    expect(plain.at(-1)).toBe(2);
    return JSON.parse(plain.subarray(0, -1).toString());
  };
  return { subscription, open };
}

function setup(password = PASSWORD) {
  const kv = new Map<string, any>(), env = { DASHBOARD_PASSWORD: password };
  const storage = { get: async (k: string) => structuredClone(kv.get(k)), put: async (k: string, v: any) => { kv.set(k, structuredClone(v)); }, setAlarm: async () => {}, getAlarm: async () => null };
  const bot = new TraderBot({ storage }, env);
  const call = (path: string, body?: unknown) => bot.fetch(new Request("https://bot" + path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }));
  return { bot, kv, env, call };
}
function capture(status = 201) {
  const sent: { url: string; headers: any; body: Uint8Array }[] = [];
  globalThis.fetch = (async (u: any, o: any) => {
    if (String(u).startsWith("https://fcm.googleapis.com")) { sent.push({ url: String(u), headers: o.headers, body: o.body }); return new Response("", { status }); }
    return Response.json([]);
  }) as any;
  return sent;
}
const event = (over: Partial<TradeEvent> = {}): TradeEvent => ({ type: "open", symbol: "WIF", mint: "m1", at: 1, mcap: 120_000, size: 10, note: "skor 66", ...over });

describe("notifikasi push", () => {
  it("judul berisi nama koin, open/close, dan MC", () => {
    expect(messagesFor([event()])[0]).toMatchObject({ title: "WIF open posisi MC $120K", body: "Modal $10.00 · skor 66" });
    expect(messagesFor([event({ type: "close", mcap: 99_000, ret: -0.15, pnl: -1.5, note: "stop loss" })])[0])
      .toMatchObject({ title: "WIF close posisi MC $99K", body: "Rugi −15.0% (−$1.50) · stop loss" });
  });

  it("banyak penutupan sekaligus diringkas jadi satu", () => {
    const m = messagesFor(Array.from({ length: 8 }, (_, i) => event({ type: "close", symbol: "T" + i, pnl: 1 })));
    expect(m).toHaveLength(1); expect(m[0].title).toBe("8 posisi ditutup"); expect(m[0].body).toContain("total +$8.00");
  });

  it("hanya menerima alamat layanan push resmi", () => {
    const good = phone().subscription;
    expect(parseDevice(good)).not.toBeNull();
    for (const endpoint of ["http://fcm.googleapis.com/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/x", "bukan-url"]) expect(parseDevice({ ...good, endpoint })).toBeNull();
    expect(parseDevice({ ...good, keys: { ...good.keys, auth: "AAAA" } })).toBeNull();
  });

  it("tes terkirim, terenkripsi untuk perangkat itu, dan ditandatangani VAPID", async () => {
    const sent = capture(), { call } = setup(), p = phone();
    const { key } = (await (await call("/push")).json()) as any;
    expect((await call("/push-on?origin=https://app.example", p.subscription)).status).toBe(200);
    expect((await call("/push-test", p.subscription)).status).toBe(200);
    expect(p.open(sent[0].body).title).toBe("TES open posisi MC $120K");
    expect(sent[0].headers).toMatchObject({ "content-encoding": "aes128gcm", urgency: "high" });
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(sent[0].headers.authorization)!;
    expect(k).toBe(key);
    const [h, c, sig] = jwt.split("."), raw = Buffer.from(k, "base64url");
    const publicKey = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: url64(raw.subarray(1, 33)), y: url64(raw.subarray(33)) } });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://app.example" });
  });

  it("posisi yang ditutup bot mengirim notifikasi close", async () => {
    resetFeeds({ pacing: false });
    const sent = capture(), { bot, kv, call } = setup(), p = phone(), now = Date.now();
    const s = fresh();
    s.open.push({ guard: 0, gres: [null, null, null, null], watch: newWatch(0.001, 40_000), mint: "Mint1", symbol: "BONK", openedAt: now, entry: 0.001, entryMid: 0.001, entryMcap: 1e5, lastMcap: 99_000, lastAt: now, last: 0.001, liq: 40_000, peak: 0, f: Array(7).fill(0.5), p: 0.6, primary: 2, res: [null, null, null, null], miss: 0, explore: false, size: 10, closeReq: true });
    kv.set("s", s);
    await call("/push-on?origin=https://app.example", p.subscription);
    const pushFetch = globalThis.fetch;
    globalThis.fetch = (async (u: any, o: any) => String(u).includes("tokens/v1")
      ? Response.json([{ baseToken: { address: "Mint1", symbol: "BONK" }, priceUsd: "0.0012", marketCap: 120_000, liquidity: { usd: 40_000 } }])
      : pushFetch(u, o)) as any;
    await bot.alarm(); await (bot as any).sending;
    expect(sent).toHaveLength(1);
    expect(p.open(sent[0].body)).toMatchObject({ title: "BONK close posisi MC $120K" });
  });

  it("perangkat yang sudah tidak berlaku (410) dihapus", async () => {
    capture(410); const { kv, call } = setup(), p = phone();
    await call("/push-on", p.subscription); await call("/push-test", p.subscription);
    expect(kv.get("push")).toHaveLength(0);
  });

  it("kata sandi diganti: perangkat lama tidak menerima apa pun", async () => {
    const sent = capture(), { bot, env, call } = setup(), p = phone();
    await call("/push-on", p.subscription);
    env.DASHBOARD_PASSWORD = "z".repeat(24);
    (bot as any).notify([event()]); await (bot as any).sending;
    expect(sent).toHaveLength(0);
  });

  it("mode tamu dinonaktifkan secara default", async () => {
    const stub = { fetch: vi.fn(async () => Response.json({ ok: true })) };
    const env = { DASHBOARD_PASSWORD: PASSWORD, BOT: { idFromName: () => 1, get: () => stub }, ASSETS: {} };
    const health = await worker.fetch(new Request("https://x/api/health"), env);
    expect((await health.json() as any).guestModeAvailable).toBe(false);
    const guest = await worker.fetch(new Request("https://x/api/status", { headers: { authorization: "Bearer guest" } }), env);
    expect(guest.status).toBe(403);
    expect(stub.fetch).not.toHaveBeenCalled();
  });

  it("tamu hanya boleh melihat dan mengatur notifikasi", async () => {
    const seen: string[] = [];
    const stub = { fetch: vi.fn(async (u: string) => { seen.push(u); return Response.json({ ok: true }); }) };
    const env = { DASHBOARD_PASSWORD: PASSWORD, ALLOW_GUEST_MODE: "true", BOT: { idFromName: () => 1, get: () => stub }, ASSETS: {} };
    const as = (method: string, path: string) => worker.fetch(new Request("https://x/api" + path, { method, headers: { authorization: "Bearer guest" }, ...(method === "POST" ? { body: "{}" } : {}) }), env);
    for (const path of ["/start", "/pause", "/panic", "/close", "/settings", "/restore", "/reset", "/auth"]) expect((await as("POST", path)).status).toBeGreaterThanOrEqual(401);
    for (const path of ["/export", "/backup"]) expect((await as("GET", path)).status).toBe(403);
    expect(seen).toHaveLength(0);
    expect((await as("GET", "/status?guest=0")).status).toBe(200);
    expect((await as("POST", "/push-on?guest=0")).status).toBe(200);
    expect(seen).toEqual(["https://bot/status", "https://bot/push-on?origin=https%3A%2F%2Fx&guest=1"]);
  });

  it("tamu tidak bisa menggeser perangkat pemilik", async () => {
    const { kv, call } = setup(), at = (n: string) => phone("https://fcm.googleapis.com/fcm/send/" + n).subscription;
    const owner = at("pemilik");
    await call("/push-on", owner);
    for (let n = 0; n < 9; n++) await call("/push-on?guest=1", at("tamu" + n));
    await call("/push-on?guest=1", owner);
    const list = kv.get("push") as any[];
    expect(list.filter((d) => !d.guest).map((d) => d.endpoint)).toEqual([owner.endpoint]);
    expect(list.filter((d) => d.guest)).toHaveLength(5);
  });

  it("endpoint notifikasi butuh kata sandi", async () => {
    const stub = { fetch: vi.fn(async () => Response.json({ ok: true })) };
    const env = { DASHBOARD_PASSWORD: PASSWORD, BOT: { idFromName: () => 1, get: () => stub }, ASSETS: {} };
    for (const path of ["/api/push-on", "/api/push-test"]) expect((await worker.fetch(new Request("https://x" + path, { method: "POST", body: "{}" }), env)).status).toBe(401);
    expect(stub.fetch).not.toHaveBeenCalled();
  });
});
