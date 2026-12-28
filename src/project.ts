// Jalur "proyek": token yang punya website dan akun X, dan website-nya tampak berisi aplikasi.
// Hanya mode bayangan: sinyal diukur dan diberitahukan, saldo tidak pernah disentuh.
import { RULES, netReturn, type Market } from "./brain";
import { newTally3, addResult, type Tally3 } from "./lanes";

export const PROYEK = {
  maxAgeMin: 3 * 24 * 60,          // token lebih tua dari ini tidak diikuti
  minMcap: 15_000, maxMcap: 3_000_000,
  // Pantauan
  watchHours: 24, maxWatch: 120, perCycle: 30,
  // Sinyal
  buyShare: 0.55, minVol5: 2_000,
  // Jual "runner": separuh dijual di 2x, sisanya mengikuti puncak
  takeAt: 1.0, takePart: 0.5, trail: 0.35, sl: 0.35, maxHoldMin: 24 * 60,
  maxSignals: 20, cooldownMin: 24 * 60, keepDone: 200, needSignals: 100,
};

export type SiteKind = "aplikasi" | "promosi" | "tidak bisa dinilai";
export interface SiteResult { kind: SiteKind; hits: string[]; at: number; ai?: string; text?: string }
export interface ProjectWatch { site: string; x: string; at: number; symbol?: string }
export interface ProjectSignal {
  mint: string; symbol: string; site: string; x: string; openedAt: number; entry: number; entryMcap: number; liq: number; last: number; lastAt: number;
  peak: number; miss: number; spike?: boolean; size: number; extra: number; half?: number;
  priceSrc?: string; pool?: string; doubt?: { at: number; up: boolean; src: string; seen: number };
}
export interface ProjectDone { mint: string; symbol: string; site: string; x: string; openedAt: number; closedAt: number; ret: number; peak: number; reason: string }
export interface ProjectRow { mint: string; symbol: string; site: string; x: string; mcap: number; liq: number; ageMin: number; verdict: string; hits: string; status: string }
export interface Project {
  watch: Record<string, ProjectWatch>; sites: Record<string, SiteResult>; cool: Record<string, number>;
  signals: ProjectSignal[]; done: ProjectDone[]; stat: Tally3; scan: ProjectRow[]; rot: number;
}
export const newProject = (): Project => ({ watch: {}, sites: {}, cool: {}, signals: [], done: [], stat: newTally3(), scan: [], rot: 0 });

export function upgradeProject(raw: any): Project {
  const base = newProject();
  const record = (v: any): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
  if (!record(raw)) return base;
  const keep = <T>(v: any, ok: (x: any) => boolean) => Object.fromEntries(Object.entries(record(v) ? v : {}).filter(([, x]) => ok(x))) as Record<string, T>;
  const num = (x: any) => (Number.isFinite(x) ? x : 0);
  return {
    watch: keep<ProjectWatch>(raw.watch, (w) => record(w) && !!siteUrl(w.site) && !!xUrl(w.x) && Number.isFinite(w.at)),
    sites: keep<SiteResult>(raw.sites, (s) => record(s) && Array.isArray(s.hits) && Number.isFinite(s.at) && typeof s.kind === "string"),
    cool: keep<number>(raw.cool, (t) => Number.isFinite(t)),
    signals: (Array.isArray(raw.signals) ? raw.signals : []).filter((g: any) => record(g) && typeof g.mint === "string" && typeof g.symbol === "string"
      && !!siteUrl(g.site) && !!xUrl(g.x) && g.entry > 0 && [g.entry, g.last, g.liq, g.size, g.openedAt, g.lastAt].every(Number.isFinite))
      .map((g: any) => ({ ...g, peak: num(g.peak), miss: num(g.miss), extra: num(g.extra), entryMcap: num(g.entryMcap) })),
    done: (Array.isArray(raw.done) ? raw.done : []).filter((d: any) => record(d) && typeof d.mint === "string" && [d.ret, d.openedAt, d.closedAt].every(Number.isFinite)).slice(0, PROYEK.keepDone),
    stat: { n: Math.max(0, num(raw.stat?.n)), wins: Math.max(0, num(raw.stat?.wins)), sum: num(raw.stat?.sum) },
    scan: Array.isArray(raw.scan) ? raw.scan.filter(record).slice(0, 40) as ProjectRow[] : [],
    rot: num(raw.rot),
  };
}

/* ---------- tautan ---------- */
// Domain ini bukan website proyek: media sosial, launchpad, chart, dan pengumpul tautan.
const NOT_A_SITE = ["x.com", "twitter.com", "t.me", "telegram.org", "discord.gg", "discord.com", "youtube.com", "youtu.be", "tiktok.com", "instagram.com", "facebook.com",
  "reddit.com", "linktr.ee", "pump.fun", "dexscreener.com", "solscan.io", "github.com", "medium.com", "wikipedia.org", "google.com"];
const under = (host: string, list: string[]) => list.some((d) => host === d || host.endsWith("." + d));

/** Hanya alamat https ke domain publik biasa. Alamat IP, port khusus, dan nama lokal ditolak. */
export function siteUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 300) return null;
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
    if (!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(host) || /\.(local|localhost|internal|lan|home|arpa)$/.test(host) || under(host, NOT_A_SITE)) return null;
    u.hash = "";
    return u.href;
  } catch { return null; }
}

/** Hanya akun X (profil). Tautan cuitan, komunitas, atau pencarian bukan bukti proyek punya akun. */
export function xUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !["x.com", "twitter.com", "www.x.com", "www.twitter.com"].includes(u.hostname.toLowerCase())) return null;
    const m = u.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
    return m && !["i", "home", "search", "intent", "share", "hashtag"].includes(m[1].toLowerCase()) ? `https://x.com/${m[1]}` : null;
  } catch { return null; }
}

/** Ambil website dan akun X dari bentuk DexScreener (`info` pada pair, atau `links` pada profil). */
export function projectLinks(websites: unknown, socials: unknown): { site?: string; x?: string } {
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const site = list(websites).map((w) => siteUrl(w?.url)).find(Boolean);
  const x = list(socials).map((s) => xUrl(s?.url)).find(Boolean);
  return { ...(site ? { site } : {}), ...(x ? { x } : {}) };
}

/* ---------- isi website ---------- */
const APP: [string, RegExp][] = [
  ["connect wallet", /connect\s*(your\s*)?wallet|wallet-?adapter|walletmodal/i],
  ["buka aplikasi", /\b(launch|open|enter)\s+(the\s+)?(app|terminal|dashboard)\b/i],
  ["swap/bridge/stake", /\b(swap|bridge|stake)\s+(now|tokens?|your|native|sol|assets?)\b|>\s*(swap|bridge|stake)\s*</i],
  ["dashboard", />\s*(dashboard|explorer|leaderboard|terminal)\s*</i],
  ["form masukan", /<(input|textarea|select)\b/i],
];
// Dokumentasi dan kode hanya dihitung dari HTML: bundel JavaScript penuh tautan milik pustaka.
const PROOF: [string, RegExp][] = [
  ["dokumentasi", /href=["'][^"']*(\/docs\b|\/\/docs\.|whitepaper|gitbook)/i],
  ["GitHub", /href=["']https:\/\/github\.com\/[\w.-]+/i],
];
const BUY_ONLY = /how\s*to\s*buy|buy\s+on\s+pump|tokenomics|to\s+the\s+moon|join\s+the\s+(cult|army|community)/i;

/** Perkiraan dari teks, bukan bukti fiturnya benar-benar berfungsi. */
export function judgeSite(html: string, script = ""): Omit<SiteResult, "at"> {
  const hits = [
    ...APP.filter(([name, re]) => re.test(html) || (name !== "form masukan" && name !== "dashboard" && re.test(script))).map(([n]) => n),
    ...PROOF.filter(([, re]) => re.test(html)).map(([n]) => n),
  ];
  const text = html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const appLike = hits.some((h) => h !== "dokumentasi" && h !== "GitHub");
  if (appLike && hits.length >= 2) return { kind: "aplikasi", hits };
  // Halaman yang dirakit JavaScript tidak bisa dibaca tanpa browser.
  if (text.length < 200) return { kind: "tidak bisa dinilai", hits };
  if (BUY_ONLY.test(text)) hits.push("panduan beli/hype");
  return { kind: "promosi", hits };
}

export async function readLimited(res: Response, max: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let out = "", size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    size += value.length; out += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  return out;
}

/** Ikuti paling banyak dua pengalihan, dan setiap tujuan diperiksa ulang. */
export async function safeGet(url: string, signal: AbortSignal): Promise<{ res: Response; url: string }> {
  let at = url;
  for (let hop = 0; hop < 3; hop++) {
    const res = await fetch(at, { redirect: "manual", signal, headers: { accept: "text/html,*/*", "user-agent": "VantaTrade-site-check/2.4" } });
    const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!to) return { res, url: at };
    const next = siteUrl(new URL(to, at).href);
    if (!next) throw new Error("pengalihan ke alamat yang tidak diizinkan");
    at = next;
  }
  throw new Error("terlalu banyak pengalihan");
}

/** Satu halaman, ditambah satu bundel JavaScript dari domain yang sama bila halamannya belum cukup jelas. */
export async function checkSite(site: string, now = Date.now(), x?: string): Promise<SiteResult> {
  const signal = AbortSignal.timeout(5_000);
  const unknown = (why: string): SiteResult => ({ kind: "tidak bisa dinilai", hits: [why], at: now });
  try {
    const page = await safeGet(site, signal);
    if (!page.res.ok) return unknown(`HTTP ${page.res.status}`);
    const html = await readLimited(page.res, 200_000);
    let result = judgeSite(html);
    if (result.kind !== "aplikasi") {
      const src = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js[^"']*)["']/gi)].map((m) => {
        try { return new URL(m[1], page.url); } catch { return null; }
      }).find((u) => u && u.origin === new URL(page.url).origin);
      if (src) {
        const js = await safeGet(src.href, signal);
        if (js.res.ok) result = judgeSite(html, await readLimited(js.res, 400_000));
      }
    }
    const handle = x?.split("/").pop();
    if (handle) result.hits.push(new RegExp(`(x|twitter)\\.com/${handle}\\b`, "i").test(html) ? "X tertaut di website" : "X tidak tertaut di website");
    const text = html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return { ...result, at: now, ...(text.length >= 200 ? { text: text.slice(0, 2500) } : {}) };
  } catch (e) { return unknown(String(e instanceof Error ? e.message : e).slice(0, 60)); }
}

const siteTtl = (r: SiteResult) => (r.kind === "tidak bisa dinilai" ? 30 * 60_000 : 6 * 3600_000);
export const siteResult = (p: Project, site: string, now: number) => { const r = p.sites[site]; return r && now - r.at < siteTtl(r) ? r : undefined; };

/* ---------- pantauan ---------- */
export function admit(p: Project, mint: string, site: string | undefined, x: string | undefined, now: number, symbol?: string) {
  if (!site || !x || (p.cool[mint] ?? 0) > now) return;
  const old = p.watch[mint];
  if (old) { if (symbol) old.symbol = symbol; return; } // waktu pantau dihitung dari pertama kali ditemukan
  p.watch[mint] = { site, x, at: now, ...(symbol ? { symbol } : {}) };
}

/** Buang yang kedaluwarsa dan yang website-nya hanya promosi. Saat penuh, yang berupa aplikasi dipertahankan. */
export function prune(p: Project, now: number) {
  p.cool = Object.fromEntries(Object.entries(p.cool).filter(([, t]) => t > now));
  const rank = (w: ProjectWatch) => { const k = siteResult(p, w.site, now)?.kind; return k === "aplikasi" ? 3 : k === undefined ? 2 : 1; };
  const alive = Object.entries(p.watch).filter(([, w]) => now - w.at < PROYEK.watchHours * 3600_000 && siteResult(p, w.site, now)?.kind !== "promosi")
    .sort((a, b) => rank(b[1]) - rank(a[1]) || b[1].at - a[1].at).slice(0, PROYEK.maxWatch);
  p.watch = Object.fromEntries(alive);
  const used = new Set(alive.map(([, w]) => w.site));
  const sites = Object.entries(p.sites).filter(([k, r]) => now - r.at < siteTtl(r)).sort((a, b) => Number(used.has(b[0])) - Number(used.has(a[0])) || b[1].at - a[1].at);
  p.sites = Object.fromEntries(sites.slice(0, 200));
}

/** Website berikutnya yang perlu diperiksa (satu per siklus). */
export function nextSite(p: Project, now: number): string | undefined {
  return Object.values(p.watch).sort((a, b) => b.at - a.at).find((w) => !siteResult(p, w.site, now))?.site;
}

/** Mint yang harganya ditanyakan siklus ini, digilir. */
export function rotate(p: Project): string[] {
  const all = Object.keys(p.watch);
  if (all.length <= PROYEK.perCycle) return all;
  const at = p.rot % all.length;
  p.rot = at + PROYEK.perCycle;
  return [...all, ...all].slice(at, at + PROYEK.perCycle);
}

/* ---------- sinyal ---------- */
export function gateProject(m: Market, minLiq: number): string | null {
  if (!(m.price > 0)) return "tanpa harga";
  if (m.ageMin < RULES.minAgeMin) return "terlalu baru";
  if (m.ageMin > PROYEK.maxAgeMin) return "terlalu tua";
  if (!(m.liq >= minLiq)) return "likuiditas kurang";
  if (!m.mcapSource) return "marketcap tidak terverifikasi";
  if (!(m.mcap >= PROYEK.minMcap && m.mcap <= PROYEK.maxMcap)) return "marketcap di luar rentang";
  if (m.buys + m.sells < RULES.minTx5) return "sedang sepi, tetap dipantau";
  if (m.sells < RULES.minSells) return "belum ada penjual (risiko honeypot)";
  if (m.vol5 < PROYEK.minVol5) return "volume kecil, tetap dipantau";
  if (!(m.buys / (m.buys + m.sells) >= PROYEK.buyShare)) return "porsi beli kurang";
  if (m.chg5 <= RULES.maxDrop5) return "harga sedang anjlok";
  if (m.chg5 >= RULES.maxPump5) return "lonjakan terlalu ekstrem";
  return null;
}

/**
 * Perbarui satu sinyal dengan harga terbaru. Mengembalikan hasil akhir bila sinyal selesai.
 * gone = data hilang cukup lama (dianggap rug).
 */
export function step(g: ProjectSignal, gone: boolean, now: number): { ret: number; reason: string } | null {
  const gain = gone ? -1 : g.last / g.entry - 1;
  g.peak = Math.max(g.peak, gain);
  const value = gone ? -1 : netReturn(g.entry, g.last, g.liq, g.size, g.extra);
  const end = (reason: string) => ({ reason, ret: g.half === undefined ? value : PROYEK.takePart * g.half + (1 - PROYEK.takePart) * value });
  if (gone) return end("data hilang (dianggap rug)");
  if (g.liq < 1000) return end("likuiditas ditarik");
  if (g.half === undefined && gain >= PROYEK.takeAt) g.half = value;
  if (g.half !== undefined && 1 + gain <= (1 + g.peak) * (1 - PROYEK.trail)) return end("separuh di 2x, sisa trailing");
  if (g.half === undefined && gain <= -PROYEK.sl) return end("stop loss");
  return (now - g.openedAt) / 60_000 >= PROYEK.maxHoldMin ? end("batas waktu") : null;
}

export function finish(p: Project, g: ProjectSignal, result: { ret: number; reason: string }, now: number) {
  addResult(p.stat, result.ret);
  p.done.unshift({ mint: g.mint, symbol: g.symbol, site: g.site, x: g.x, openedAt: g.openedAt, closedAt: now, ret: result.ret, peak: g.peak, reason: result.reason });
  p.done.length = Math.min(p.done.length, PROYEK.keepDone);
}
