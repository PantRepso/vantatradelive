import { beforeEach, describe, expect, it } from "vitest";
import { isMayhem, resetMayhem, parseCurve, newEarly, earlyTick, resetEarly, deriveBondingCurveAddress } from "../src/early";
import { quickCheck, checkToken } from "../src/safety";
import { resetFeeds } from "../src/feeds";

const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const account = (flag: number) => {
  const b = Buffer.alloc(150);
  b.writeBigUInt64LE(6966180631402821399n, 0);
  b.writeBigUInt64LE(1_000_000_000n * 1_000_000n, 8); b.writeBigUInt64LE(31_000_000_000n, 16);
  b[81] = flag;
  return b.toString("base64");
};
const rpc = (value: unknown) => { globalThis.fetch = (async () => Response.json({ result: { value: [value] } })) as any; };
const curveAccount = (flag: number) => ({ owner: "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P", data: [account(flag)] });
beforeEach(() => { resetMayhem(); resetEarly(); resetFeeds({ pacing: false }); });

describe("koin Mayhem", () => {
  it("dibaca dari byte 81 akun kurva", async () => {
    expect(parseCurve(account(1))?.mayhem).toBe(true);
    expect(parseCurve(account(0))?.mayhem).toBeUndefined();
    rpc(curveAccount(1)); expect(await isMayhem(MINT, {}, [])).toBe(true);
    resetMayhem(); rpc(curveAccount(0)); expect(await isMayhem(MINT, {}, [])).toBe(false);
  });
  it("ditolak oleh kedua cek keamanan", async () => {
    rpc(curveAccount(1));
    const m = { mint: MINT, dex: "pumpfun" } as any;
    for (const v of [await quickCheck(m, {}, []), await checkToken(m, {}, [])]) expect(v).toMatchObject({ ok: false, why: expect.stringContaining("Mayhem") });
  });
  it("tidak dibeli bila status tidak bisa dibaca", async () => {
    globalThis.fetch = (async () => new Response("", { status: 500 })) as any;
    expect(await isMayhem(MINT, {}, [])).toBeNull();
    expect((await quickCheck({ mint: MINT, dex: "pumpfun" } as any, {}, [])).ok).toBe(false);
    rpc(null); expect(await isMayhem("So1111111111111111111111111111111111111pump", {}, [])).toBeNull();
  });
  it("jalur Masuk Awal melewatinya", async () => {
    rpc(curveAccount(1));
    const e = newEarly(), curve = (await deriveBondingCurveAddress(MINT))!;
    await earlyTick(e, [{ mint: MINT, symbol: "M", curve, dev: "D", devSol: 1, vsol: 31, at: 0 }], {}, [], 1000);
    expect(e.open).toHaveLength(0);
  });
});
