import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const load = (lang: string) => {
  const self: any = { location: { href: `http://x/?lang=${lang}` } };
  runInNewContext(readFileSync("public/i18n.js", "utf8"), { self, URL });
  return self.translateText as (s: string) => string;
};
describe("terjemahan Pemindai", () => {
  it.each(["en", "zh", "es"])("teks utama diterjemahkan (%s)", (lang) => {
    const t = load(lang);
    for (const s of ["Borongan", "Intelijen tautan", "Pengikut", "CA tidak ada di website", "MC 8K, menunggu di bawah 7K",
      "3 wallet membeli ≥$500 dalam 60 detik", "Tanpa modal; tidak membeli otomatis."]) expect(t(s)).not.toBe(s);
  });
  it("status gabungan diterjemahkan per bagian", () => {
    const out = load("en")("@zoo centang emas tetapi tidak menyebut CA; CA tidak ada di website");
    expect(out).toBe("@zoo has a gold check but does not mention the CA; CA is not on the website");
  });
});
