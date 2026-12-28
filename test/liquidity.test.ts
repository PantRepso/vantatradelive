import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { tick, fresh, upgrade } from "../src/engine";
import { resetFeeds, markets } from "../src/feeds";
import { liqBaseline, track, momentumGate, resetMomentum } from "../src/momentum";
import { newWatch, newRadar, observe } from "../src/guard";
import { DEFAULTS } from "../src/brain";

const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const m = (liq: number, liqSrc: string, o: any = {}) => ({ mint: MINT, symbol: "T", price: 1, liq, liqSrc, mcap: 1e5, mcapSource: liqSrc, buys: 80, sells: 40, vol5: 5000, chg5: 5, ageMin: 10, ...o });

// DexScreener dan Jupiter memberi angka berbeda untuk pool yang sama.
let dexDown = false, dexLiq = 14_000, jupLiq = 7_000;
beforeEach(() => {
  resetFeeds({ pacing: false }); resetMomentum(); dexDown = false; dexLiq = 14_000; jupLiq = 7_000;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("api.dexscreener.com/tokens/")) return dexDown ? new Response("{}", { status: 500 })
      : Response.json([{ baseToken: { address: MINT, symbol: "T" }, priceUsd: "1", liquidity: { usd: dexLiq }, marketCap: 1e5, pairAddress: "P", txns: { m5: { buys: 80, sells: 40 } }, volume: { m5: 5000 } }]);
    if (url.includes("api.jup.ag")) return Response.json([{ id: MINT, symbol: "T", usdPrice: 0.99, liquidity: jupLiq, mcap: 1e5, stats5m: { numBuys: 80, numSells: 40 } }]);
    return Response.json([]);
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); resetFeeds(); });

const holding = () => {
  const now = Date.now();
  return upgrade({ ...fresh(), cfg: { ...DEFAULTS, laneBaru: 0, laneBangkit: 0, laneProyek: 0 },
    open: [{ mint: MINT, symbol: "T", openedAt: now - 20_000, lastAt: now - 5_000, entry: 1.02, last: 1, liq: 14_000, size: 10, guard: 2, primary: 0, liqSrc: "DexScreener", liqRef: { DexScreener: 14_000 } }] });
};

describe("likuiditas hanya dibandingkan dengan sumber yang sama", () => {
  it("sumber pasar menandai asal angka likuiditas", async () => {
    expect((await markets([MINT], [])).map.get(MINT)!.liqSrc).toBe("DexScreener");
    dexDown = true; resetFeeds({ pacing: false });
    expect((await markets([MINT], [])).map.get(MINT)!.liqSrc).toBe("Jupiter");
  });
  it("DexScreener gagal lalu Jupiter memberi setengahnya: posisi tidak dijual", async () => {
    const s = holding();
    dexDown = true;
    await tick(s, async () => false, { fast: true });
    expect(s.closed).toHaveLength(0);
    expect(s.open[0].liqRef).toEqual({ DexScreener: 14_000, Jupiter: 7_000 });
  });
  it("turun 25% menurut sumber yang sama: tetap dijual", async () => {
    const s = holding();
    dexLiq = 10_000;
    await tick(s, async () => false, { fast: true });
    expect(s.closed[0]).toMatchObject({ reason: "likuiditas turun tajam", exitLiq: 10_000, exitLiqSource: "DexScreener" });
  });
  it("penurunan selama memakai Jupiter juga tertangkap", async () => {
    const s = holding();
    dexDown = true;
    await tick(s, async () => false, { fast: true });
    jupLiq = 5_000; resetFeeds({ pacing: false });
    await tick(s, async () => false, { fast: true });
    expect(s.closed[0]).toMatchObject({ reason: "likuiditas turun tajam", exitLiqSource: "Jupiter" });
  });
  it("patokan, radar, dan gerbang momentum tidak tertipu pergantian sumber", () => {
    const refs: Record<string, number> = { DexScreener: 14_000 };
    expect(liqBaseline(refs, m(7_000, "Jupiter"))).toBe(7_000);
    expect(liqBaseline(refs, m(9_000, "DexScreener"))).toBe(14_000);
    expect(liqBaseline(refs, m(0, "DexScreener"))).toBe(14_000);

    const w = newWatch(1, 14_000, "DexScreener");
    observe(w, newRadar(), m(7_000, "Jupiter"), 1000);
    expect(w.x[5]).toBe(0);
    observe(w, newRadar(), m(10_500, "DexScreener"), 2000);
    expect(w.x[5]).toBeCloseTo(1);

    const cfg = { ...DEFAULTS, confirmSec: 90 };
    [1, 1.01, 1.02, 1.02, 1.03, 1.04, 1.05].forEach((price, i) => track(m(14_000, "DexScreener", { price }), i * 15_000));
    expect(momentumGate(m(7_000, "Jupiter", { price: 1.05 }), cfg, 90_000)).toBe("menunggu data likuiditas");
    expect(momentumGate(m(14_000, "DexScreener", { price: 1.05 }), cfg, 90_000)).toBeNull();
  });
});
