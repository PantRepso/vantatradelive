import { describe, it, expect, afterEach, vi } from "vitest";
import { markets, resetFeeds } from "../src/feeds";

const mints = Array.from({ length: 90 }, (_, i) => "A".repeat(40) + "123456789"[i % 9] + "123456789A"[Math.floor(i / 9)]);
const token = (id: string) => ({ id, symbol: "T", usdPrice: 1, liquidity: 1000, mcap: 20_000 });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => { vi.unstubAllGlobals(); resetFeeds(); });

describe("cadangan data pasar", () => {
  it("DexScreener 429: semua 90 token dijawab satu request Jupiter", async () => {
    resetFeeds({ pacing: false });
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(new URL(url).host);
      if (url.includes("dexscreener")) return json({}, 429);
      return json(new URL(url).searchParams.get("query")!.split(",").map(token));
    });
    const { map, ok } = await markets(mints, [], "k");
    expect([map.size, ok.size]).toEqual([90, 90]);
    expect(calls.filter((h) => h === "api.jup.ag")).toHaveLength(1);
    expect(calls).not.toContain("api.geckoterminal.com");
  });
  it("Jupiter mati dan Gecko 429: CoinGecko dipakai, dengan key di header", async () => {
    resetFeeds({ pacing: false });
    let header = "";
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      if (!url.includes("api.coingecko.com")) return json({}, 429);
      header = init.headers["x-cg-demo-api-key"];
      return json({ data: [{ attributes: { address: mints[0], price_usd: "1", market_cap_usd: "20000", fdv_usd: "400000" }, relationships: { top_pools: { data: [{ id: "p" }] } } }], included: [{ id: "p", attributes: { reserve_in_usd: "5" } }] });
    });
    const { map } = await markets(mints.slice(0, 3), [], undefined, [], "cg");
    expect(map.get(mints[0])).toMatchObject({ mcap: 20_000, fdv: 400_000, mcapSource: "CoinGecko Onchain" });
    expect(header).toBe("cg");
  });
});

describe("pemisahan Market Cap dan FDV", () => {
  const mint = mints[0];
  const dexPair = (extra: Record<string, unknown> = {}) => ({
    chainId: "solana", dexId: "raydium", pairAddress: "pool-mc-test",
    baseToken: { address: mint, symbol: "MCT" }, quoteToken: { symbol: "SOL" },
    priceUsd: "0.00002", priceNative: "0.0000001",
    liquidity: { usd: 50_000 }, marketCap: 20_000, fdv: 400_000,
    txns: { m5: { buys: 100, sells: 40 } }, volume: { m5: 5_000 }, priceChange: { m5: 10 },
    pairCreatedAt: Date.now() - 10 * 60_000, ...extra,
  });

  it("DexScreener menyimpan MC dan FDV sebagai dua nilai berbeda", async () => {
    resetFeeds({ pacing: false });
    vi.stubGlobal("fetch", async (url: string) => url.includes("tokens/v1") ? json([dexPair()]) : json([]));
    const { map } = await markets([mint], []);
    expect(map.get(mint)).toMatchObject({ mcap: 20_000, fdv: 400_000, mcapSource: "DexScreener" });
  });

  it("tidak memakai FDV sebagai MC saat marketCap tidak tersedia", async () => {
    resetFeeds({ pacing: false });
    vi.stubGlobal("fetch", async (url: string) => url.includes("tokens/v1") ? json([dexPair({ marketCap: undefined })]) : json([]));
    const { map } = await markets([mint], []);
    expect(map.get(mint)?.mcap).toBe(0);
    expect(map.get(mint)?.fdv).toBe(400_000);
    expect(map.get(mint)?.mcapSource).toBeUndefined();
  });

  it("meminta MC ke sumber cadangan ketika DexScreener hanya mengirim FDV", async () => {
    resetFeeds({ pacing: false });
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("tokens/v1")) return json([dexPair({ marketCap: undefined })]);
      if (url.includes("api.jup.ag")) return json([{ id: mint, symbol: "MCT", usdPrice: 0.00002, liquidity: 50_000, mcap: 20_000, fdv: 400_000 }]);
      return json([]);
    });
    const { map } = await markets([mint], [], "key");
    expect(map.get(mint)).toMatchObject({ mcap: 20_000, fdv: 400_000, mcapSource: "Jupiter", dex: "raydium" });
  });


  it("mencari MC cadangan ketika DexScreener tidak mengembalikan pair", async () => {
    resetFeeds({ pacing: false });
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("tokens/v1")) return json([]);
      if (url.includes("api.jup.ag")) return json([{ id: mint, symbol: "MCT", usdPrice: 0.00002, liquidity: 50_000, mcap: 20_000, fdv: 400_000 }]);
      return json([]);
    });
    const { map } = await markets([mint], [], "key");
    expect(map.get(mint)).toMatchObject({ mcap: 20_000, fdv: 400_000, mcapSource: "Jupiter" });
  });

  it("Jupiter fallback tidak mengganti MC dengan FDV", async () => {
    resetFeeds({ pacing: false });
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("dexscreener")) return json({}, 429);
      if (url.includes("api.jup.ag")) return json([{ id: mint, symbol: "MCT", usdPrice: 0.00002, liquidity: 50_000, mcap: 20_000, fdv: 400_000 }]);
      return json([]);
    });
    const { map } = await markets([mint], [], "key");
    expect(map.get(mint)).toMatchObject({ mcap: 20_000, fdv: 400_000, mcapSource: "Jupiter" });
  });

  it("GeckoTerminal fallback tidak mengganti MC dengan FDV", async () => {
    resetFeeds({ pacing: false });
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("dexscreener") || url.includes("api.jup.ag")) return json({}, 429);
      if (url.includes("geckoterminal")) return json({
        data: [{ attributes: { address: mint, symbol: "MCT", price_usd: "0.00002", market_cap_usd: 20_000, fdv_usd: 400_000 }, relationships: { top_pools: { data: [{ id: "pool" }] } } }],
        included: [{ id: "pool", attributes: { address: "pool-mc-test", reserve_in_usd: 50_000, transactions: { m5: { buys: 100, sells: 40 } }, volume_usd: { m5: 5_000 }, price_change_percentage: { m5: 10 }, pool_created_at: new Date(Date.now() - 10 * 60_000).toISOString() } }],
      });
      return json([]);
    });
    const { map } = await markets([mint], [], "key");
    expect(map.get(mint)).toMatchObject({ mcap: 20_000, fdv: 400_000, mcapSource: "GeckoTerminal" });
  });
});
