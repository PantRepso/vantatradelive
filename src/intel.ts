// Intelijen token (shadow mode): gabungkan tautan dari banyak sumber per mint. Tidak dipakai untuk trading.
import { siteUrl, xUrl } from "./project";

export type Platform = "web" | "x" | "telegram" | "discord" | "github" | "lain";
export interface Link { p: Platform; url: string; src: string[]; at: number }
export interface IntelRow { mint: string; symbol?: string; links: Link[]; src: string[]; first: number; last: number }
export type Intel = Record<string, IntelRow>;

const CAP = 200, PER_TOKEN = 10;
const buffer = new Map<string, { symbol?: string; found: { p: Platform; url: string; src: string }[]; src: Set<string> }>();

/** Jenis ditentukan dari host, bukan dari nama field provider. null = bukan tautan yang bisa dipakai. */
export function classify(raw: unknown): { p: Platform; url: string } | null {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let u: URL;
  try { u = new URL(raw.trim().replace(/^http:\/\//i, "https://")); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "x.com" || host === "twitter.com") { const x = xUrl(u.href); return x ? { p: "x", url: x.toLowerCase() } : null; }
  u.search = ""; u.hash = "";
  if (host === "t.me") return { p: "telegram", url: u.href };
  if (host === "discord.gg" || host === "discord.com") return { p: "discord", url: u.href };
  if (host === "github.com") return { p: "github", url: u.href };
  const site = siteUrl(u.href);
  return site ? { p: "web", url: site } : /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host) ? { p: "lain", url: u.href } : null;
}

export function collect(mint: unknown, src: string, links: unknown[], symbol?: unknown) {
  if (typeof mint !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) || (!buffer.has(mint) && buffer.size >= 600)) return;
  const e = buffer.get(mint) ?? { found: [], src: new Set<string>() };
  e.src.add(src);
  if (typeof symbol === "string" && symbol) e.symbol = symbol.slice(0, 20);
  for (const l of links) {
    const c = classify(typeof l === "string" ? l : (l as any)?.url);
    if (c && e.found.length < 20 && !e.found.some((f) => f.url === c.url && f.src === src)) e.found.push({ ...c, src });
  }
  buffer.set(mint, e);
}

export function mergeIntel(intel: Intel, now: number) {
  for (const [mint, e] of buffer) {
    const row = intel[mint] ??= { mint, links: [], src: [], first: now, last: now };
    row.last = now; row.symbol = e.symbol ?? row.symbol;
    row.src = [...new Set([...row.src, ...e.src])];
    for (const f of e.found) {
      const old = row.links.find((l) => l.url === f.url);
      if (old) { old.at = now; if (!old.src.includes(f.src)) old.src.push(f.src); }
      else if (row.links.length < PER_TOKEN) row.links.push({ p: f.p, url: f.url, src: [f.src], at: now });
    }
  }
  buffer.clear();
  // Yang punya tautan dipertahankan lebih dulu, lalu yang terbaru.
  const extra = Object.values(intel).sort((a, b) => Number(b.links.length > 0) - Number(a.links.length > 0) || b.last - a.last).slice(CAP);
  for (const r of extra) delete intel[r.mint];
}

/** "belum diketahui" berarti sumber yang dibaca belum memberi tautan, bukan bukti tidak ada. */
export function intelStatus(r: IntelRow): string {
  const hosts = new Set(r.links.filter((l) => l.p === "web").map((l) => new URL(l.url).hostname.replace(/^www\./, "")));
  const handles = new Set(r.links.filter((l) => l.p === "x").map((l) => l.url));
  if (hosts.size > 1 || handles.size > 1) return "konflik antar tautan";
  if (hosts.size && handles.size) return "website + X";
  if (hosts.size) return "website saja, X belum diketahui";
  if (handles.size) return "X saja, website belum diketahui";
  return r.links.length ? "sosial lain saja" : "belum diketahui";
}

export function intelView(intel: Intel) {
  const all = Object.values(intel), has = (r: IntelRow, p: Platform) => r.links.some((l) => l.p === p);
  return {
    total: all.length, web: all.filter((r) => has(r, "web")).length, x: all.filter((r) => has(r, "x")).length,
    both: all.filter((r) => has(r, "web") && has(r, "x")).length,
    rows: all.filter((r) => r.links.length).sort((a, b) => b.first - a.first).slice(0, 60).map((r) => ({ ...r, status: intelStatus(r) })),
  };
}
