import { describe, it, expect, beforeEach } from "vitest";
import { DEFAULTS } from "../src/brain";
import { track, momentumGate, flowGate, earlyExit, resetMomentum } from "../src/momentum";
import { PumpStream } from "../src/feeds";

const cfg = { ...DEFAULTS, confirmSec: 90 };
const m = (price: number, o: any = {}) => ({ mint: "A", symbol: "A", price, liq: 30_000, mcap: 1e5, buys: 80, sells: 40, vol5: 5000, chg5: 10, ageMin: 10, ...o });
const feed = (prices: number[]) => { prices.forEach((p, i) => track(m(p), i * 15_000)); return (prices.length - 1) * 15_000; };
beforeEach(resetMomentum);

describe("momentum", () => {
  const up = [1, 1.01, 1.02, 1.02, 1.03, 1.04, 1.05];
  it("menunggu pengamatan, lalu meloloskan tren naik", () => {
    expect(momentumGate(m(1), cfg, 0)).toBe("mengamati momentum");
    const now = feed(up);
    expect(momentumGate(m(1.05), cfg, now)).toBeNull();
    expect(momentumGate(m(1.05, { buys: 40, sells: 80 }), cfg, now)).toBe("penjual masih dominan");
    expect(momentumGate(m(1.05, { liq: 20_000 }), cfg, now)).toBe("likuiditas turun");
  });
  it("menolak pisau jatuh", () => expect(momentumGate(m(0.9), cfg, feed([1, 1.1, 1.2, 1.1, 1, 0.95, 0.9]))).not.toBeNull());
  it("arus dan potong dini", () => {
    expect(flowGate({ stats5m: { buyVolume: 1, sellVolume: 2 } })).toBe("volume jual lebih besar");
    expect(earlyExit(m(1), 30_000, -0.16, 30, 15)).toBe("stop loss");
    expect(earlyExit(m(1, { buys: 10, sells: 40 }), 30_000, -0.08, 2, 15)).toBe("potong dini: tekanan jual");
    expect(earlyExit(m(1), 30_000, -0.05, 2, 15)).toBeNull();
  });
  it("antrean koin lahir kosong bila belum ada pesan", () => expect(new PumpStream().ripe()).toEqual([]));
});
