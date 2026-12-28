import { describe, it, expect } from "vitest";
import { TraderBot } from "../src/bot";
import { fresh } from "../src/engine";
import { newDanger, addDanger, auditFlags, isDanger, refreshDanger, busy, upgradeDanger, DANGER } from "../src/danger";
import type { Market } from "../src/brain";

const m: Market = { mint: "HELP", symbol: "HELP", price: 0.001, liq: 95_000, mcap: 1_860_000, mcapSource: "DexScreener", buys: 3000, sells: 3000, vol5: 480_000, chg5: 141, ageMin: 19 };
const audit = { audit: { mintAuthorityDisabled: true, freezeAuthorityDisabled: true, topHoldersPercentage: 73.7, devBalancePercentage: 66.9, devMints: 1 } };

describe("danger", () => {
  it("menandai koin seperti HELP walau MC di atas batas beli", () => {
    expect(busy(m, 10_000, 15_000)).toBe(true);
    expect(auditFlags(audit)).toEqual(["dev masih memegang 67%", "10 pemegang teratas menguasai 74%"]);
  });
  it("membedakan bahaya dari data yang belum ada", () => {
    for (const why of ["data pemegang belum tersedia", "RugCheck mati, LP tidak bisa diverifikasi", "pemegang kurang dari 50"]) expect(isDanger(why)).toBe(false);
    for (const why of ["RugCheck: Single holder ownership", "likuiditas pool belum dikunci", "tidak ada rute jual"]) expect(isDanger(why)).toBe(true);
  });
  it("tidak menggandakan, memperbarui harga, dan kedaluwarsa 24 jam", () => {
    const d = newDanger();
    addDanger(d, m, "x", 0, audit); addDanger(d, m, "x", 1, audit);
    expect(d.items).toHaveLength(1);
    refreshDanger(d, new Map([["HELP", { ...m, price: 0.003 }]]), 1000);
    refreshDanger(d, new Map([["HELP", { ...m, price: 0.0005, mcap: 0, mcapSource: undefined }]]), 2000);
    expect([d.items[0].price, d.items[0].peak]).toEqual([0.0005, 0.003]);
    expect(d.items[0].mcapVerified).toBe(false);
    const migrated = upgradeDanger(JSON.parse(JSON.stringify(d)));
    expect(migrated.items).toHaveLength(1);
    expect(migrated.items[0].mcapAtVerified).toBe(true);
    expect(migrated.items[0].mcapVerified).toBe(false);
    refreshDanger(d, new Map(), DANGER.keepMs);
    expect(d.items).toHaveLength(0);
  });
});

it("koin Danger tidak tampil di daftar Koin Baru", async () => {
  const s = fresh();
  s.scan = [{ mint: "HELP" }, { mint: "AMAN" }] as any;
  addDanger(s.danger, m, "x", Date.now(), audit);
  const kv = new Map<string, unknown>([["s", s]]);
  const bot: any = new TraderBot({ storage: { get: async (k: string) => kv.get(k), put: async () => {} } });
  expect((await bot.view()).scan.map((c: any) => c.mint)).toEqual(["AMAN"]);
});
