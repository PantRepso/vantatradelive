import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS } from "../src/brain";
import { decide, hasCa, theme, xRef, postsWithCa, verifyCand, resetHype, type Cand } from "../src/hype";
import { fresh, tick, upgrade } from "../src/engine";
import { resetFeeds } from "../src/feeds";
import { deriveBondingCurveAddress } from "../src/early";
import { resetSafety } from "../src/safety";

const MINT = "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump";
const SOL = "So11111111111111111111111111111111111111112";
const cand = (over: Partial<Cand> = {}): Cand => ({ mint: MINT, symbol: "PAWS", born: Date.now(), fromBirth: true, mcap: 5000, price: 1, liq: 9000, peak: 5000, next: 0, tries: 0, status: "", ...over });
const json = (d: unknown) => new Response(JSON.stringify(d), { headers: { "content-type": "application/json" } });
const html = (body: string) => new Response(`<html><body>${body}</body></html>`);
const page = (ca: string) => `<h1>Animal shelter charity</h1><p>We donate to rescue dogs. CA: ${ca}</p>`;
const profile = (gold: boolean, description = "", url = "") => ({ user: { followers: 10, description, website: { url }, verification: { verified: gold, type: gold ? "organization" : null } } });
const route = (routes: [string, () => Response][]) => vi.stubGlobal("fetch", vi.fn(async (u: any, init?: any) => {
  const url = String(u) + (init?.body ?? "");
  return routes.find(([k]) => url.includes(k))?.[1]() ?? new Response("", { status: 404 });
}));
beforeEach(() => { resetFeeds({ pacing: false }); resetHype(); resetSafety(); });
afterEach(() => vi.unstubAllGlobals());

describe("aturan MC", () => {
  const now = Date.now(), c = (mcap: number, peak = mcap) => ({ mcap, peak, born: now });
  it("komunitas: beli di bawah 7K, tolak bila pernah 10K", () => {
    expect(decide("komunitas", c(6999), DEFAULTS, now).buy).toBe(true);
    expect(decide("komunitas", c(8000), DEFAULTS, now)).toMatchObject({ buy: false, final: false });
    expect(decide("komunitas", c(6000, 12_000), DEFAULTS, now)).toMatchObject({ buy: false, final: true });
  });
  it("emas: beli di bawah 30K, tolak bila pernah 32K", () => {
    expect(decide("emas", c(29_000, 31_000), DEFAULTS, now).buy).toBe(true);
    expect(decide("emas", c(20_000, 33_000), DEFAULTS, now).final).toBe(true);
  });
  it("koin lama ditolak", () => expect(decide("emas", { mcap: 5000, peak: 5000, born: now - 2 * 3600_000 }, DEFAULTS, now).final).toBe(true));
});

describe("pembacaan bukti", () => {
  it("CA harus utuh", () => { expect(hasCa(`pump.fun/coin/${MINT}`, MINT)).toBe(true); expect(hasCa(`A${MINT}`, MINT)).toBe(false); });
  it("tema butuh dua kata", () => { expect(theme("join our community")).toEqual([]); expect(theme("charity for animals").length).toBe(2); });
  it("tautan cuitan menghasilkan akun", () => expect(xRef("https://x.com/ZooOrg/status/123?s=20")).toEqual({ x: "zooorg", post: "123" }));
  it("repost diabaikan dan bantahan dikenali", () => {
    const s = (screen_name: string, text: string) => ({ author: { screen_name }, text });
    expect(postsWithCa([s("lain", MINT)], "zoo", MINT)).toBe("tidak");
    expect(postsWithCa([s("Zoo", `CA ${MINT}`)], "zoo", MINT)).toBe("ya");
    expect(postsWithCa([s("zoo", `FAKE, not ours: ${MINT}`)], "zoo", MINT)).toBe("dibantah");
  });
});

describe("verifikasi", () => {
  it("komunitas lolos bila CA ada di website bertema dan ada akun X", async () => {
    route([["/2/profile/paws", () => json(profile(false))], ["paws.org", () => html(page(MINT))]]);
    expect(await verifyCand(cand({ x: "paws", site: "https://paws.org/" }), {}, { left: 20 })).toMatchObject({ ok: { path: "komunitas" } });
  });
  it("website tanpa CA ditolak", async () => {
    route([["/2/profile/paws", () => json(profile(false))], ["paws.org", () => html(page("belum ada"))]]);
    expect(await verifyCand(cand({ x: "paws", site: "https://paws.org/" }), {}, { left: 20 })).toHaveProperty("fail");
  });
  it("menempel akun emas tanpa CA tidak cukup", async () => {
    route([["/statuses", () => json({ results: [] })], ["/2/profile/nasa", () => json(profile(true))]]);
    expect(await verifyCand(cand({ x: "nasa" }), {}, { left: 20 })).toHaveProperty("fail");
  });
  it("akun emas yang menulis CA lolos", async () => {
    route([["/statuses", () => json({ results: [{ author: { screen_name: "Zoo" }, text: `CA: ${MINT}` }] })], ["/2/profile/zoo", () => json(profile(true))]]);
    expect(await verifyCand(cand({ x: "zoo" }), {}, { left: 20 })).toMatchObject({ ok: { path: "emas" } });
  });
});

describe("dari koin lahir sampai posisi", () => {
  const account = (vsol: number) => {
    const b = Buffer.alloc(49);
    b.writeBigUInt64LE(6966180631402821399n, 0); b.writeBigUInt64LE(1_073_000_000_000_000n, 8); b.writeBigUInt64LE(BigInt(vsol * 1e9), 16); b.writeBigUInt64LE(1_000_000_000_000_000n, 40);
    return { owner: "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P", data: [b.toString("base64"), "base64"] };
  };
  it("membeli sekali lalu menjual di target", async () => {
    let vsol = 32; // ~ $4,5K dengan SOL $150
    const curve = (await deriveBondingCurveAddress(MINT))!;
    route([
      ["getMultipleAccounts", () => json({ result: { value: [account(vsol)] } })],
      ["getAccountInfo", () => json({ result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { info: { isInitialized: true, decimals: 6, mintAuthority: null, freezeAuthority: null } } } } } })],
      [`search?query=${SOL}`, () => json([{ id: SOL, usdPrice: 150 }])],
      ["ipfs", () => json({ website: "https://paws.org", twitter: "https://x.com/paws" })],
      ["/2/profile/paws", () => json(profile(false))],
      ["paws.org", () => html(page(MINT))],
      ["search?query=", () => json([])],
      ["dexscreener.com/tokens", () => json([])],
    ]);
    const s = fresh(), births = [{ mint: MINT, symbol: "PAWS", curve, uri: "https://ipfs.io/ipfs/abc", at: Date.now() }];
    s.lastDiscover = Date.now();
    const run = () => tick(s, async () => true, { env: {}, births: () => births.splice(0) });
    await run();
    expect(s.open).toHaveLength(1);
    expect(s.open[0]).toMatchObject({ hype: "komunitas", mint: MINT });
    expect(upgrade(s).open[0].hype).toBe("komunitas");
    await run();
    expect(s.open).toHaveLength(1);
    vsol = 55; s.lastDiscover = Date.now(); await run();
    expect(s.open).toHaveLength(0);
    expect(s.closed[0]).toMatchObject({ reason: "take profit", src: "hype komunitas" });
  });
});
