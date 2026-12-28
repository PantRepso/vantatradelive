// Jalur Hype Komunitas: aturan dari riwayat trade pemilik. Hanya simulasi.
// Komunitas: CA ada di website bertema komunitas + ada akun X -> beli bila MC < 7K dan belum pernah 10K.
// Centang emas: akun X emas (atau website di profilnya) menyebut CA -> beli bila MC < 30K dan belum pernah 32K.
import type { Market, Settings } from "./brain";
import { getJson, jupiter, isMint } from "./feeds";
import { siteUrl, safeGet, readLimited } from "./project";
import { readCurves, deriveBondingCurveAddress, type Curve } from "./early";
import type { Intel } from "./intel";

export const HYPE = {
  newMaxMin: 60,                       // "koin baru": umur maksimum
  tp: 0.6, sl: 0.35, maxHoldMin: 60,   // keluar (asumsi, bukan bagian aturan pemilik)
  maxWatch: 90, linksPerCycle: 6, checksPerCycle: 2, requests: 20,
  retryMs: [0, 10_000, 20_000, 40_000, 90_000, 180_000, 300_000, 600_000],
  waitMs: 4_000,                       // lebih lama dari ini, pengecekan lanjut di latar belakang
};
const SOL = "So11111111111111111111111111111111111111112";

export type HypePath = "komunitas" | "emas";
export interface Birth2 { mint: string; symbol: string; curve?: string; uri?: string; at: number }
export interface Cand {
  mint: string; symbol: string; born: number; fromBirth: boolean; curve?: string; pool?: string; uri?: string; uriDone?: boolean;
  site?: string; x?: string; post?: string; mcap: number; price: number; liq: number; peak: number; done?: boolean;
  next: number; tries: number; status: string; ok?: { path: HypePath; why: string; recheck?: boolean };
}
export interface Hype { cands: Record<string, Cand>; log: { mint: string; symbol: string; at: number; status: string; mcap: number; peak: number }[]; gone: Record<string, number>; rot: number }
export const newHype = (): Hype => ({ cands: {}, log: [], gone: {}, rot: 0 });
export const upgradeHype = (r: any): Hype => (r?.cands && Array.isArray(r.log) && r.gone ? { ...newHype(), ...r } : newHype());

const busy = new Set<string>();
let solCache = { at: 0, usd: 0 };
export const resetHype = () => { busy.clear(); solCache = { at: 0, usd: 0 }; };

type Budget = { left: number };
const take = (b: Budget, n = 1) => (b.left >= n ? ((b.left -= n), true) : false);

/* ---------- tautan ---------- */
/** Akun X dari tautan profil ATAU tautan cuitan (pump.fun sering memakai tautan cuitan). */
export function xRef(raw: unknown): { x: string; post?: string } | null {
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/status\/(\d+))?\/?(?:[?#].*)?$/i)
    ?? raw.trim().match(/^@([A-Za-z0-9_]{1,15})$/);
  if (!m || ["i", "home", "search", "intent", "share", "hashtag"].includes(m[1].toLowerCase())) return null;
  return { x: m[1].toLowerCase(), ...(m[2] ? { post: m[2] } : {}) };
}
function addLinks(c: Cand, site: unknown, x: unknown) {
  const before = `${c.site}|${c.x}`;
  const s = siteUrl(site), r = xRef(x);
  if (s && !c.site) c.site = s;
  if (r && !c.x) { c.x = r.x; c.post = r.post; }
  // Tautan baru: periksa lagi segera dengan jatah penuh.
  if (`${c.site}|${c.x}` !== before) { c.next = 0; c.tries = 0; }
}

/* ---------- aturan ---------- */
export const limits = (path: HypePath, cfg: Settings) => path === "emas"
  ? { buy: cfg.emasBuy, dead: cfg.emasDead } : { buy: cfg.hypeBuy, dead: cfg.hypeDead };

export function decide(path: HypePath, c: { mcap: number; peak: number; born: number }, cfg: Settings, now: number): { buy: boolean; final: boolean; why: string } {
  const r = limits(path, cfg), k = (v: number) => `${Math.round(v / 100) / 10}K`;
  if (Math.max(c.peak, c.mcap) >= r.dead) return { buy: false, final: true, why: `sudah pernah tembus ${k(r.dead)} (puncak ${k(Math.max(c.peak, c.mcap))})` };
  if (now - c.born > HYPE.newMaxMin * 60_000) return { buy: false, final: true, why: "bukan koin baru lagi" };
  if (!(c.mcap > 0)) return { buy: false, final: false, why: "menunggu harga" };
  if (c.mcap >= r.buy) return { buy: false, final: false, why: `MC ${k(c.mcap)}, menunggu di bawah ${k(r.buy)}` };
  return { buy: true, final: false, why: `MC ${k(c.mcap)}` };
}

export const hypeExit = (gain: number, heldMin: number) => gain <= -HYPE.sl ? "stop loss" : gain >= HYPE.tp ? "take profit" : heldMin >= HYPE.maxHoldMin ? "batas waktu" : null;

/** CA harus utuh (bukan bagian dari teks base58 yang lebih panjang). Huruf besar/kecil dibedakan. */
export const hasCa = (text: string, mint: string) => isMint(mint) && new RegExp(`(?<![1-9A-HJ-NP-Za-km-z])${mint}(?![1-9A-HJ-NP-Za-km-z])`).test(text);

const THEMES = [
  /\b(charit(?:y|able)|donat(?:e|es|ed|ion|ions)|fundrais\w*|philanthrop\w*)\b/gi,
  /\b(animals?|rescued?|shelters?|wildlife|sanctuary|endangered|strays?|puppy|puppies|kittens?|zoo)\b/gi,
  /\b(children|orphans?|cancer|hospital|veterans?|disaster relief|homeless|humanitarian)\b/gi,
  /\b(reforest\w*|conservation|save the (?:ocean|forest|planet)|plant(?:ing)? trees)\b/gi,
  /\b(community[\s-]*(?:take ?over|driven|owned|led)|movement|CTO)\b/gi,
];
/** Minimal dua kata tema yang berbeda, supaya satu kata umum tidak cukup. */
export function theme(text: string): string[] {
  const found = new Set(THEMES.flatMap((re) => [...text.matchAll(re)].map((m) => m[0].toLowerCase())));
  return found.size >= 2 ? [...found].slice(0, 4) : [];
}

/* ---------- website ---------- */
const visible = (html: string) => {
  const meta = [...html.matchAll(/<meta\b[^>]*content=["']([^"']{10,400})["']/gi)].map((m) => m[1]).join(" ");
  return `${meta} ${html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " ")}`.replace(/\s+/g, " ").slice(0, 20_000);
};

/** HTML dulu, lalu bundel JavaScript secara paralel, terakhir pembaca yang merender halaman. */
export async function checkCaSite(site: string, mint: string, budget: Budget): Promise<{ ca: boolean; tema: string[]; x?: string; reached: boolean }> {
  const out = { ca: false, tema: [] as string[], x: undefined as string | undefined, reached: false };
  if (!take(budget)) return out;
  let text = "";
  try {
    const signal = AbortSignal.timeout(4_000), page = await safeGet(site, signal);
    if (page.res.ok) {
      const html = await readLimited(page.res, 300_000);
      out.reached = true; out.ca = hasCa(html, mint); text = visible(html);
      const link = [...html.matchAll(/href=["'](https?:\/\/(?:www\.)?(?:x|twitter)\.com\/[^"']+)["']/gi)].map((m) => xRef(m[1])).find(Boolean);
      out.x = link?.x;
      if (!out.ca) {
        const origin = new URL(page.url).origin;
        const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js[^"']*)["']/gi)]
          .map((m) => { try { return new URL(m[1], page.url); } catch { return null; } })
          .filter((u): u is URL => !!u && u.origin === origin).slice(0, 3).filter(() => take(budget));
        const found = await Promise.all(scripts.map(async (u) => {
          try { const js = await safeGet(u.href, signal); return js.res.ok && hasCa(await readLimited(js.res, 600_000), mint); } catch { return false; }
        }));
        out.ca = found.some(Boolean);
      }
    }
  } catch { /* lanjut ke pembaca */ }
  out.tema = theme(text);
  // Halaman yang dirakit JavaScript atau memblokir bot: minta versi yang sudah dirender.
  if ((!out.ca || !out.tema.length) && take(budget)) {
    try {
      const res = await fetch(`https://r.jina.ai/${site}`, { signal: AbortSignal.timeout(7_000) });
      if (res.ok) {
        const page = await readLimited(res, 200_000);
        out.reached = true; out.ca ||= hasCa(page, mint); out.tema = theme(`${text} ${page}`);
      }
    } catch { /* tetap pakai hasil langsung */ }
  }
  return out;
}

/* ---------- akun X ---------- */
const DENY = /\b(scam|fake|not (?:ours|our|affiliated|official)|no affiliation|impersonat\w*|beware|do ?n[o']t buy|phishing|hacked)\b/i;
export interface XProfile { gold: boolean; bio: string; site?: string }

async function xGet(env: any, path: string, budget: Budget): Promise<any> {
  if (!take(budget)) throw new Error("jatah permintaan habis");
  return getJson(`${env?.X_API_BASE || "https://api.fxtwitter.com"}${path}`, { headers: { "user-agent": "VantaTrade/2.9" } }, { attempts: 1, timeout: 4_000, ttl: 60_000 });
}
export function parseX(d: any): XProfile | null {
  const u = d?.user ?? d?.profile;
  if (!u || typeof u.followers !== "number") return null;
  return { gold: u.verification?.verified === true && u.verification.type === "organization",
    bio: JSON.stringify([u.description, u.raw_description, u.website?.url]), site: u.website?.url };
}
/** Hanya cuitan milik akun itu sendiri: repost dan kutipan orang lain tidak dihitung. */
export function postsWithCa(statuses: any[], handle: string, mint: string): "ya" | "dibantah" | "tidak" {
  const own = statuses.filter((s) => String(s?.author?.screen_name).toLowerCase() === handle && !s.reposted_by)
    .map((s) => ({ text: String(s.text ?? ""), all: JSON.stringify([s.text, s.raw_text]) })).filter((s) => hasCa(s.all, mint));
  return !own.length ? "tidak" : own.some((s) => DENY.test(s.text)) ? "dibantah" : "ya";
}

/* ---------- pemeriksaan satu koin ---------- */
type Result = { ok: { path: HypePath; why: string; recheck?: boolean } } | { fail: string; final?: boolean };

export async function verifyCand(c: Cand, env: any, budget: Budget): Promise<Result> {
  let xSeen = false, note = "";
  if (c.x) {
    const prof = parseX(await xGet(env, `/2/profile/${c.x}`, budget).catch(() => null));
    if (!prof) return { fail: "akun X tidak bisa dicek" };
    xSeen = true;
    if (prof.gold) {
      if (hasCa(prof.bio, c.mint)) return { ok: { path: "emas", why: `CA ada di profil @${c.x} (centang emas)` } };
      const [list, one] = await Promise.all([
        xGet(env, `/2/profile/${c.x}/statuses?count=20`, budget).catch(() => null),
        c.post ? xGet(env, `/2/status/${c.post}`, budget).catch(() => null) : null,
      ]);
      const said = postsWithCa([...(list?.results ?? []), one?.status].filter(Boolean), c.x, c.mint);
      if (said === "dibantah") return { fail: `@${c.x} membantah koin ini`, final: true };
      if (said === "ya") return { ok: { path: "emas", why: `@${c.x} (centang emas) menulis CA` } };
      // Website diambil dari profil akun emas, BUKAN dari metadata koin yang bisa dipalsukan.
      const own = siteUrl(prof.site);
      if (own && (await checkCaSite(own, c.mint, budget)).ca) return { ok: { path: "emas", why: `CA ada di website resmi @${c.x} (centang emas)` } };
      note = `@${c.x} centang emas tetapi tidak menyebut CA; `;
    }
  }
  if (!c.site) return { fail: `${note}belum ada website` };
  const site = await checkCaSite(c.site, c.mint, budget);
  if (!site.reached) return { fail: `${note}website tidak bisa dibuka` };
  if (!site.ca) return { fail: `${note}CA tidak ada di website` };
  if (!site.tema.length) return { fail: `${note}website bukan tema komunitas` };
  if (!xSeen) {
    if (!site.x || !parseX(await xGet(env, `/2/profile/${site.x}`, budget).catch(() => null))) return { fail: "akun X belum ditemukan" };
    c.x = site.x;
  }
  return { ok: { path: "komunitas", why: `CA di website, tema ${site.tema.join("/")}, X @${c.x}`, ...(note ? { recheck: true } : {}) } };
}

/* ---------- penyedia data ---------- */
async function uriLinks(c: Cand, budget: Budget) {
  const cid = c.uri?.match(/\/ipfs\/([A-Za-z0-9]+)/)?.[1];
  const urls = [...new Set([c.uri, cid && `https://dweb.link/ipfs/${cid}`])].filter((u): u is string => !!u && /^https:\/\/([a-z0-9-]+\.)+[a-z]{2,}\//i.test(u));
  if (!urls.length) { c.uriDone = true; return; }
  if (!take(budget, urls.length)) return;
  c.uriDone = true;
  try {
    // Gateway IPFS sering lambat: pakai yang menjawab lebih dulu.
    const d: any = await Promise.any(urls.map(async (u) => {
      const res = await fetch(u, { signal: AbortSignal.timeout(3_000) });
      if (!res.ok) throw new Error("gagal");
      return JSON.parse(await readLimited(res, 30_000));
    }));
    addLinks(c, d.website, d.twitter);
  } catch { /* penyedia lain menyusul */ }
}

/** Satu permintaan per penyedia untuk sampai 30 koin sekaligus. */
async function batchLinks(list: Cand[], env: any, budget: Budget, now: number) {
  if (!list.length || !take(budget, 2)) return;
  const byMint = new Map(list.map((c) => [c.mint, c])), ids = list.map((c) => c.mint).join(",");
  await Promise.allSettled([
    getJson(`https://api.dexscreener.com/tokens/v1/solana/${ids}`, {}, { attempts: 1, timeout: 4_000 }).then((pairs: any[]) => {
      // Pool dengan likuiditas terbesar diproses terakhir sehingga angkanya yang dipakai.
      for (const p of [...pairs].sort((a, b) => (a.liquidity?.usd ?? 0) - (b.liquidity?.usd ?? 0))) {
        const c = byMint.get(p.baseToken?.address);
        if (!c) continue;
        addLinks(c, p.info?.websites?.[0]?.url, p.info?.socials?.find((s: any) => s.type === "twitter")?.url);
        if (p.pairCreatedAt) c.born = Math.min(c.born, p.pairCreatedAt);
        if (!c.curve && p.marketCap > 0) {
          c.pool = p.pairAddress; c.mcap = Number(p.marketCap); c.price = Number(p.priceUsd) || 0; c.liq = Number(p.liquidity?.usd) || 0;
          c.peak = Math.max(c.peak, c.mcap);
        }
      }
    }),
    jupiter(`search?query=${ids}`, env?.JUPITER_API_KEY).then((tokens) => {
      for (const t of tokens) { const c = byMint.get(t.id); if (c) addLinks(c, t.website, t.twitter); }
    }),
  ]);
}

/** pump.fun dan GeckoTerminal: tautan tambahan dan puncak MC sejak lahir. null = riwayat tidak bisa dibaca. */
export async function history(c: Cand, supply: number, budget: Budget): Promise<number | null> {
  const peaks: number[] = [];
  const jobs: Promise<unknown>[] = [];
  if (take(budget)) jobs.push(getJson(`https://frontend-api-v3.pump.fun/coins/${c.mint}`, {}, { attempts: 1, timeout: 3_000 }).then((d: any) => {
    addLinks(c, d?.website, d?.twitter);
    if (d?.created_timestamp > 0) c.born = Math.min(c.born, d.created_timestamp);
    if (d?.usd_market_cap > 0) c.peak = Math.max(c.peak, Number(d.usd_market_cap)); // cek silang dengan MC versi pump.fun
    if (d?.ath_market_cap > 0) peaks.push(Number(d.ath_market_cap));
  }));
  const pool = c.curve ?? c.pool;
  if (pool && take(budget)) jobs.push(getJson(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool}/ohlcv/minute?limit=100&currency=usd`, {}, { attempts: 1, timeout: 3_000 }).then((d: any) => {
    const high = Math.max(0, ...(d?.data?.attributes?.ohlcv_list ?? []).map((r: number[]) => Number(r[2]) || 0));
    if (high > 0) peaks.push(high * supply);
  }));
  await Promise.allSettled(jobs);
  return peaks.length ? Math.max(...peaks) : null;
}

async function solUsd(env: any, budget: Budget, now: number): Promise<number> {
  if (now - solCache.at < 60_000 && solCache.usd > 0) return solCache.usd;
  if (!take(budget)) return 0;
  try {
    const t = (await jupiter(`search?query=${SOL}`, env?.JUPITER_API_KEY)).find((x) => x.id === SOL);
    if (t?.usdPrice > 0) solCache = { at: now, usd: Number(t.usdPrice) };
  } catch {
    try {
      const p = await getJson(`https://api.dexscreener.com/tokens/v1/solana/${SOL}`, {}, { attempts: 1 });
      const usd = Number(p.find((x: any) => x.baseToken?.address === SOL && /USD/.test(x.quoteToken?.symbol))?.priceUsd);
      if (usd > 0) solCache = { at: now, usd };
    } catch { /* tanpa harga SOL tidak ada keputusan */ }
  }
  // Harga lama maksimal 5 menit.
  return now - solCache.at < 300_000 ? solCache.usd : 0;
}

export const curveMarket = (mint: string, symbol: string, curve: string, c: Curve, sol: number, born: number, now: number): Market => ({
  mint, symbol, price: c.price * sol, liq: 2 * c.vsol * sol, liqSrc: "kurva on-chain", mcap: c.price * sol * (c.supply ?? 1e9), mcapSource: "kurva on-chain",
  buys: 0, sells: 0, vol5: 0, chg5: 0, ageMin: (now - born) / 60_000, dex: "pumpfun", pool: curve,
});

/** Harga posisi hype langsung dari kurva, supaya koin yang belum diindeks aggregator tidak dianggap hilang. */
export async function curvePrices(list: { mint: string; symbol: string; openedAt: number; pool?: string }[], env: any, errors: string[], now: number): Promise<Market[]> {
  const onCurve = new Map<string, (typeof list)[number]>();
  for (const p of list) if (p.pool && (await deriveBondingCurveAddress(p.mint)) === p.pool) onCurve.set(p.pool, p);
  if (!onCurve.size) return [];
  const budget = { left: 5 }, sol = await solUsd(env, budget, now);
  if (!sol) return [];
  const curves = await readCurves([...onCurve.keys()], new Map([...onCurve].map(([k, p]) => [k, p.mint])), env, errors);
  return [...onCurve].flatMap(([curve, p]) => { const c = curves.get(curve); return c && !c.complete && c.vsol >= 25 ? [curveMarket(p.mint, p.symbol, curve, c, sol, p.openedAt, now)] : []; });
}

/* ---------- siklus ---------- */
export function drop(h: Hype, c: Cand, why: string, now: number) {
  delete h.cands[c.mint];
  h.gone[c.mint] = now + 6 * 3600_000;
  if (c.site || c.x) { h.log.unshift({ mint: c.mint, symbol: c.symbol, at: now, status: why, mcap: c.mcap, peak: c.peak }); h.log.length = Math.min(h.log.length, 30); }
}

export interface Ready { cand: Cand; path: HypePath; why: string; market: Market }

/** Terima koin baru, perbarui harga, periksa website/X. Mengembalikan koin yang memenuhi aturan beli. */
export async function hypeTick(h: Hype, births: Birth2[], intel: Intel, cfg: Settings, env: any, errors: string[], now: number, background?: (job: Promise<unknown>) => void): Promise<Ready[]> {
  const budget: Budget = { left: HYPE.requests };
  h.gone = Object.fromEntries(Object.entries(h.gone).filter(([, t]) => t > now).slice(-2000));
  const add = (mint: string, symbol: string, born: number, fromBirth: boolean) =>
    isMint(mint) && !h.gone[mint] ? (h.cands[mint] ??= { mint, symbol, born, fromBirth, mcap: 0, price: 0, liq: 0, peak: 0, next: 0, tries: 0, status: "baru" }) : undefined;
  for (const b of births) {
    const c = add(b.mint, b.symbol, b.at, true);
    if (c) { c.curve ??= b.curve; c.uri ??= b.uri; }
  }
  // Koin lain (launchpad mana pun) yang tautannya sudah terlihat di DexScreener, Jupiter, atau pump.fun.
  for (const r of Object.values(intel)) {
    if (now - r.first > HYPE.newMaxMin * 60_000) continue;
    const site = r.links.find((l) => l.p === "web")?.url, x = r.links.find((l) => l.p === "x")?.url;
    if (!site && !x) continue;
    const c = h.cands[r.mint] ?? add(r.mint, r.symbol ?? "?", r.first, false);
    if (c) addLinks(c, site, x);
  }
  // Umur habis, lalu batasi: yang sudah punya tautan dan paling baru dipertahankan.
  for (const c of Object.values(h.cands)) if (now - c.born > HYPE.newMaxMin * 60_000) drop(h, c, "bukan koin baru lagi", now);
  const rank = (c: Cand) => (c.ok ? 2 : c.site || c.x ? 1 : 0);
  for (const c of Object.values(h.cands).sort((a, b) => rank(b) - rank(a) || b.born - a.born).slice(HYPE.maxWatch)) delete h.cands[c.mint];
  const all = Object.values(h.cands);
  if (!all.length) return [];

  for (const c of all) if (!c.curve && c.mint.endsWith("pump")) c.curve = (await deriveBondingCurveAddress(c.mint)) ?? undefined;
  const fresh = all.filter((c) => c.uri && !c.uriDone).sort((a, b) => b.born - a.born).slice(0, HYPE.linksPerCycle);
  await Promise.all(fresh.map((c) => uriLinks(c, budget)));
  // Koin tanpa kurva: harga lama dibuang; yang sudah lolos verifikasi ditanyakan lebih dulu.
  for (const c of all) if (!c.curve) c.mcap = 0;
  const first = all.filter((c) => c.ok && !c.curve), unlinked = all.filter((c) => !first.includes(c) && (!c.site || !c.x || !c.curve));
  const at = unlinked.length ? h.rot % unlinked.length : 0;
  h.rot = at + 30;
  await batchLinks([...first, ...unlinked.slice(at), ...unlinked.slice(0, at)].slice(0, 30), env, budget, now);

  // Harga semua koin berkurva: satu permintaan RPC.
  const sol = await solUsd(env, budget, now);
  const onCurve = all.filter((c) => c.curve && h.cands[c.mint]).slice(0, 100);
  const supply = new Map<string, number>();
  if (sol && onCurve.length && take(budget)) {
    const curves = await readCurves(onCurve.map((c) => c.curve!), new Map(onCurve.map((c) => [c.curve!, c.mint])), env, errors);
    for (const c of onCurve) {
      const k = curves.get(c.curve!);
      if (!k) { c.mcap = 0; continue; } // tidak terbaca = tidak boleh dipakai membeli
      // Kurva SOL pump.fun selalu punya >= 30 SOL virtual. Di bawah itu berarti pasangan lain: MC-nya akan salah hitung.
      if (k.vsol < 25) { c.mcap = 0; c.status = "kurva bukan pasangan SOL"; continue; }
      if (k.complete) { drop(h, c, "kurva sudah lulus (MC jauh di atas batas)", now); continue; }
      const m = curveMarket(c.mint, c.symbol, c.curve!, k, sol, c.born, now);
      c.price = m.price; c.mcap = m.mcap; c.liq = m.liq; c.peak = Math.max(c.peak, m.mcap); supply.set(c.mint, k.supply ?? 1e9);
    }
  }
  // Sudah melewati batas tertinggi: tidak perlu diperiksa sama sekali.
  for (const c of Object.values(h.cands)) if (c.peak >= (c.x ? Math.max(cfg.emasDead, cfg.hypeDead) : cfg.hypeDead)) drop(h, c, `sudah pernah tembus batas (puncak ${Math.round(c.peak / 100) / 10}K)`, now);

  const due = Object.values(h.cands).filter((c) => !c.ok && (c.site || c.x) && c.next <= now && !busy.has(c.mint))
    .sort((a, b) => a.tries - b.tries || b.born - a.born).slice(0, HYPE.checksPerCycle);
  const jobs = due.map(async (c) => {
    busy.add(c.mint);
    try {
      const r = await verifyCand(c, env, budget);
      if ("ok" in r) { c.ok = r.ok; c.status = r.ok.why; }
      else if (r.final) drop(h, c, r.fail, now);
      else {
        c.status = r.fail; c.tries++;
        const wait = HYPE.retryMs[c.tries];
        if (wait === undefined) drop(h, c, r.fail, now); else c.next = now + wait;
      }
    } catch (e) { errors.push(`hype: ${String(e).slice(0, 100)}`); c.next = now + 15_000; }
    finally { busy.delete(c.mint); }
  });
  const work = Promise.all(jobs);
  if (background) { background(work); await Promise.race([work, new Promise((r) => setTimeout(r, HYPE.waitMs))]); }
  else await work;

  const ready: Ready[] = [];
  for (const c of Object.values(h.cands)) {
    if (!c.ok) continue;
    let d = decide(c.ok.path, c, cfg, now);
    if (d.buy) {
      // Cek riwayat tepat sebelum beli: lonjakan di antara dua pembacaan tidak boleh terlewat.
      const peak = await history(c, supply.get(c.mint) ?? 1e9, budget);
      if (peak !== null) c.peak = Math.max(c.peak, peak);
      else if (!c.fromBirth) { c.status = "riwayat MC tidak bisa diverifikasi"; continue; }
      d = decide(c.ok.path, c, cfg, now);
    }
    c.status = `${c.ok.why} · ${d.why}`;
    // Akun emasnya belum menyebut CA: di atas batas komunitas masih bisa lolos lewat jalur emas, jadi periksa lagi.
    if (!d.buy && c.ok.recheck && c.peak < cfg.emasDead && now - c.born <= HYPE.newMaxMin * 60_000) { c.ok = undefined; c.next = now + 20_000; continue; }
    if (d.final) drop(h, c, d.why, now);
    else if (d.buy && c.price > 0) ready.push({ cand: c, path: c.ok.path, why: `${c.ok.why}, ${d.why}`,
      market: { mint: c.mint, symbol: c.symbol, price: c.price, liq: c.liq, liqSrc: c.curve ? "kurva on-chain" : "DexScreener", mcap: c.mcap, mcapSource: c.curve ? "kurva on-chain" : "DexScreener",
        buys: 0, sells: 0, vol5: 0, chg5: 0, ageMin: (now - c.born) / 60_000, ...(c.curve ? { dex: "pumpfun", pool: c.curve } : { pool: c.pool }) } });
  }
  return ready;
}
