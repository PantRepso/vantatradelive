import { afterEach, expect, test, vi } from "vitest";
import { verifyPrices, resetFeeds, type Priced } from "../src/feeds";

const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJopump";
afterEach(() => vi.unstubAllGlobals());

// Sumber lain tidak setuju dengan siapa pun: dulu posisi tertahan selamanya.
async function run(quoteOk: boolean, at: number, p: Priced) {
  resetFeeds({ pacing: false });
  vi.stubGlobal("fetch", async (u: string) => {
    u = String(u);
    if (u.includes("/swap/")) return quoteOk ? Response.json({ outAmount: "5000000" }) : new Response("", { status: 400 });
    if (u.includes("tokens/v2")) return Response.json([{ id: MINT, usdPrice: 3, liquidity: 5000, mcap: 1 }]);
    return Response.json({ data: [] });
  });
  const map = new Map<string, any>([[MINT, { mint: MINT, symbol: "FORK", price: 0.4, liq: 5000, mcap: 400, liqSrc: "DexScreener" }]]);
  await verifyPrices([p], map, new Set([MINT]), [], undefined, at);
  return map.get(MINT)?.price;
}
const pos = (): Priced => ({ mint: MINT, symbol: "FORK", last: 1, liq: 5000, size: 10, priceSrc: "DexScreener" });

test("ditahan dulu, lalu diputuskan quote jual Jupiter", async () => {
  const p = pos();
  expect(await run(true, 1_000_000, p)).toBeUndefined();
  expect(await run(true, 1_031_000, p)).toBeCloseTo(0.5);
});
test("tanpa rute jual: setelah 90 detik dipakai harga terendah", async () => {
  const p = pos();
  await run(false, 1_000_000, p);
  expect(await run(false, 1_031_000, p)).toBeUndefined();
  expect(await run(false, 1_091_000, p)).toBeCloseTo(0.4);
});
