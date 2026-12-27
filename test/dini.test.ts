import { expect, test } from "vitest";
import { diniExit, entryState } from "../src/dini";
import { checkInstructions } from "../src/wallet";

test("rentang entry", () => {
  expect([1999, 2000, 4999, 5000].map(entryState)).toEqual(["tunggu", "beli", "beli", "lewat"]);
});
test("aturan keluar", () => {
  expect(diniExit(0.4999, false)).toBeNull();
  expect(diniExit(0.5, false)).toBe("TAKE_PROFIT_50");
  expect(diniExit(-0.4999, false)).toBeNull();
  expect(diniExit(-0.5, true)).toBe("STOP_LOSS_50");
  expect(diniExit(0.6, true)).toBe("NO_EXTERNAL_BUY_WITHIN_10S");
});
test("program asing ditolak", () => {
  const msg = new Uint8Array([1, 0, 0, 1, ...Array(32).fill(7), ...Array(32).fill(0), 1, 0, 0, 0]);
  expect(() => checkInstructions(msg, "x")).toThrow("tidak diizinkan");
});
