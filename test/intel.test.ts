import { describe, it, expect } from "vitest";
import { classify, collect, mergeIntel, intelStatus, Intel } from "../src/intel";

const M = "So11111111111111111111111111111111111111112";

describe("intelijen token", () => {
  it("menormalkan X dan menolak tautan bukan profil", () => {
    expect(classify("http://www.twitter.com/Abc?s=20")).toEqual({ p: "x", url: "https://x.com/abc" });
    expect(classify("https://x.com/abc/status/1")).toBeNull();
    expect(classify("javascript:alert(1)")).toBeNull();
    expect(classify("https://127.0.0.1/a")).toBeNull();
  });
  it("menggabungkan website dan X dari sumber berbeda, lalu menandai konflik", () => {
    const s: Intel = {};
    collect(M, "jupiter", ["https://proyek.io"]); mergeIntel(s, 1);
    expect(intelStatus(s[M])).toBe("website saja, X belum diketahui");
    collect(M, "dexscreener", [{ url: "https://x.com/proyek" }]); mergeIntel(s, 2);
    expect(intelStatus(s[M])).toBe("website + X");
    collect(M, "pumpfun", ["https://lain.io"]); mergeIntel(s, 3);
    expect(intelStatus(s[M])).toBe("konflik antar tautan");
  });
});
