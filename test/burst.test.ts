import { describe, it, expect } from "vitest";
import { judgeBurst } from "../src/burst";

const row = (i: number, kind = "buy", usd = 150, ago = 10) => ({ attributes: { kind, volume_in_usd: String(usd), tx_from_address: "W".repeat(31) + i, block_timestamp: new Date(1_000_000 - ago * 1000).toISOString() } });
const five = [1, 2, 3, 4, 5].map((i) => row(i));

describe("borongan beli", () => {
  it("butuh 5 wallet berbeda, pembelian segar, dan beli melebihi jual", () => {
    expect(judgeBurst(five, 1_000_000)).toContain("5 wallet");
    expect(judgeBurst([...five.slice(1), row(2)], 1_000_000)).toBeNull();
    expect(judgeBurst(five.map((_, i) => row(i, "buy", 150, 90)), 1_000_000)).toBeNull();
    expect(judgeBurst([...five, row(9, "sell", 5000)], 1_000_000)).toBeNull();
  });
});
