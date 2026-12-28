import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { verifyPrices, resetFeeds, markets, entryAgrees, type Priced } from "../src/feeds";

const MINT = "HBJ9f7QY2i395CeG8SvR32tQxYtHz9mVKCKU2tPnpump";
const real = globalThis.fetch;
const market = (price: number, liqSrc = "DexScreener", liq = 5000, pool = "P1") =>
  ({ mint: MINT, symbol: "X", price, liq, liqSrc, pool, mcap: price * 1e9, buys: 1, sells: 1, vol5: 1, chg5: 0, ageMin: 10 });
const pos = (): Priced => ({ mint: MINT, symbol: "X", last: 0.00001, liq: 5000, priceSrc: "DexScreener", pool: "P1" });
/** jupiter = harga menurut Jupiter; null = sumber cadangan mati. */
const others = (jupiter: number | null) => {
  globalThis.fetch = (async (u: string) => {
    if (jupiter === null || !String(u).includes("jup.ag")) return new Response("x", { status: 500 });
    return Response.json([{ id: MINT, symbol: "X", usdPrice: jupiter, liquidity: 5000, mcap: jupiter * 1e9 }]);
  }) as typeof fetch;
};
const run = async (p: Priced, m: ReturnType<typeof market>, now: number) => {
  const map = new Map([[MINT, m]]), ok = new Set([MINT]);
  await verifyPrices([p], map as any, ok, [], undefined, now);
  return map.get(MINT)?.price;
};

describe("verifikasi harga", () => {
  beforeEach(() => resetFeeds({ pacing: false }));
  afterEach(() => { globalThis.fetch = real; });
  it("DexScreener 3K, Jupiter 10K: pakai 10K, tidak stop loss", async () => {
    others(0.00001);
    expect(await run(pos(), market(0.000003), 1000)).toBe(0.00001);
  });
  it("kedua sumber turun: langsung dipercaya (stop loss tetap jalan)", async () => {
    others(0.0000031);
    expect(await run(pos(), market(0.000003), 1000)).toBe(0.000003);
  });
  it("likuiditas pool basi yang tipis tidak dianggap ditarik", async () => {
    others(0.00001);
    expect(await run(pos(), market(0.00001, "DexScreener", 100, "MATI"), 1000)).toBe(0.00001);
  });
  it("hanya satu sumber: pool yang sama menunggu 15 detik, pool asing 3 menit", async () => {
    others(null);
    for (const [pool, wait] of [["P1", 15_000], ["MATI", 180_000]] as const) {
      resetFeeds({ pacing: false });
      const p = pos(), m = market(0.000003, "DexScreener", 5000, pool);
      expect(await run(p, m, 1000)).toBeUndefined();
      let t = 1000;
      while (t + 10_000 < 1000 + wait) expect(await run(p, m, (t += 10_000))).toBeUndefined();
      expect(await run(p, m, 1000 + wait)).toBe(0.000003);
    }
  });
  it("pool mati di DexScreener tidak mengalahkan pool aktif", async () => {
    const pair = (priceUsd: string, liq: number | null, n: number) => ({ baseToken: { address: MINT, symbol: "X" }, priceUsd, marketCap: 10000, dexId: "pumpswap",
      liquidity: liq === null ? {} : { usd: liq }, txns: { m5: { buys: n, sells: n } }, volume: { m5: n * 10 } });
    for (const pairs of [[pair("0.000003", 9000, 0), pair("0.00001", 2000, 20)], [pair("0.00001", 2000, 20), pair("0.000003", 9000, 0)]]) {
      resetFeeds({ pacing: false });
      globalThis.fetch = (async () => Response.json(pairs)) as typeof fetch;
      expect((await markets([MINT], [])).map.get(MINT)?.price).toBe(0.00001);
    }
  });
});


describe("konfirmasi harga entry", () => {
  beforeEach(() => resetFeeds({ pacing: false }));
  afterEach(() => { globalThis.fetch = real; });

  it("menunggu bila sumber harga independen tidak menemukan token", async () => {
    globalThis.fetch = (async () => Response.json([])) as typeof fetch;
    expect(await entryAgrees({ ...market(0.001), liqSrc: "DexScreener" } as any, [])).toBe(false);
  });
  it("menolak bila harga dari dua sumber terlalu jauh", async () => {
    globalThis.fetch = (async () => Response.json([{ id: MINT, symbol: "X", usdPrice: 0.002, liquidity: 5000, mcap: 1e6 }])) as typeof fetch;
    expect(await entryAgrees({ ...market(0.001), liqSrc: "DexScreener" } as any, [])).toBe(false);
  });
  it("menerima hanya bila harga independen berada dalam toleransi", async () => {
    globalThis.fetch = (async () => Response.json([{ id: MINT, symbol: "X", usdPrice: 0.00101, liquidity: 5000, mcap: 1e6 }])) as typeof fetch;
    expect(await entryAgrees({ ...market(0.001), liqSrc: "DexScreener" } as any, [])).toBe(true);
  });
  it("mengembalikan UNKNOWN bila provider gagal", async () => {
    globalThis.fetch = (async () => new Response("down", { status: 503 })) as typeof fetch;
    expect(await entryAgrees({ ...market(0.001), liqSrc: "DexScreener" } as any, [])).toBe(false);
  });
});
