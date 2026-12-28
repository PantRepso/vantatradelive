import { describe, it, expect } from "vitest";
import { newX, xTrack, xTick, xList, xPoints } from "../src/xcheck";
import { resetFeeds } from "../src/feeds";

describe("centang X", () => {
  it("mengelompokkan dan hanya memberi poin bila ditautkan website", async () => {
    resetFeeds({ pacing: false });
    globalThis.fetch = (async () => Response.json({ user: { followers: 5000, verification: { verified: true, type: "organization" } } })) as any;
    const st = newX(), x = "https://x.com/Proyek";
    xTrack(st, [{ mint: "A", symbol: "A", mcap: 1, x }, { mint: "B", symbol: "B", mcap: 1, x }], 1000);
    await xTick(st, [], 1000);
    expect(xList(st)[0]).toMatchObject({ badge: "emas", shared: 2 });
    expect(xPoints(st, x, true)).toBe(10);
    expect(xPoints(st, x, false)).toBe(0);
  });
});
