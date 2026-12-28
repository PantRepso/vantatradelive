import { describe, it, expect } from "vitest";
import { analyzeTrade, summarizePostmortems, type MarketSnapshot } from "../src/postmortem";
import { newModel, modelAdjustment, adjustedEntryScore, upgradeModel } from "../src/model";
import { entryLearningTarget } from "../src/brain";

const snap = (overrides: Partial<MarketSnapshot> = {}): MarketSnapshot => ({
  at: 1_000, price: 1, liq: 50_000, mcap: 100_000, buys: 70, sells: 30,
  vol5: 20_000, chg5: 8, buyVol5: 14_000, sellVol5: 6_000, ...overrides,
});

describe("AI post-mortem", () => {
  it("mendeteksi pelemahan pembeli dan tekanan volume jual dari snapshot", () => {
    const entry = snap();
    const later = snap({ at: 61_000, price: 0.8, liq: 32_000, buys: 35, sells: 65, buyVol5: 5_000, sellVol5: 15_000 });
    const report = analyzeTrade({ ret: -0.22, mfe: 0.03, mae: -0.24, entry, snapshots: [entry, later], now: 70_000 });
    const codes = report.causes.map((c) => c.code);
    expect(codes).toContain("buyer_fade");
    expect(codes).toContain("sell_volume_pressure");
    expect(codes).toContain("liquidity_drawdown");
    expect(codes).toContain("deep_adverse_move");
  });

  it("tidak mengarang kondisi entry untuk posisi lama tanpa entry snapshot", () => {
    const report = analyzeTrade({ ret: -0.1, mfe: 0.01, mae: -0.12, snapshots: [snap({ at: 60_000 })] });
    expect(report.causes.map((c) => c.code)).not.toContain("weak_buy_breadth");
    expect(report.causes.map((c) => c.code)).not.toContain("fast_entry_momentum");
  });

  it("merangkum pola tanpa memasukkan trade yang belum dianalisis", () => {
    const a = analyzeTrade({ ret: -0.1, mfe: 0, mae: -0.2, entry: snap({ buys: 30, sells: 70 }), snapshots: [] });
    const summary = summarizePostmortems([{ ret: -0.1, postmortem: a }, { ret: 0.2 }]);
    expect(summary.analyzed).toBe(1);
    expect(summary.patterns.some((p) => p.code === "weak_buy_breadth")).toBe(true);
  });
});

describe("model entry soft influence", () => {
  it("membuang model v3 yang dilatih saat MC dan FDV masih tercampur", () => {
    const old = { ...newModel(), v: 3, n: 4000, pos: 2000 };
    const clean = upgradeModel(old);
    expect(clean.v).toBe(4);
    expect(clean.n).toBe(0);
    expect(clean.pos).toBe(0);
  });

  it("tidak memberi pengaruh sebelum model tervalidasi", () => {
    const model = newModel();
    const market = { price: 1, liq: 50_000, mcap: 100_000, buys: 70, sells: 30, vol5: 20_000, chg5: 8, ageMin: 10 } as any;
    expect(modelAdjustment(model, market)).toBe(0);
    expect(adjustedEntryScore(0.6, model, market)).toBe(0.6);
  });

  it("membatasi pengaruh model tervalidasi pada rentang +/- 3 poin", () => {
    const model = newModel();
    model.n = 3_000; model.pos = 1_500; model.all = [3_000, 100]; model.pick = [150, 12];
    model.w.fill(4);
    const market = { price: 1, liq: 50_000, mcap: 100_000, buys: 70, sells: 30, vol5: 20_000, chg5: 8, ageMin: 10 } as any;
    expect(Math.abs(modelAdjustment(model, market))).toBeLessThanOrEqual(0.03);
    expect(adjustedEntryScore(0.5, model, market)).toBeLessThanOrEqual(0.53);
  });
});


describe("entry learning target", () => {
  it("tidak menyalahkan entry yang sempat punya MFE besar hanya karena exit berakhir rugi", () => {
    expect(entryLearningTarget(-0.2, 0.4)).toBeGreaterThan(0);
    expect(entryLearningTarget(-0.2, 0)).toBeLessThan(0);
  });
});
