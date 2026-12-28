import { describe, it, expect, beforeEach } from "vitest";
import { newEarly, earlyTick, resetEarly, deriveBondingCurveAddress, parseCurve } from "../src/early";
import { resetFeeds } from "../src/feeds";

const account = (vsol: number) => {
  const b = Buffer.alloc(49);
  b.writeBigUInt64LE(6966180631402821399n, 0); // Pump.fun BondingCurve account discriminator
  b.writeBigUInt64LE(1_000_000_000n * 1_000_000n, 8); b.writeBigUInt64LE(BigInt(Math.round(vsol * 1e9)), 16);
  return b.toString("base64");
};
let vsol = 31;
const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
let curve = "";
beforeEach(async () => {
  vsol = 31;
  resetEarly(); resetFeeds({ pacing: false });
  curve = (await deriveBondingCurveAddress(MINT)) ?? "";
  globalThis.fetch = (async () => Response.json({ result: { value: [{ owner: "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P", data: [account(vsol)] }] } })) as any;
});

describe("masuk awal", () => {
  it("masuk saat lahir, konfirmasi setelah ada dana masuk, lalu stop loss", async () => {
    const e = newEarly(), birth = { mint: MINT, symbol: "M", curve, dev: "D", devSol: 1, vsol: 31, at: 0 };
    await earlyTick(e, [birth], {}, [], 1000);
    expect(e.open.map((g) => g.v)).toEqual(["lahir"]);
    vsol = 33; await earlyTick(e, [], {}, [], 7000);
    expect(e.open.map((g) => g.v)).toEqual(["lahir", "konfirmasi"]);
    vsol = 15; await earlyTick(e, [], {}, [], 13000);
    expect(e.open).toHaveLength(0);
    expect(e.stat.lahir.n + e.stat.konfirmasi.n).toBe(2);
    expect(e.done[0].reason).toBe("stop loss");
  });

  it("menolak curve yang bukan PDA untuk mint token", async () => {
    const e = newEarly();
    const wrong = { mint: MINT, symbol: "X", curve: "11111111111111111111111111111111", dev: "D2", devSol: 1, vsol: 31, at: 0 };
    await earlyTick(e, [wrong], {}, [], 1000);
    vsol = 33;
    await earlyTick(e, [], {}, [], 7000);
    expect(e.open).toHaveLength(0);
  });

  it("menolak discriminator bonding curve yang tidak cocok", () => {
    const b = Buffer.from(account(vsol), "base64");
    b[0] ^= 0xff;
    expect(parseCurve(b.toString("base64"))).toBeNull();
  });
});
