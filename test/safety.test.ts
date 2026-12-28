import { beforeEach, describe, expect, it } from "vitest";
import { checkToken, resetSafety } from "../src/safety";
import { resetFeeds } from "../src/feeds";
import { newBrain, learn } from "../src/brain";

const MINT = "So11111111111111111111111111111111111111112";
const market = { mint: MINT, dex: "pumpswap", price: 0.001 } as any;
const token = { id: MINT, decimals: 6, holderCount: 500, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 15 } };

function world(o: { rugDown?: boolean; token?: any; impact?: string; noRoute?: boolean; ext?: string; badQuote?: boolean; owner?: string; noLpLock?: boolean; noExtensions?: boolean; decimals?: number } = {}) {
  globalThis.fetch = (async (u: string, init?: any) => {
    // Koin uji bukan koin pump.fun: akun bonding curve tidak ada.
    if (String(init?.body).includes("getMultipleAccounts")) return Response.json({ result: { value: [null] } });
    if (u.includes("rugcheck")) return o.rugDown ? new Response("", { status: 500 }) : Response.json({ risks: [], score_normalised: 5, ...(o.noLpLock ? {} : { lpLockedPct: 100 }) });
    if (u.includes("search?query=")) return Response.json(o.token === null ? [] : [o.token ?? token]);
    if (u.includes("swap/v2/order")) return o.noRoute ? new Response("", { status: 400 }) : Response.json({
      inputMint: MINT, outputMint: "So11111111111111111111111111111111111111112", inAmount: "1000000", outAmount: o.badQuote ? "0" : "1000000",
      priceImpact: o.impact === "0.4" ? 40 : 1, routePlan: o.badQuote ? [] : [{ swapInfo: { ammKey: "pool" }, percent: 100 }],
    });
    if (u.includes("swap/v1/quote")) return o.noRoute ? new Response("", { status: 400 }) : Response.json({
      inputMint: MINT, outputMint: "So11111111111111111111111111111111111111112", inAmount: "1000000", outAmount: o.badQuote ? "0" : "1000000",
      priceImpactPct: o.impact ?? "0.01", routePlan: o.badQuote ? [] : [{ swapInfo: { ammKey: "pool" }, percent: 100 }],
    });
    return Response.json({ result: { value: { owner: o.owner ?? "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { info: {
      isInitialized: true, decimals: o.decimals ?? 6, mintAuthority: null, freezeAuthority: null, ...(o.noExtensions ? {} : { extensions: o.ext ? [{ extension: o.ext }] : [] }),
    } } } } } });
  }) as any;
}
const check = () => checkToken(market, { JUPITER_API_KEY: "test-api-key" }, []);
beforeEach(() => { resetFeeds({ pacing: false }); resetSafety(); });

describe("validasi sebelum beli", () => {
  it("meloloskan token bersih dengan quote jual V2 yang lengkap", async () => { world(); expect((await check()).ok).toBe(true); });
  it("memakai quote V1 ketat sebagai mode kompatibilitas tanpa API key", async () => {
    world(); expect((await checkToken(market, {}, [])).ok).toBe(true);
  });
  it("menolak quote jual tanpa routePlan atau outAmount", async () => {
    world({ badQuote: true });
    expect((await check()).ok).toBe(false);
  });
  it.each([
    ["RugCheck mati", { rugDown: true }],
    ["data pemegang kosong", { token: null }],
    ["dev memegang terlalu banyak", { token: { ...token, audit: { ...token.audit, devBalancePercentage: 30 } } }],
    ["top holder tidak diketahui", { token: { ...token, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true } } }],
    ["tidak ada rute jual", { noRoute: true }],
    ["price impact besar", { impact: "0.4" }],
    ["ekstensi berbahaya walau RugCheck bersih", { ext: "permanentDelegate" }],
    ["ekstensi Token-2022 tidak dikenal", { owner: "TokenzQdBNbLqP5VEhdkAS6EPF6zBz3mR8t1b4xV4", ext: "unknownExtension" }],
    ["daftar ekstensi Token-2022 tidak tersedia", { owner: "TokenzQdBNbLqP5VEhdkAS6EPF6zBz3mR8t1b4xV4", noExtensions: true }],
    ["decimals on-chain tidak cocok dengan metadata", { decimals: 9 }],
    ["program pemilik mint tidak dikenal", { owner: "11111111111111111111111111111111" }],
    ["status LP tidak tersedia", { noLpLock: true }],
  ])("menolak: %s", async (_, o) => { world(o); expect((await check()).ok).toBe(false); });
  it("bobot keamanan tidak pernah negatif", () => {
    const b = newBrain();
    for (let i = 0; i < 80; i++) learn(b, [0.5, 0.5, 0.5, 0.5, 0.5, 1, 0.5], -0.2);
    expect(b.w[5]).toBeGreaterThanOrEqual(0);
  });
});

describe("reset data", () => {
  it("modal dan AI kembali awal, pengaturan tetap", async () => {
    const { TraderBot } = await import("../src/bot");
    const kv = new Map<string, any>([["s", { cfg: { sizeUsd: 25 }, cash: 5, samples: 900, closed: [{ symbol: "X", pnl: -1, ret: -0.1 }] }], ["running", true]]);
    const dropped: string[] = [];
    const bot = new TraderBot({ storage: {
      get: async (k: string) => kv.get(k), put: async (k: string, v: any) => void kv.set(k, v),
      sql: { exec: (q: string) => { if (q.startsWith("DROP")) dropped.push(q); return { toArray: () => [] }; } },
    } });
    const r = await bot.fetch(new Request("https://bot/reset", { method: "POST" }));
    expect(r.status).toBe(200);
    expect(kv.get("s")).toMatchObject({ cash: 1000, closed: [], cfg: { sizeUsd: 25 } });
    expect(kv.get("m").n).toBe(0);
    expect(kv.get("running")).toBe(false);
    expect(dropped).toHaveLength(2);
  });
});
