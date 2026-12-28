import { describe, it, expect, beforeEach, vi } from "vitest";
import { createRequire } from "node:module";
import { newBrain, learn, score, exitReason, netReturn, gate, mergeSettings, mintDice, DEFAULTS } from "../src/brain";
import { TraderBot } from "../src/bot";
import { tick, fresh, upgrade, equityOf } from "../src/engine";
import { resetFeeds, PumpStream } from "../src/feeds";
import { resetSafety } from "../src/safety";
import { initRecorder, exportPage, sampleNew } from "../src/recorder";
import { newModel, train, ready, approve, upgradeModel } from "../src/model";
import { computeStats, readiness } from "../src/stats";
import { newRadar, newWatch, observe, pickGuard, breakEven, weakness, AUTO } from "../src/guard";
import worker from "../src/index";

// Tes jalur lama: izinkan jalur lama memakai saldo (bawaan sekarang hanya jalur Hype).
DEFAULTS.hypeOnly = 0;

const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const MINT2 = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

/** API tiruan. `world` bisa diubah di tengah tes. */
function mockApis(world: { price: number; mints?: string[]; danger?: string[]; dexDown?: boolean; buys?: number; chg?: number }) {
  const calls: string[] = [];
  const fake = async (u: string, init?: any) => {
    calls.push(u);
    const mints = world.mints ?? [MINT];
    if (u.includes("tokens/multi")) return Response.json({ data: [{ attributes: { address: MINT, symbol: "TES", price_usd: String(world.price), fdv_usd: "100000" },
      relationships: { top_pools: { data: [{ id: "p" }] } } }], included: [{ id: "p", attributes: { reserve_in_usd: "20000" } }] });
    if (u.includes("geckoterminal")) return Response.json({ data: mints.map((m) => ({ relationships: { base_token: { data: { id: "solana_" + m } } } })) });
    if (u.includes("tokens/v1")) {
      if (world.dexDown) return new Response("", { status: 500 });
      return Response.json(mints.map((m, i) => ({ baseToken: { address: m, symbol: "TES" + i }, priceUsd: String(world.price), liquidity: { usd: 50000 }, marketCap: 200000, fdv: 400000, dexId: "pumpswap",
        txns: { m5: { buys: world.buys ?? 200, sells: 50 } }, volume: { m5: 30000 }, priceChange: { m5: world.chg ?? 20 }, pairCreatedAt: Date.now() - 600000 })));
    }
    if (u.includes("rugcheck")) {
      const bad = world.danger?.some((m) => u.includes(m));
      return Response.json({ risks: bad ? [{ level: "danger", name: "Contoh bahaya" }] : [], score_normalised: 5, lpLockedPct: 100 });
    }
    if (u.includes("search?query=")) return Response.json(u.split("query=")[1].split(",").map((id) => ({ id, usdPrice: world.price, mcap: 200000, liquidity: 50000, decimals: 6, holderCount: 500, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 15 } })));
    if (u.includes("swap/v1/quote")) return Response.json({ inputMint: new URL(u).searchParams.get("inputMint"), outputMint: "So11111111111111111111111111111111111111112", inAmount: "1000000", outAmount: "1000000", priceImpactPct: "0.01", routePlan: [{}] });
    if (u.includes("solana") && String(init?.body).includes("getMultipleAccounts")) return Response.json({ result: { value: [null] } });
    if (u.includes("solana")) return Response.json({ result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { info: { isInitialized: true, decimals: 6, mintAuthority: null, freezeAuthority: null } } } } } });
    return Response.json([]);
  };
  globalThis.fetch = fake as any;
  return calls;
}

function makeBot() {
  const kv = new Map<string, any>();
  let alarm: number | null = null;
  const bot = new TraderBot({ storage: {
    get: async (k: string) => structuredClone(kv.get(k)), put: async (k: string, v: any) => void kv.set(k, structuredClone(v)),
    setAlarm: async (t: number) => void (alarm = t), getAlarm: async () => alarm,
  } }, { DINI: "false" });
  const call = (path: string, body?: unknown) => bot.fetch(new Request("https://bot" + path, { method: body === undefined ? "GET" : "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { bot, kv, call, alarmAt: () => alarm };
}
const open = async () => true;

DEFAULTS.confirmSec = 0; DEFAULTS.minTrust = 0; // tes lama tidak menguji gerbang momentum

beforeEach(() => { resetFeeds({ pacing: false }); resetSafety(); });

describe("otak", () => {
  it("belajar dari rugi", () => { const b = newBrain(), f = [0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9], before = score(b, f); learn(b, f, -0.3); expect(score(b, f)).toBeLessThan(before); });
  it("aturan keluar", () => {
    expect(exitReason(0, -0.2, 0, 1)).toBe("stop loss"); expect(exitReason(0, 0.35, 0.35, 1)).toBe("take profit");
    expect(exitReason(3, 0.3, 0.8, 1)).toBe("trailing stop"); expect(exitReason(1, 0, 0, 61)).toBe("batas waktu");
    expect(exitReason(1, 0, 0, 61, 120)).toBeNull();
  });
  it("biaya dan gerbang", () => {
    expect(netReturn(1, 1, 50_000)).toBeLessThan(0);
    expect(netReturn(1, 1, 50_000, 500)).toBeLessThan(netReturn(1, 1, 50_000, 10));
    const good = { price: 1, ageMin: 10, liq: 40_000, mcap: 2e5, mcapSource: "DexScreener", buys: 100, sells: 40, vol5: 5000, chg5: 5 } as any;
    expect(gate(good)).toBeNull();
    expect(gate({ ...good, mcapSource: undefined })).toBe("marketcap tidak terverifikasi");
    expect(gate({ ...good, liq: 100 })).toBe("likuiditas kurang");
    expect(gate({ ...good, sells: 0 })).toMatch("honeypot");
    expect(gate({ ...good, chg5: -45 })).toBe("harga sedang anjlok");
    expect(gate({ ...good, mcap: NaN })).toBe("marketcap di luar rentang");
  });
  it("menolak pengaturan di luar batas", () => {
    expect(mergeSettings({ sizeUsd: 25 }).sizeUsd).toBe(25);
    expect(() => mergeSettings({ sizeUsd: 1e9 })).toThrow();
    expect(() => mergeSettings({ maxOpen: 2.5 })).toThrow();
    expect(() => mergeSettings({ minMcap: 5_000_000 })).toThrow();
  });
});

describe("siklus penuh", () => {
  it("beli, lalu jual saat harga naik", async () => {
    const world = { price: 0.001 };
    mockApis(world);
    const { bot, kv, call } = makeBot();
    await call("/settings", JSON.stringify({ confirmSec: 0 })); await call("/start", ""); await bot.alarm();
    expect(kv.get("s").open).toHaveLength(1);
    expect(kv.get("s").open[0]).toMatchObject({ entryMcap: 200_000, entryFdv: 400_000, entryMcapVerified: true, lastMcapVerified: true });
    world.price = 0.004; await bot.alarm();
    const s = kv.get("s");
    expect(s.open).toHaveLength(0); expect(s.closed[0].pnl).toBeGreaterThan(0); expect(s.cash).toBeGreaterThan(1000);
    expect(s.closed[0].entry).toBeGreaterThan(0); expect(s.closed[0].exitPrice).toBeGreaterThan(s.closed[0].entry);
    expect(s.equity.length).toBeGreaterThan(0);
  });

  it("tidak membeli saat dijeda", async () => {
    mockApis({ price: 0.001 });
    const s = fresh();
    await tick(s, async () => false);
    expect(s.open).toHaveLength(0);
    expect(s.scan[0]?.status).toBeDefined();
  });

  it("token berbahaya ditolak sekali saja dan tidak menghalangi token lain", async () => {
    const calls = mockApis({ price: 0.001, mints: [MINT, MINT2], danger: [MINT] });
    const s = fresh();
    await tick(s, open);
    expect(s.open.map((p) => p.mint)).toEqual([MINT2]);
    await tick(s, open); await tick(s, open);
    expect(calls.filter((u) => u.includes("rugcheck") && u.includes(MINT))).toHaveLength(1);
    expect(s.log.filter((l) => l.text.startsWith("Tolak"))).toHaveLength(1);
  });

  it("skor di bawah ambang tidak bisa lolos hanya karena diulang terus", async () => {
    mockApis({ price: 0.001, buys: 20, chg: -20 });
    const s = fresh();
    // Sebelum cek keamanan skornya masih mungkin lolos, sesudahnya tidak.
    s.cfg.threshold = 0.66; s.cfg.explore = 0;
    for (let i = 0; i < 30; i++) await tick(s, open);
    expect(s.open).toHaveLength(0);
    expect(s.scan[0].status).toBe("skor di bawah ambang");
    s.cfg.explore = 1;
    await tick(s, open);
    expect(s.open[0].explore).toBe(true);
    expect(mintDice(MINT)).toBeLessThan(1);
  });

  it("harga melonjak tidak wajar butuh konfirmasi kedua", async () => {
    const world = { price: 0.001 };
    mockApis(world);
    const s = fresh();
    await tick(s, open);
    world.price = 0.05;
    await tick(s, open, { fast: true });
    expect(s.open).toHaveLength(1);
    await tick(s, open, { fast: true });
    expect(s.open).toHaveLength(0);
  });

  it("jeda otomatis setelah rugi beruntun", async () => {
    const world = { price: 0.001 };
    mockApis(world);
    const s = fresh();
    s.cfg.lossStreak = 1;
    await tick(s, open);
    world.price = 0.0005;
    await tick(s, open, { fast: true });
    expect(s.open).toHaveLength(0);
    expect(s.pauseUntil).toBeGreaterThan(Date.now());
    expect(equityOf(s)).toBeLessThan(1000);
  });

  it("menutup satu posisi secara manual dan menyimpan pengaturan", async () => {
    mockApis({ price: 0.001 });
    const { bot, kv, call } = makeBot();
    expect((await call("/settings", { sizeUsd: 25 })).status).toBe(200);
    expect((await call("/settings", { sizeUsd: -1 })).status).toBe(400);
    await call("/settings", JSON.stringify({ confirmSec: 0 })); await call("/start", ""); await bot.alarm();
    expect(kv.get("s").open[0].size).toBe(25);
    expect((await call("/close?mint=tidak-ada", "")).status).toBe(404);
    expect((await call("/close?mint=" + MINT, "")).status).toBe(200);
    await bot.alarm();
    expect(kv.get("s").closed[0].reason).toBe("ditutup manual");
  });

  it("jual semua menutup posisi dan menjeda bot", async () => {
    mockApis({ price: 0.001 });
    const { bot, kv, call } = makeBot();
    await call("/settings", JSON.stringify({ confirmSec: 0 })); await call("/start", ""); await bot.alarm();
    await call("/panic", ""); await bot.alarm();
    expect(kv.get("s").open).toHaveLength(0);
    expect(kv.get("running")).toBe(false);
  });
});

describe("normalisasi state dan model lama", () => {
  it("memulihkan state parsial tanpa melempar error atau membuang riwayat yang valid", () => {
    const restored = upgrade({
      cash: 875,
      open: { tidak: "array" },
      shadow: null,
      closed: [{ symbol: "TES", mint: MINT, ret: 0.25, pnl: 2.5, exit: 0 }],
      log: "format-lama",
      brain: null,
      cfg: { sizeUsd: 25, maxOpen: "rusak" },
    });
    expect(restored.cash).toBe(875);
    expect(restored.open).toEqual([]);
    expect(restored.closed[0].symbol).toBe("TES");
    expect(restored.log[0].text).toBe("format-lama");
    expect(restored.brain.w).toHaveLength(7);
    expect(restored.cfg.sizeUsd).toBe(25);
    expect(restored.cfg.maxOpen).toBe(DEFAULTS.maxOpen);
  });

  it("memulihkan model lama/parsial dengan struktur default yang aman", () => {
    const md = upgradeModel({ n: "rusak", w: [1, 2], all: null });
    expect(md.w).toHaveLength(newModel().w.length);
    expect(md.g).toHaveLength(newModel().g.length);
    expect(md.n).toBe(0);
    expect(md.all).toEqual([0, 0]);
    expect(md.pick).toEqual([0, 0]);
  });
});

describe("akses", () => {
  const env = { DASHBOARD_PASSWORD: "x".repeat(24), BOT: { idFromName: () => 1, get: () => ({ fetch: async () => Response.json({ ok: true }) }) } };
  const req = (path: string, init?: RequestInit) => worker.fetch(new Request("https://x" + path, init), env);
  it("memvalidasi login tanpa memanggil Durable Object", async () => {
    let calls = 0;
    const isolatedEnv = { ...env, BOT: { idFromName: () => 1, get: () => ({ fetch: async () => { calls++; throw new Error("DO seharusnya tidak dipanggil saat login"); } }) } };
    const login = (password: string, ip = "198.51.100.21") => worker.fetch(new Request("https://x/api/auth", { method: "POST", headers: { authorization: "Bearer " + password, "cf-connecting-ip": ip } }), isolatedEnv);
    expect((await login("salah".padEnd(24, "!"))).status).toBe(401);
    const success = await login("x".repeat(24));
    expect(success.status).toBe(200);
    expect(await success.json()).toEqual({ ok: true });
    expect(calls).toBe(0);
  });
  it("membatasi percobaan kata sandi berulang per alamat IP", async () => {
    const ip = "198.51.100.77";
    const login = () => worker.fetch(new Request("https://x/api/auth", { method: "POST", headers: {
      authorization: "Bearer salah", "cf-connecting-ip": ip,
    } }), env);
    for (let i = 0; i < 8; i++) expect((await login()).status).toBe(401);
    const blocked = await login();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
  it("memberi health check dan ID laporan saat backend gagal", async () => {
    const health = await req("/api/health");
    expect(health.status).toBe(200);
    expect((await health.json() as any).botBinding).toBe(true);
    const brokenEnv = { ...env, BOT: { idFromName: () => 1, get: () => ({ fetch: async () => { throw new Error("simulated DO failure"); } }) } };
    const broken = await worker.fetch(new Request("https://x/api/status", { headers: { authorization: "Bearer " + "x".repeat(24) } }), brokenEnv);
    expect(broken.status).toBe(500);
    const payload = await broken.json() as any;
    expect(payload.requestId).toBeTruthy();
    expect(payload.error).toContain(payload.requestId);
  });
  it("butuh kata sandi yang benar", async () => {
    expect((await req("/api/status")).status).toBe(401);
    expect((await req("/api/status", { headers: { authorization: "Bearer " + "x".repeat(24) } })).status).toBe(200);
    expect((await worker.fetch(new Request("https://x/api/status"), {})).status).toBe(503);
  });
  it("menolak rute internal dan asal asing", async () => {
    expect((await req("/api/ensure", { headers: { authorization: "Bearer " + "x".repeat(24) } })).status).toBe(404);
    expect((await req("/api/stream?ticket=a", { headers: { origin: "https://jahat.example" } })).status).toBe(403);
  });
  it("menolak tiket live yang tidak dikenal", async () => {
    const { call } = makeBot();
    expect((await call("/stream?ticket=palsu")).status).toBe(401);
  });
  it("membatasi tiket koneksi tanpa membatalkan tiket aktif yang sudah ada", async () => {
    const { bot } = makeBot();
    for (let i = 0; i < 100; i++) expect((await bot.fetch(new Request("https://bot/ticket", { method: "POST" }))).status).toBe(200);
    expect((bot as any).tickets.size).toBe(100);
    expect((await bot.fetch(new Request("https://bot/ticket", { method: "POST" }))).status).toBe(429);
    expect((bot as any).tickets.size).toBe(100);
  });
});

describe("perekam, cadangan, dan model", () => {
  it("status tetap bisa dibaca saat inisialisasi SQLite gagal", async () => {
    const bot = new TraderBot({ storage: {
      sql: { exec: () => { throw new Error("database tidak tersedia"); } },
      get: async () => undefined,
      put: async () => undefined,
    } });
    const status = await bot.fetch(new Request("https://bot/status"));
    expect(status.status).toBe(200);
    expect((await status.json() as any).type).toBe("status");
    const health = await bot.fetch(new Request("https://bot/health"));
    expect(health.status).toBe(503);
    const healthBody = await health.json() as any;
    expect(healthBody.recorderProblem).toBe(true);
    expect(healthBody.failedStep).toBe("recorderSchema");
    expect(healthBody.checks.dashboardView.ok).toBe(true);
    expect((await bot.fetch(new Request("https://bot/export"))).status).toBe(503);
  });

  it("health check menunjukkan tahap spesifik dan pulih dari state lama yang bentuknya tidak lengkap", async () => {
    const kv = new Map<string, any>([["s", { cash: 900, open: { broken: true }, shadow: null, log: "legacy" }], ["m", { n: "broken" }]]);
    const sql = { exec: () => ({ toArray: () => [] }) };
    const bot = new TraderBot({ storage: {
      get: async (k: string) => structuredClone(kv.get(k)),
      put: async (k: string, v: any) => void kv.set(k, structuredClone(v)),
      sql,
    } });
    const health = await bot.fetch(new Request("https://bot/health"));
    const body = await health.json() as any;
    expect(health.status).toBe(200);
    expect(body.failedStep).toBeNull();
    expect(body.checks.stateUpgrade.ok).toBe(true);
    expect(body.checks.dashboardView.ok).toBe(true);
  });

  it("melabeli sampel, dan pindah ke GeckoTerminal saat DexScreener mati", async () => {
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
    const db = new DatabaseSync(":memory:");
    const sql = { exec: (q: string, ...a: any[]) => { const rows = db.prepare(q).all(...a); return { toArray: () => rows }; } };
    initRecorder(sql);
    mockApis({ price: 0.002, dexDown: true });
    const t0 = Date.now() - 61 * 60_000;
    db.prepare("INSERT INTO pending(mint,ts,price,f) VALUES(?,?,?,?)").run(MINT, t0, 0.001, "{}");
    const s = fresh();
    s.seen = [MINT];
    await tick(s, async () => false, { sql });
    expect(s.samples).toBe(1);
    expect((exportPage(sql, "") as any)[0].r60).toBeCloseTo(1);
  });

  it("model baru dianggap siap setelah terbukti", () => {
    const md = newModel(), good: any = { price: 1, liq: 40000, mcap: 2e5, buys: 200, sells: 40, vol5: 3e4, chg5: 25, ageMin: 20 }, bad = { ...good, buys: 30, sells: 200, chg5: -30 };
    expect(ready(md)).toBe(false);
    for (let i = 0; i < 1500; i++) { train(md, good, 0.5, true); train(md, bad, -0.5, true); }
    expect(approve(md, good)).toBe(true); expect(approve(md, bad)).toBe(false); expect(ready(md)).toBe(true);
  });

  it("menolak restore rusak, menerima backup sendiri dan backup versi lama", async () => {
    const { call } = makeBot();
    expect((await call("/restore", "{}")).status).toBe(400);
    const backup: any = await (await call("/backup")).json();
    expect((await call("/restore", backup)).status).toBe(200);
    expect((await call("/restore", { ...backup, s: { ...backup.s, cash: "banyak" } })).status).toBe(400);
    const old = { s: { brain: newBrain(), cash: 990, open: [], shadow: [], closed: [], watch: {}, seen: [], day: "", dayPnl: 0, log: ["lama"], lastTick: 0, errors: [] }, m: backup.m };
    expect((await call("/restore", old)).status).toBe(200);
    const s = upgrade(old.s);
    expect(s.cfg).toEqual(DEFAULTS); expect(s.log[0].text).toBe("lama");
  });

  it("menghitung metrik dan kesiapan", () => {
    const t = (pnl: number) => ({ pnl, ret: pnl / 10, openedAt: 0, closedAt: 60_000 });
    const s = computeStats([t(-2), t(5), t(-3)], 1000); // terbaru di depan
    expect(s.n).toBe(3); expect(s.pnl).toBeCloseTo(0); expect(s.maxDrawdown).toBeCloseTo(3); expect(s.profitFactor).toBeCloseTo(1);
    expect(readiness(s).ready).toBe(false);
  });
});

describe("ketahanan", () => {
  const QUOTA = "Exceeded allowed rows read in Durable Objects free tier.";
  const boom = async () => { throw new Error(QUOTA); };

  it("kuota habis: dijawab 503 yang jelas, diteruskan Worker, dan alarm dijadwalkan ulang", async () => {
    let alarm = 0;
    const bot = new TraderBot({ storage: { get: boom, put: boom, setAlarm: async (at: number) => void (alarm = at), getAlarm: async () => null } });
    const env = { DASHBOARD_PASSWORD: "x".repeat(24), BOT: { idFromName: () => 1, get: () => ({ fetch: (u: string, i?: RequestInit) => bot.fetch(new Request(u, i)) }) } };
    const res = await worker.fetch(new Request("https://x/api/status", { headers: { authorization: "Bearer " + "x".repeat(24) } }), env);
    expect(res.status).toBe(503);
    expect((await res.json() as any).code).toBe("quota");
    await expect(bot.alarm()).resolves.toBeUndefined();
    expect(alarm).toBeGreaterThan(Date.now() + 60_000);
  });

  it("perekam gagal tidak menghentikan pembelian", async () => {
    mockApis({ price: 0.001 });
    const s = fresh();
    await tick(s, open, { sql: { exec: () => { throw new Error(QUOTA); } } });
    expect(s.open).toHaveLength(1);
  });

  it("lebih dari 100 kandidat tidak melewati batas parameter SQL", () => {
    let max = 0;
    const sql = { exec: (_: string, ...a: any[]) => { max = Math.max(max, a.length); return { toArray: () => [] }; } };
    sampleNew(sql, Array.from({ length: 150 }, (_, i) => ({ mint: "m" + i, symbol: "T", price: 1, mcap: 20_000, mcapSource: "test" }) as any), 0, Date.now());
    expect(max).toBeLessThanOrEqual(100);
  });
});

describe("regresi audit", () => {
  it("batas waktu sambung tidak memutus aliran PumpPortal yang sudah terbuka", async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      globalThis.fetch = (async (_: string, init: RequestInit) => {
        signal = init.signal!;
        return { webSocket: { accept() {}, send() {}, addEventListener() {}, close() {} } };
      }) as any;
      const stream = new PumpStream();
      await stream.connect();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(signal!.aborted).toBe(false);
      expect(stream.connected).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("pool tanpa angka likuiditas tidak membuat posisi dijual", async () => {
    mockApis({ price: 0.001 });
    const s = fresh();
    await tick(s, open);
    const liq = s.open[0].liq;
    globalThis.fetch = (async (u: string, init?: any) => Response.json(u.includes("tokens/v1")
      ? [{ baseToken: { address: MINT, symbol: "TES" }, priceUsd: "0.001", dexId: "meteora" }] : [])) as any;
    await tick(s, open, { fast: true });
    expect(s.open).toHaveLength(1);
    expect(s.open[0].liq).toBe(liq);
  });

  it("statistik mencakup trade di luar 300 riwayat", () => {
    const t = { symbol: "T", mint: MINT, openedAt: 0, closedAt: 1, ret: 0.1, pnl: 1, exit: 0, reason: "x" };
    const s = upgrade({ closed: Array(300).fill(t), tally: { ...fresh().tally, n: 500, pnl: 500, wins: 500 } });
    expect(s.tally.n).toBe(500);
    expect(upgrade({ closed: [t, t] }).tally.pnl).toBe(2);
  });

  it("restore dengan model tidak lengkap dilengkapi", async () => {
    const { call, kv } = makeBot();
    const backup: any = await (await call("/backup")).json();
    expect((await call("/restore", { s: backup.s, m: { w: backup.m.w, g: backup.m.g } })).status).toBe(200);
    expect(kv.get("m").all).toEqual([0, 0]);
  });

  it("health mendalam tanpa kata sandi tidak membocorkan detail", async () => {
    const env = { DASHBOARD_PASSWORD: "x".repeat(24), BOT: { idFromName: () => 1, get: () => ({ fetch: async () => Response.json({ ok: true, failedStep: null, checks: { a: 1 } }) }) } };
    const ask = async (headers?: Record<string, string>) => (await (await worker.fetch(new Request("https://x/api/health?deep=1", { headers }), env)).json() as any).durableObject;
    expect((await ask()).checks).toBeUndefined();
    expect((await ask({ authorization: "Bearer " + "x".repeat(24) })).checks).toBeDefined();
  });
});

describe("penjaga profit", () => {
  const scalp = async (guard: number) => {
    const world = { price: 0.001, buys: 200 };
    mockApis(world);
    const s = fresh();
    s.cfg.guard = guard; s.cfg.explore = 0; s.cfg.threshold = 0.3;
    await tick(s, open);
    const step = async (price: number, buys = 200) => { world.price = price; world.buys = buys; await tick(s, async () => false, { fast: true }); };
    return { s, step };
  };

  it("untung yang belum sampai target dikunci sebelum jadi stop loss", async () => {
    const { s, step } = await scalp(2);
    await step(0.00124);                       // naik ~22%, target +30% belum tercapai
    expect(s.open).toHaveLength(1);
    await step(0.00108);                       // turun lagi
    expect(s.closed[0].reason).toBe("kunci profit");
    expect(s.closed[0].pnl).toBeGreaterThan(0);
    expect(s.brain.guards.map((g) => g.n)).toEqual([0, 0, 0, 0]); // belum semua varian selesai
    await step(0.0008);                        // bayangan tanpa penjaga kena stop loss
    expect(s.brain.guards.map((g) => g.n)).toEqual([1, 1, 1, 1]);
    const [off, , balanced] = s.brain.guards;
    expect(off.sum).toBeLessThan(0);
    expect(balanced.sum).toBeGreaterThan(0);
  });

  it("tanpa penjaga perilaku lama: ditahan sampai stop loss", async () => {
    const { s, step } = await scalp(0);
    await step(0.00124); await step(0.00108);
    expect(s.open).toHaveLength(1);
    await step(0.0008);
    expect(s.closed[0].reason).toBe("stop loss");
  });

  it("keluar saat penjual mendominasi walau batas kunci belum tersentuh", async () => {
    const { s, step } = await scalp(3);
    await step(0.00121);
    await step(0.00117, 20);                   // beli anjlok, penjual mendominasi
    await step(0.00117, 15);                   // masih jauh di atas batas kunci
    await step(0.00117, 15);
    expect(s.closed[0]?.reason).toBe("momentum melemah");
    expect(s.closed[0].pnl).toBeGreaterThan(0);
  });

  it("radar belajar dari apa yang terjadi sesudah sinyal", () => {
    const radar = newRadar(), w = newWatch(1, 50_000);
    const m = (price: number, buys: number): any => ({ price, buys, sells: 100, vol5: 1000, liq: 50_000 });
    const x = [1, 1, 0.5, 0.5, 0.5, 0];
    const before = weakness(radar, x);
    for (let i = 0; i < 40; i++) {
      const t = i * 100_000;
      w.pend = { t: t - 50_000, price: 1.2, x };   // sinyal tercatat di 1,2 lalu harga jatuh
      observe(w, radar, m(1, 20), t);
    }
    expect(weakness(radar, x)).toBeGreaterThan(before);
    expect(radar.n).toBe(40);
    expect(radar.w.every((v) => v >= 0 && v <= 4)).toBe(true);
  });

  it("mode otomatis menunggu cukup data lalu memilih yang terbaik", () => {
    const stat = (n: number, sum: number) => ({ n, sum, wins: 0 });
    expect(pickGuard(AUTO, [stat(5, 9), stat(5, 0), stat(5, 0), stat(5, 0)])).toBe(2);
    expect(pickGuard(AUTO, [stat(40, -2), stat(40, -1), stat(40, 0), stat(40, 3)])).toBe(3);
    expect(pickGuard(1, [])).toBe(1);
    expect(breakEven(50_000, 10)).toBeGreaterThan(0.02);
  });

  it("posisi dari versi lama tetap terbaca dan mendapat penjaga", () => {
    const old = { mint: MINT, symbol: "TES", entry: 0.001, last: 0.0011, liq: 50_000, peak: 0.2, openedAt: Date.now(), primary: 0, res: [null, null, null, null], f: [0, 0, 0, 0, 0, 0, 0] };
    const s = upgrade({ open: [old], shadow: [{ ...old, res: [0.3, null, null, null] }], brain: { w: [1, 1, 1, 1, 1, 1, 1] } });
    expect(s.open[0].guard).toBe(2);
    expect(s.open[0].gres).toEqual([null, null, null, null]);
    expect(s.shadow[0].gres).toEqual([0.3, 0.3, 0.3, 0.3]);
    expect(s.brain.radar.w).toHaveLength(6);
  });
});

describe("token tidak ikut di jawaban DexScreener", () => {
  const T0 = 1_800_000_000_000;
  async function run(gecko: "hidup" | "tidak ada" | "gagal") {
    globalThis.fetch = (async (u: string, init?: any) => {
      if (u.includes("tokens/multi")) {
        if (gecko === "gagal") return new Response("", { status: 500 });
        return Response.json(gecko === "tidak ada" ? { data: [] } : { data: [{ attributes: { address: MINT, symbol: "TES", price_usd: "0.0011", fdv_usd: "100000" }, relationships: { top_pools: { data: [{ id: "p" }] } } }], included: [{ id: "p", attributes: { reserve_in_usd: "40000" } }] });
      }
      return Response.json([]); // DexScreener dan Jupiter menjawab tanpa token ini
    }) as any;
    vi.useFakeTimers(); vi.setSystemTime(T0);
    const s = fresh();
    s.open.push({ guard: 0, gres: [null, null, null, null], watch: newWatch(0.001, 40_000), mint: MINT, symbol: "TES", openedAt: T0, entry: 0.00101, entryMid: 0.001, entryMcap: 1e5, lastMcap: 1e5, lastAt: T0, last: 0.001, liq: 40_000, peak: 0, f: Array(7).fill(0.5), p: 0.6, primary: 2, res: [null, null, null, null], miss: 0, explore: false, size: 10 });
    for (let i = 0; i < 70; i++) { vi.setSystemTime(T0 + i * 3000); await tick(s, async () => false, { fast: true }); }
    vi.useRealTimers();
    return s;
  }
  it("tidak dijual rugi 100% bila sumber lain masih melihat harganya", async () => {
    const s = await run("hidup");
    expect(s.closed).toHaveLength(0); expect(s.open[0].last).toBe(0.0011);
  });
  it("tidak dijual bila sumber cadangan gagal menjawab", async () => { expect((await run("gagal")).closed).toHaveLength(0); });
  it("tetap dianggap rug bila semua sumber tidak mengenalnya", async () => {
    expect((await run("tidak ada")).closed[0].reason).toMatch("data hilang");
  });
});

it("PnL hari ini kembali nol setelah ganti hari walau bot dijeda", async () => {
  const { kv, call } = makeBot();
  kv.set("s", { ...fresh(), day: "2000-01-01", dayPnl: 12 });
  expect(((await (await call("/status")).json()) as any).dayPnl).toBe(0);
});
