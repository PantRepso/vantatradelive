import { describe, it, expect, vi, afterEach } from "vitest";
import { discover, resetFeeds } from "../src/feeds";

const M = "So11111111111111111111111111111111111111112";
afterEach(() => vi.restoreAllMocks());

describe("launchpad lain", () => {
  it("mengambil koin muda dari Meteora DBC dan memberi label sumbernya", async () => {
    resetFeeds({ pacing: false });
    const real = Date.now.bind(Date), start = real();
    vi.spyOn(Date, "now").mockImplementation(() => real() - start); // menit genap, waktu tetap berjalan
    globalThis.fetch = (async (u: string) => Response.json(u.includes("dexes/meteora-dbc")
      ? { data: [{ attributes: { pool_created_at: new Date(0).toISOString() }, relationships: { base_token: { data: { id: "solana_" + M } } } }] }
      : u.includes("geckoterminal") || u.includes("pump.fun") ? { data: [] } : [])) as any;
    expect((await discover([])).baru.get(M)).toBe("gecko meteora-dbc");
  });
});
