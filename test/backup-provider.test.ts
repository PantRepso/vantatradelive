import { afterEach, expect, test, vi } from "vitest";
import { quickCheck, resetSafety } from "../src/safety";
import { resetFeeds } from "../src/feeds";

const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const off = { status: "0" };
const good = { mintable: off, freezable: off, closable: off, balance_mutable_authority: off, non_transferable: "0",
  transfer_hook: [], transfer_fee: {}, dex: [{ id: "POOL", burn_percent: 100 }] };
function mock(goplus: unknown) {
  resetFeeds({ pacing: false }); resetSafety();
  vi.stubGlobal("fetch", async (u: string, init?: any) => {
    // Koin uji bukan koin pump.fun: akun bonding curve tidak ada.
    if (String(init?.body).includes("getMultipleAccounts")) return Response.json({ result: { value: [null] } });
    if (String(u).includes("rugcheck")) return new Response("", { status: 500 });
    if (String(u).includes("gopluslabs")) return Response.json({ code: 1, result: { [MINT]: goplus } });
    return Response.json({ result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      data: { parsed: { info: { isInitialized: true, decimals: 6, mintAuthority: null, freezeAuthority: null } } } } } });
  });
}
const run = () => quickCheck({ mint: MINT, dex: "raydium", pool: "POOL" } as any, {}, []);
afterEach(() => vi.unstubAllGlobals());

test("RugCheck mati: GoPlus yang bersih meloloskan", async () => { mock(good); expect((await run()).ok).toBe(true); });
test("GoPlus menolak mintable, LP tak terbukti, dan data kosong", async () => {
  for (const bad of [{ ...good, mintable: { status: "1" } }, { ...good, dex: [] }, { ...good, transfer_hook: undefined }, undefined]) {
    mock(bad); expect((await run()).ok).toBe(false);
  }
});
