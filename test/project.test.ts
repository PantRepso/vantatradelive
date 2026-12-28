import { describe, it, expect, beforeEach } from "vitest";
import { TraderBot } from "../src/bot";
import { fresh, upgrade } from "../src/engine";
import { resetFeeds } from "../src/feeds";
import { resetSafety } from "../src/safety";
import { PROYEK, newProject, siteUrl, xUrl, projectLinks, judgeSite, checkSite, admit, prune, step, type ProjectSignal } from "../src/project";
import { PRICE } from "../src/feeds";
PRICE.holdSameMs = 0; // tes lama memakai satu sumber; jeda konfirmasi diuji di price.test.ts

const MINT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const APP = `<html><body><nav><a href="/docs">Docs</a></nav><button>Connect Wallet</button><input placeholder="amount"><p>${"swap native asset ".repeat(20)}</p></body></html>`;
const HYPE = `<html><body><h1>How to buy</h1><p>${"join the community, tokenomics, to the moon ".repeat(10)}</p></body></html>`;

function world(html: string, state: { price: number; links?: boolean }) {
  const calls: string[] = [];
  globalThis.fetch = (async (u: string, init?: any) => {
    calls.push(u);
    if (u.startsWith("https://proyek.example")) return new Response(html);
    if (u.includes("tokens/v1")) return Response.json([{ baseToken: { address: MINT, symbol: "ZEC" }, priceUsd: String(state.price), liquidity: { usd: 40000 }, marketCap: 110000, dexId: "pumpswap",
      txns: { m5: { buys: 200, sells: 80 } }, volume: { m5: 20000 }, priceChange: { m5: 15 }, pairCreatedAt: Date.now() - 2 * 3600_000,
      ...(state.links === false ? {} : { info: { websites: [{ url: "https://proyek.example/" }], socials: [{ type: "twitter", url: "https://x.com/proyek" }] } }) }]);
    if (u.includes("token-profiles")) return Response.json([{ chainId: "solana", tokenAddress: MINT, ...(state.links === false ? {} : { links: [{ url: "https://proyek.example/" }, { type: "twitter", url: "https://x.com/proyek" }] }) }]);
    if (u.includes("geckoterminal")) return Response.json({ data: [] });
    if (u.includes("rugcheck")) return Response.json({ risks: [], score_normalised: 5, lpLockedPct: 100 });
    if (u.includes("search?query=")) return Response.json([{ id: MINT, decimals: 6, holderCount: 700, audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 15 } }]);
    if (u.includes("swap/v1/quote")) return Response.json({ inputMint: new URL(u).searchParams.get("inputMint"), outputMint: "So11111111111111111111111111111111111111112", inAmount: "1000000", outAmount: "1000000", priceImpactPct: "0.01", routePlan: [{}] });
    if (u.includes("solana") && String(init?.body).includes("getMultipleAccounts")) return Response.json({ result: { value: [null] } });
    if (u.includes("solana")) return Response.json({ result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { info: { isInitialized: true, decimals: 6, mintAuthority: null, freezeAuthority: null } } } } } });
    return Response.json([]);
  }) as any;
  return calls;
}
function makeBot() {
  const kv = new Map<string, any>();
  let alarm: number | null = null;
  const bot = new TraderBot({ storage: { get: async (k: string) => structuredClone(kv.get(k)), put: async (k: string, v: any) => void kv.set(k, structuredClone(v)),
    setAlarm: async (t: number) => void (alarm = t), getAlarm: async () => alarm } });
  const call = async (path: string, body?: string) => (await bot.fetch(new Request("https://bot" + path, { method: body === undefined ? "GET" : "POST", body }))).json() as Promise<any>;
  return { bot, kv, call };
}
beforeEach(() => { resetFeeds({ pacing: false }); resetSafety(); });

describe("tautan proyek", () => {
  it("hanya menerima website publik dan profil X", () => {
    expect(siteUrl("https://zecterminal.example/app")).toBeTruthy();
    for (const bad of ["http://a.example", "https://127.0.0.1", "https://localhost", "https://a.internal", "https://a.example:8443", "https://x.com/a", "https://pump.fun/coin/1", "javascript:alert(1)"])
      expect(siteUrl(bad), bad).toBeNull();
    expect(xUrl("https://twitter.com/abc")).toBe("https://x.com/abc");
    for (const bad of ["https://x.com/abc/status/1", "https://x.com/i/communities/1", "https://x.com/search?q=a", "https://evil.example/abc"]) expect(xUrl(bad), bad).toBeNull();
    expect(projectLinks([{ url: "https://a.example" }], [{ url: "https://t.me/a" }, { url: "https://x.com/a" }])).toEqual({ site: "https://a.example/", x: "https://x.com/a" });
  });
  it("membedakan aplikasi, promosi, dan halaman kosong", () => {
    expect(judgeSite(APP).kind).toBe("aplikasi");
    expect(judgeSite(HYPE).kind).toBe("promosi");
    expect(judgeSite('<div id="root"></div>').kind).toBe("tidak bisa dinilai");
    expect(judgeSite('<div id="root"></div>', 'x="Connect Wallet";y="Launch App"').kind).toBe("aplikasi");
  });
  it("tidak mengikuti pengalihan ke alamat lokal", async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (u: string, init?: any) => { calls.push(u); return new Response(null, { status: 302, headers: { location: "https://127.0.0.1/" } }); }) as any;
    expect((await checkSite("https://a.example/")).kind).toBe("tidak bisa dinilai");
    expect(calls).toHaveLength(1);
  });
});

describe("aturan runner", () => {
  const sig = (): ProjectSignal => ({ mint: MINT, symbol: "A", site: "", x: "", openedAt: 0, entry: 1, entryMcap: 1, liq: 1e6, last: 1, lastAt: 0, peak: 0, miss: 0, size: 10, extra: 0 });
  it("separuh di 2x, sisanya trailing", () => {
    const g = sig();
    g.last = 2.2; expect(step(g, false, 1000)).toBeNull(); expect(g.half).toBeGreaterThan(1);
    g.last = 5; expect(step(g, false, 2000)).toBeNull();
    g.last = 3; const r = step(g, false, 3000)!;
    expect(r.reason).toMatch("trailing"); expect(r.ret).toBeGreaterThan(1.4); expect(r.ret).toBeLessThan(2);
  });
  it("stop loss, rug, dan batas waktu", () => {
    const g = sig(); g.last = 0.6; expect(step(g, false, 1)!.reason).toBe("stop loss");
    const h = sig(); h.half = 1; expect(step(h, true, 1)!.ret).toBeCloseTo(0);
    expect(step(sig(), false, PROYEK.maxHoldMin * 60_000)!.reason).toBe("batas waktu");
  });
  it("aplikasi dipantau 24 jam, promosi dibuang", () => {
    const p = newProject();
    admit(p, "a", "https://a.example/", "https://x.com/a", 0); admit(p, "b", "https://b.example/", "https://x.com/b", 0);
    p.sites["https://a.example/"] = { kind: "aplikasi", hits: [], at: 0 }; p.sites["https://b.example/"] = { kind: "promosi", hits: [], at: 0 };
    prune(p, 1000); expect(Object.keys(p.watch)).toEqual(["a"]);
    prune(p, 25 * 3600_000); expect(p.watch).toEqual({});
  });
});

describe("jalur proyek dalam siklus bot", () => {
  it("memberi sinyal tanpa menyentuh saldo proyek, lalu menyelesaikannya", async () => {
    const state = { price: 0.001 };
    world(APP, state);
    const { bot, kv, call } = makeBot();
    await call("/settings", JSON.stringify({ laneBaru: 0, laneBangkit: 0 }));
    await call("/start", "");
    await bot.alarm(); await bot.alarm(); await bot.alarm();
    let s = kv.get("s");
    expect(s.proj.signals).toHaveLength(1);
    expect(s.open).toHaveLength(0); expect(s.cash).toBe(1000);
    const view = await call("/status");
    expect(view.project.scan[0]).toMatchObject({ verdict: "aplikasi", status: "sinyal aktif" });
    state.price = 0.0004; await bot.alarm();
    s = (await call("/backup")).s;
    expect(s.proj.signals).toHaveLength(0);
    expect(s.proj.done[0].reason).toBe("stop loss"); expect(s.cash).toBe(1000);
  });
  it("tidak memberi sinyal untuk website promosi atau token tanpa tautan", async () => {
    for (const [html, links] of [[HYPE, true], [APP, false]] as const) {
      resetFeeds({ pacing: false }); resetSafety();
      world(html, { price: 0.001, links });
      const { bot, kv, call } = makeBot();
      await call("/settings", JSON.stringify({ laneBaru: 0, laneBangkit: 0 }));
      await call("/start", "");
      await bot.alarm(); await bot.alarm(); await bot.alarm();
      expect(kv.get("s").proj.signals).toHaveLength(0);
    }
  });
  it("state v2.3 tetap terbaca dan data rusak dibuang", () => {
    const old: any = fresh(); delete old.proj;
    expect(upgrade(old).proj).toEqual(newProject());
    expect(upgrade({ ...old, proj: { watch: { a: { site: "javascript:x", x: "y", at: 1 } }, signals: [{}] } }).proj).toEqual(newProject());
  });
});
