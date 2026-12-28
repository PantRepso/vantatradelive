import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "node:module";
import { TraderBot } from "../src/bot";
import { tick, fresh, upgrade, equityOf, type State } from "../src/engine";
import { resetFeeds } from "../src/feeds";
import { resetSafety } from "../src/safety";
import { resetLanes, judgeTrades, canUseCapital, traderSignal } from "../src/lanes";
import { initRecorder, sampleNew, duePending, labelPending, exportPage, countSamples, LANE_CAP } from "../src/recorder";
import { netReturn, DEFAULTS } from "../src/brain";
import { PRICE } from "../src/feeds";

// Tes jalur lama: izinkan jalur lama memakai saldo (bawaan sekarang hanya jalur Hype).
DEFAULTS.hypeOnly = 0;
DEFAULTS.confirmSec = 0; DEFAULTS.minTrust = 0;
PRICE.holdSameMs = 0; // tes lama memakai satu sumber; jeda konfirmasi diuji di price.test.ts

const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const HOUR = 3_600_000;
const T0 = 1_800_000_000_000;
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const walletAddress = (id: number) => {
  let n = (1n << 248n) + BigInt(id), out = "";
  while (n > 0n) { out = BASE58[Number(n % 58n)] + out; n /= 58n; }
  return out;
};

interface World { price: number; vol5: number; vol1h: number; ageH: number; buys: number; bigBuy: number; bigSell: number; tradesDown?: boolean }
const calm = (): World => ({ price: 0.001, vol5: 5_000, vol1h: 60_000, ageH: 48, buys: 200, bigBuy: 3000, bigSell: 800 });

function mock(w: World) {
  const calls: string[] = [];
  globalThis.fetch = (async (u: string, init?: any) => {
    calls.push(u);
    if (u.includes("/trades")) {
      if (w.tradesDown) return new Response("", { status: 500 });
      const t = (kind: string, usd: number, i: number) => ({ attributes: { kind, volume_in_usd: String(usd), tx_from_address: walletAddress(i + 1), block_timestamp: new Date(Date.now() - 60_000).toISOString() } });
      return Response.json({ data: [...Array.from({ length: 12 }, (_, i) => t("buy", 20, i)), t("buy", w.bigBuy * 0.55, 99), t("buy", w.bigBuy * 0.45, 101), t("sell", w.bigSell, 100)] });
    }
    if (u.includes("tokens/v1")) return Response.json([{ baseToken: { address: MINT, symbol: "LAMA" }, pairAddress: "pool1", priceUsd: String(w.price), liquidity: { usd: 50_000 }, marketCap: 200_000, dexId: "pumpswap",
      txns: { m5: { buys: w.buys, sells: 50 } }, volume: { m5: w.vol5, h1: w.vol1h }, priceChange: { m5: 5, h1: 12 }, pairCreatedAt: Date.now() - w.ageH * HOUR }]);
    if (u.includes("rugcheck")) return Response.json({ risks: [], score_normalised: 5, lpLockedPct: 100 });
    if (u.includes("search?query=")) return Response.json([{ id: MINT, usdPrice: w.price, mcap: 200000, liquidity: 50000, decimals: 6, holderCount: 500, organicScore: 65, stats5m: { numTraders: 100, numOrganicBuyers: 25, buyOrganicVolume: 12_000, sellOrganicVolume: 2_000 }, stats1h: { numTraders: 300 }, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 15 } }]);
    if (u.includes("swap/v1/quote")) return Response.json({ inputMint: MINT, outputMint: "So11111111111111111111111111111111111111112", inAmount: "1000000", outAmount: "1000000", priceImpactPct: "0.01", routePlan: [{ swapInfo: { ammKey: "pool" }, percent: 100 }] });
    if (u.includes("swap/v2/order")) return Response.json({ inputMint: MINT, outputMint: "So11111111111111111111111111111111111111112", inAmount: "1000000", outAmount: "1000000", priceImpact: 1, routePlan: [{ swapInfo: { ammKey: "pool" }, percent: 100 }] });
    if (u.includes("geckoterminal")) return Response.json({ data: [] });
    if (u.includes("solana") && String(init?.body).includes("getMultipleAccounts")) return Response.json({ result: { value: [null] } });
    if (u.includes("solana")) return Response.json({ result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { info: { isInitialized: true, decimals: 6, mintAuthority: null, freezeAuthority: null, extensions: [] } } } } } });
    return Response.json([]);
  }) as any;
  return calls;
}

/** Jalankan 65 menit tenang (membangun riwayat harga), lalu lonjakan dan tembus puncak. */
async function breakout(s: State, w: World, allow = async () => true) {
  for (let i = 0; i <= 65; i++) { vi.setSystemTime(T0 + i * 60_000); await tick(s, allow); }
  Object.assign(w, { price: w.price * 1.1, vol5: 30_000 });
  vi.setSystemTime(T0 + 66 * 60_000);
  await tick(s, allow);
}
const bangkitState = () => { const s = fresh(); s.bwatch = { [MINT]: T0 }; s.cfg.explore = 0; return s; };
const open = async () => true;

function sqlite() {
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const sql = { exec: (q: string, ...a: any[]) => { const rows = db.prepare(q).all(...a); return { toArray: () => rows }; } };
  return { db, sql };
}
const count = (db: any, where: string) => db.prepare(`SELECT COUNT(*) c FROM ${where}`).get().c as number;

beforeEach(() => { resetFeeds({ pacing: false }); resetSafety(); resetLanes(); vi.useFakeTimers(); vi.setSystemTime(T0); });
afterEach(() => vi.useRealTimers());

describe("jalur Kebangkitan", () => {
  it("sinyal bayangan tidak mengubah saldo, dan hasilnya tercatat terpisah", async () => {
    const w = calm();
    mock(w);
    const s = bangkitState();
    await breakout(s, w);
    expect(s.signals).toHaveLength(1);
    expect(s.open).toHaveLength(0);
    expect(s.shadow).toHaveLength(0);
    const brain = structuredClone(s.brain);
    w.price *= 1.4;
    vi.setSystemTime(T0 + 67 * 60_000);
    await tick(s, open);
    expect(s.signals).toHaveLength(0);
    expect(s.signalsDone[0].reason).toBe("take profit");
    expect(s.bstat.n).toBe(1);
    expect(s.bbrain.trades).toBe(1);
    expect(s.brain.w).toEqual(brain.w);
    expect(s.cash).toBe(1000);
    expect(equityOf(s)).toBe(1000);
    expect(s.closed).toHaveLength(0);
    expect(Object.keys(s.srcStats)[0]).toMatch("bangkit (bayangan)|");
  });

  it("tanpa data transaksi tidak ada sinyal", async () => {
    const w = { ...calm(), tradesDown: true };
    mock(w);
    const s = bangkitState();
    await breakout(s, w);
    expect(s.signals).toHaveLength(0);
    expect(s.funnel.bangkit.r["data transaksi tidak tersedia"]).toBe(1);
  });

  it("jual besar lebih banyak dari beli besar ditolak", async () => {
    const w = { ...calm(), bigBuy: 600, bigSell: 5000 };
    mock(w);
    const s = bangkitState();
    await breakout(s, w);
    expect(s.signals).toHaveLength(0);
  });

  it("modal hanya dipakai bila diaktifkan dan terbukti; token dipegang tidak dibeli jalur lain", async () => {
    const w = { ...calm(), ageH: 10 }; // memenuhi umur kedua jalur
    mock(w);
    const s = bangkitState();
    s.cfg.bangkitModal = 1; s.cfg.threshold = 0.3;
    s.bstat = { n: 100, wins: 60, sum: 3 };
    s.watch = { [MINT]: T0 };
    for (let i = 0; i <= 65; i++) { vi.setSystemTime(T0 + i * 60_000); await tick(s, open); if (i === 0) { expect(s.open[0]?.lane).toBe("baru"); s.open = []; s.cash = 1000; s.seen = []; s.cfg.laneBaru = 0; } }
    Object.assign(w, { price: 0.0011, vol5: 30_000 });
    s.cfg.laneBaru = 1; s.watch = { [MINT]: Date.now() };
    vi.setSystemTime(T0 + 66 * 60_000);
    await tick(s, open);
    expect(s.open.map((p) => p.lane)).toEqual(["bangkit"]);
    expect(s.cash).toBe(1000 - s.cfg.sizeUsd);
    vi.setSystemTime(T0 + 67 * 60_000);
    w.price = 0.0016;
    await tick(s, open, { fast: true });
    expect(s.open).toHaveLength(0);
    expect(s.closed[0]).toMatchObject({ lane: "bangkit", reason: "take profit" });
    expect(s.shadow).toHaveLength(0);
    expect(s.brain.trades).toBe(0);
  });

  it("posisi Koin Baru tidak mendapat sinyal Kebangkitan untuk token yang sama", async () => {
    const w = calm();
    mock(w);
    const s = bangkitState();
    s.open.push({ guard: 0, gres: [null, null, null, null], watch: { top: { price: 0.001, vol: 0, ratio: 0, liq: 50000 }, hist: [], x: [0, 0, 0, 0, 0, 0], wk: 0, strikes: [0, 0, 0, 0] }, mint: MINT, symbol: "LAMA", openedAt: T0 + 20 * 60_000,
      entry: 0.001, entryMid: 0.001, entryMcap: 2e5, lastMcap: 2e5, lastAt: T0, last: 0.001, liq: 50_000, peak: 0, f: Array(7).fill(0.5), p: 0.6, primary: 2, res: [null, null, null, null], miss: 0, explore: false, size: 10 });
    s.cfg.maxHoldMin = 1440;
    await breakout(s, w);
    expect(s.signals).toHaveLength(0);
  });

  it("sakelar mati: tidak ada yang dipantau atau disinyalkan", async () => {
    const w = calm();
    mock(w);
    const s = bangkitState();
    s.cfg.laneBangkit = 0;
    await breakout(s, w);
    expect(s.signals).toHaveLength(0);
    expect(s.bwatch).toEqual({});
  });

  it("menilai transaksi", () => {
    const t = (kind: string, usd: number, from?: number, ago = 1) => ({ attributes: { kind, volume_in_usd: String(usd), tx_from_address: from === undefined ? undefined : walletAddress(from), block_timestamp: new Date(T0 - ago * 60_000).toISOString() } });
    expect(judgeTrades([t("buy", 900, 1), t("sell", 600, 2)], T0).why).toBe("alamat wallet pembeli unik kurang dari 10");
    expect(judgeTrades([t("buy", 900), t("sell", 600, 2)], T0)).toMatchObject({ why: "alamat wallet pembeli tidak tersedia", wallets: null });
    const manyBuyers = Array.from({ length: 10 }, (_, i) => t("buy", 100, i + 1));
    expect(judgeTrades([...manyBuyers, t("buy", 900, 11), t("buy", 900, 13), t("sell", 600, 12)], T0)).toMatchObject({ why: null, bigBuyWallets: 2 });
    expect(judgeTrades([...manyBuyers, t("buy", 900, 11), t("sell", 600, 12)], T0).why).toBe("transaksi beli besar berasal dari kurang dari 2 wallet");
    expect(judgeTrades([t("buy", 900, 13, 60)], T0).bigBuy).toBe(0);
    expect(judgeTrades([...manyBuyers, t("buy", 100, undefined), t("buy", 100, undefined), t("buy", 100, undefined)], T0).why).toBe("cakupan alamat wallet pembeli kurang dari 80%");
    expect(judgeTrades([t("buy", 900, 14, -1)], T0).validBuyRows).toBe(0);
    expect(traderSignal({ stats5m: { numTraders: 20 }, stats1h: { numTraders: 100 } })).toBe("Organic Score belum tersedia");
    expect(traderSignal({ organicScore: 20, stats5m: { numTraders: 20 }, stats1h: { numTraders: 100 } })).toBe("aktivitas organik terlalu rendah");
    expect(traderSignal({ organicScore: 80, stats5m: { numTraders: 20 }, stats1h: { numTraders: 100 } })).toBe("statistik pembeli organik belum tersedia");
    expect(traderSignal({ organicScore: 80, stats5m: { numTraders: 30, numOrganicBuyers: 10, buyOrganicVolume: 100, sellOrganicVolume: 20 }, stats1h: { numTraders: 100 } })).toBeNull();
    expect(traderSignal({ organicScore: 80, stats5m: { numTraders: 20, numOrganicBuyers: 10, buyOrganicVolume: 10, sellOrganicVolume: 20 }, stats1h: { numTraders: 100 } })).toBe("volume beli organik tidak mengungguli jual organik");
    expect(canUseCapital({ n: 99, wins: 99, sum: 9 })).toBe(false);
    expect(canUseCapital({ n: 100, wins: 40, sum: -1 })).toBe(false);
    expect(canUseCapital({ n: 100, wins: 20, sum: 8 })).toBe(false);
    expect(canUseCapital({ n: 100, wins: 60, sum: 3 })).toBe(true);
  });
});

describe("mode pesimis", () => {
  it("memotong hasil di sisi beli dan jual", () => {
    expect(netReturn(1, 1.2, 50_000, 10, 0.02)).toBeLessThan(netReturn(1, 1.2, 50_000, 10) - 0.02);
  });
  it("posisi baru menyimpan slippage tambahan", async () => {
    mock({ ...calm(), ageH: 0.2, vol5: 30_000 });
    const a = fresh(), b = fresh();
    b.cfg.extraSlip = 3;
    a.watch = { [MINT]: T0 }; b.watch = { [MINT]: T0 };
    await tick(a, open); resetSafety(); await tick(b, open);
    expect(b.open[0].extra).toBeCloseTo(0.03);
    expect(b.open[0].entry).toBeGreaterThan(a.open[0].entry);
  });
});

describe("migrasi dan gudang sampel dua jalur", () => {
  it("state v2.2 tetap utuh dan mendapat nilai bawaan", () => {
    const old: any = fresh();
    for (const k of ["bwatch", "bscan", "bbrain", "bstat", "signals", "signalsDone", "cool", "src", "bsrc", "srcStats", "funnel"]) delete old[k];
    old.cash = 812; old.samples = 15_000; old.cfg = { sizeUsd: 25 }; old.rej = { [MINT]: { until: T0 + HOUR, why: "x" } };
    const s = upgrade(old);
    expect(s.cash).toBe(812);
    expect(s.samples).toBe(15_000);
    expect(s.cfg).toEqual({ ...DEFAULTS, sizeUsd: 25 });
    expect(s.signals).toEqual([]);
    expect(s.bstat).toEqual({ n: 0, wins: 0, sum: 0 });
    expect(upgrade(structuredClone(s))).toEqual(s);
  });

  it("data pending legacy tidak dilatih ulang setelah arti MC dipisahkan dari FDV", () => {
    const { db, sql } = sqlite();
    db.exec("CREATE TABLE pending(mint TEXT PRIMARY KEY, ts INTEGER, price REAL, f TEXT, r5 REAL, r15 REAL) WITHOUT ROWID");
    db.exec("CREATE TABLE samples(mint TEXT PRIMARY KEY, ts INTEGER, f TEXT, r5 REAL, r15 REAL, r60 REAL) WITHOUT ROWID");
    db.prepare("INSERT INTO pending VALUES(?,?,?,?,?,?)").run(MINT, T0 - 61 * 60_000, 1, JSON.stringify({ mcap: 400_000, fdv: 400_000 }), null, null);
    db.prepare("INSERT INTO samples VALUES(?,?,?,?,?,?)").run(MINT, T0 - 61 * 60_000, JSON.stringify({ mcap: 400_000 }), null, null, 0.4);
    initRecorder(sql);
    expect(duePending(sql, T0)).toHaveLength(0);
    expect(countSamples(sql).baru).toBe(0);
    expect(exportPage(sql, "")[0]).toMatchObject({ feature_version: 1 });
  });

  it("mengecualikan sampel feature_version 2 dari model baru tetapi tetap mengekspornya", () => {
    const { db, sql } = sqlite();
    db.exec("CREATE TABLE pending(mint TEXT PRIMARY KEY, ts INTEGER, price REAL, f TEXT, r5 REAL, r15 REAL, lane TEXT NOT NULL DEFAULT 'baru', feature_version INTEGER NOT NULL DEFAULT 2) WITHOUT ROWID");
    db.exec("CREATE TABLE samples(mint TEXT PRIMARY KEY, ts INTEGER, f TEXT, r5 REAL, r15 REAL, r60 REAL, lane TEXT NOT NULL DEFAULT 'baru', feature_version INTEGER NOT NULL DEFAULT 2) WITHOUT ROWID");
    db.prepare("INSERT INTO pending(mint,ts,price,f,r5,r15,lane,feature_version) VALUES(?,?,?,?,?,?,?,2)").run(MINT, T0 - 61 * 60_000, 1, JSON.stringify({ mcap: 400_000, fdv: 400_000 }), null, null, "baru");
    db.prepare("INSERT INTO samples(mint,ts,f,r5,r15,r60,lane,feature_version) VALUES(?,?,?,?,?,?,?,2)").run(MINT, T0 - 61 * 60_000, JSON.stringify({ mcap: 400_000 }), null, null, 0.4, "baru");
    initRecorder(sql);
    expect(duePending(sql, T0)).toHaveLength(0);
    expect(countSamples(sql).baru).toBe(0);
    expect(exportPage(sql, "")[0]).toMatchObject({ feature_version: 2 });
  });

  it("mereset bobot MC dan penghitung sampel lama yang mungkin tercemar FDV", () => {
    const old: any = fresh();
    old.brain.w[3] = 2.75;
    old.marketCapVersion = 2; old.samples = 4000; old.bsamples = 500; old.counted = true;
    old.open = [{ mint: MINT, symbol: "LEGACY", entry: 1, last: 1, entryMcap: 400_000, lastMcap: 400_000 }];
    const upgraded = upgrade(old);
    expect(upgraded.marketCapVersion).toBe(3);
    expect(upgraded.samples).toBe(0);
    expect(upgraded.bsamples).toBe(0);
    expect(upgraded.counted).toBeUndefined();
    expect(upgraded.brain.w[3]).toBe(fresh().brain.w[3]);
    expect(upgraded.brain.w[0]).toBe(old.brain.w[0]);
    expect(upgraded.bbrain.w[3]).toBe(fresh().bbrain.w[3]);
    expect(upgraded.open[0]).toMatchObject({ entryMcapVerified: false, lastMcapVerified: false });
  });

  it("tabel lama dimigrasi dengan jalur baru", () => {
    const { db, sql } = sqlite();
    db.exec("CREATE TABLE pending(mint TEXT PRIMARY KEY, ts INTEGER, price REAL, f TEXT, r5 REAL, r15 REAL) WITHOUT ROWID");
    db.exec("CREATE TABLE samples(mint TEXT PRIMARY KEY, ts INTEGER, f TEXT, r5 REAL, r15 REAL, r60 REAL) WITHOUT ROWID");
    db.prepare("INSERT INTO samples VALUES(?,?,?,?,?,?)").run(MINT, 1, "{}", 0, 0, 0.5);
    initRecorder(sql); initRecorder(sql);
    expect(exportPage(sql, "")[0]).toMatchObject({ mint: MINT, lane: "baru", r60: 0.5 });
  });

  it("batas 10.000 per jalur; penghapusan lewat primary key", () => {
    const { db, sql } = sqlite();
    initRecorder(sql);
    const add = db.prepare("INSERT INTO samples(mint,ts,f,lane) VALUES(?,?,?,?)");
    db.exec("BEGIN");
    for (let i = 0; i < LANE_CAP; i++) add.run("m" + i, 1, "{}", "baru");
    for (let i = 0; i < 50; i++) add.run("~m" + i, 1, "{}", "bangkit");
    db.exec("COMMIT");
    const m = (mint: string) => ({ mint, symbol: "T", price: 1, mcap: 50_000, mcapSource: "test" }) as any;
    expect(sampleNew(sql, [m("baru1")], LANE_CAP, T0, "baru")).toBe(1);
    expect(count(db, "samples WHERE lane='baru'")).toBe(LANE_CAP - 1);
    expect(count(db, "samples WHERE lane='bangkit'")).toBe(50);
    // Kelebihan dari v2.2 dikikis dua per putaran.
    expect(sampleNew(sql, [m("baru2")], LANE_CAP + 5000, T0, "baru")).toBe(2);
    // Jalur bangkit belum penuh: tidak ada yang dibuang, dan mint yang sama boleh ada di dua jalur.
    expect(sampleNew(sql, [m("baru1")], 50, T0, "bangkit")).toBe(0);
    expect(count(db, "pending WHERE lane='bangkit'")).toBe(1);
    expect(sampleNew(sql, [m("z9")], LANE_CAP, T0, "bangkit")).toBe(1);
    expect(count(db, "samples WHERE lane='bangkit'")).toBe(49);
    const plan = db.prepare("EXPLAIN QUERY PLAN SELECT mint FROM samples WHERE mint >= ? AND mint < ? ORDER BY mint LIMIT ?").all("a", "~", 1);
    expect(plan.map((r: any) => r.detail).join()).toMatch(/SEARCH samples USING PRIMARY KEY/);
  });

  it("label Kebangkitan: berhenti saat TP/SL, selain itu menunggu 240 menit tanpa menulis", () => {
    const { db, sql } = sqlite();
    initRecorder(sql);
    const add = (mint: string, min: number) => db.prepare("INSERT INTO pending(mint,ts,price,f,lane) VALUES(?,?,?,?,?)").run("~" + mint, T0 - min * 60_000, 1, "{}", "bangkit");
    add("naik", 16); add("datar", 61); add("akhir", 241); add("basi", 400);
    const price = (p: number) => ({ price: p }) as any;
    const map = new Map([["naik", price(1.3)], ["datar", price(1.05)], ["akhir", price(1.1)], ["basi", price(2)]]);
    const due = duePending(sql, T0);
    const done = labelPending(sql, due, map, new Set(), T0);
    expect(done.map((d) => [d.lane, Number(d.ret.toFixed(2))])).toEqual([["bangkit", 0.25], ["bangkit", 0.1]]);
    expect(db.prepare("SELECT mint FROM pending").all().map((r: any) => r.mint)).toEqual(["~datar"]);
    expect(db.prepare("SELECT r5, r15 FROM pending").get()).toMatchObject({ r5: null, r15: null });
  });

  it("penghitung v2.2 yang membengkak dihitung ulang, bukan membuat sampel terhapus habis", async () => {
    const { db, sql } = sqlite();
    initRecorder(sql);
    db.exec("INSERT INTO samples(mint,ts,f,lane) VALUES('a',1,'{}','baru'),('b',1,'{}','baru')");
    globalThis.fetch = (async () => Response.json([])) as any;
    const s = fresh();
    s.samples = 90_000;
    await tick(s, async () => false, { sql });
    expect(s.samples).toBe(2);
    expect(count(db, "samples")).toBe(2);
  });

  it("perekam bergantian antar jalur", async () => {
    const { db, sql } = sqlite();
    initRecorder(sql);
    const tokens = [["Baru1111111111111111111111111111111111111", 1], ["Baru2222222222222222222222222222222222222", 1], ["Lama1111111111111111111111111111111111111", 48], ["Lama2222222222222222222222222222222222222", 48]] as const;
    globalThis.fetch = (async (u: string, init?: any) => Response.json(u.includes("tokens/v1") ? tokens.map(([m, h]) => ({ baseToken: { address: m, symbol: "T" }, priceUsd: "1", liquidity: { usd: 50_000 }, marketCap: 2e5, txns: { m5: { buys: 40, sells: 30 } }, volume: { m5: 5000, h1: 60_000 }, pairCreatedAt: Date.now() - h * HOUR })) : u.includes("geckoterminal") ? { data: [] } : [])) as any;
    const s = fresh();
    s.watch = { [tokens[0][0]]: T0, [tokens[1][0]]: T0 };
    s.bwatch = { [tokens[2][0]]: T0, [tokens[3][0]]: T0 };
    for (let i = 0; i < 4; i++) { vi.setSystemTime(T0 + i * 31_000); await tick(s, async () => false, { sql }); }
    expect(count(db, "pending WHERE lane='baru'")).toBe(2);
    expect(count(db, "pending WHERE lane='bangkit'")).toBe(2);
  });
});

describe("bot: reset, cadangan, kunci modal, health", () => {
  function make() {
    const kv = new Map<string, any>(), { db, sql } = sqlite();
    let alarm: number | null = null;
    const bot = new TraderBot({ storage: { sql, get: async (k: string) => structuredClone(kv.get(k)), put: async (k: string, v: any) => void kv.set(k, structuredClone(v)),
      setAlarm: async (t: number) => void (alarm = t), getAlarm: async () => alarm } });
    const call = (path: string, body?: unknown) => bot.fetch(new Request("https://bot" + path, { method: body === undefined ? "GET" : "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
    return { kv, db, sql, call };
  }

  it("modal Kebangkitan terkunci sampai syarat terpenuhi", async () => {
    const { call, kv } = make();
    expect((await call("/settings", { bangkitModal: 1 })).status).toBe(400);
    expect((await call("/settings", { laneBangkit: 0, extraSlip: 2 })).status).toBe(200);
    kv.set("s", { ...fresh(), bstat: { n: 120, wins: 70, sum: 4 } });
    const other = make();
    other.kv.set("s", kv.get("s"));
    expect((await other.call("/settings", { bangkitModal: 1 })).status).toBe(200);
  });

  it("reset dan cadangan mencakup kedua jalur", async () => {
    const { call, kv, db, sql } = make();
    const signal = { mint: MINT, symbol: "LAMA", src: "x", openedAt: T0, entry: 1, liq: 5e4, last: 1, lastAt: T0, peak: 0, miss: 0, size: 10, extra: 0, f: Array(7).fill(0.5), score: 0.5, why: "" };
    kv.set("s", { ...fresh(), cash: 500, signals: [signal], signalsDone: [{ mint: MINT, symbol: "LAMA", src: "x", openedAt: 1, closedAt: 2, ret: 0.1, reason: "x", score: 1, why: "" }],
      bstat: { n: 120, wins: 70, sum: 4 }, bbrain: { bias: 1, w: Array(7).fill(2), trades: 9 }, bsamples: 3, cfg: { ...DEFAULTS, bangkitModal: 1, extraSlip: 2 } });
    initRecorder(sql);
    db.exec("INSERT INTO samples(mint,ts,f,lane) VALUES('a',1,'{}','baru'),('~b',1,'{}','bangkit')");
    const backup: any = await (await call("/backup")).json();
    expect(backup.s.signals).toHaveLength(1);
    expect(backup.mb.w).toHaveLength(backup.m.w.length);
    expect(((await (await call("/export")).json()) as any[]).map((r) => r.lane)).toEqual(["baru", "bangkit"]);
    expect((await call("/reset", "")).status).toBe(200);
    const s = kv.get("s");
    expect([s.cash, s.signals.length, s.signalsDone.length, s.bstat.n, s.bbrain.trades, s.bsamples ?? 0, s.cfg.bangkitModal, s.cfg.extraSlip]).toEqual([1000, 0, 0, 0, 0, 0, 0, 2]);
    expect(count(db, "samples")).toBe(0);
    expect(kv.get("mb").n).toBe(0);
    expect((await call("/restore", backup)).status).toBe(200);
    expect(kv.get("s").signals).toHaveLength(1);
    expect(kv.get("s").cfg.bangkitModal).toBe(1);
    delete backup.mb;
    expect((await call("/restore", backup)).status).toBe(200);
  });

  it("health mendalam gagal bila bot jalan tetapi tidak memindai", async () => {
    const stale = make();
    stale.kv.set("running", true);
    stale.kv.set("s", { ...fresh(), lastScan: T0 - 10 * 60_000, lastTick: T0 });
    const res = await stale.call("/health");
    expect(res.status).toBe(503);
    expect(((await res.json()) as any).failedStep).toBe("scanner");
    const paused = make();
    paused.kv.set("s", { ...fresh(), lastScan: T0 - 10 * 60_000 });
    expect((await paused.call("/health")).status).toBe(200);
  });
});
