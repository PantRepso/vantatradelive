// Daftar "Danger": koin ramai yang gagal pemeriksaan keamanan. Hanya untuk dilihat; tidak pernah dibeli bot.
import { RULES, type Market } from "./brain";

export const DANGER = { max: 40, keepMs: 24 * 3600_000, auditEveryMs: 30_000, auditBatch: 60, perCycle: 20 };

export interface DangerItem {
  mint: string; symbol: string; why: string; at: number; mcapAt: number; priceAt: number;
  price: number; mcap: number; mcapVerified?: boolean; mcapSource?: string; mcapAtVerified?: boolean; mcapAtSource?: string; peak: number; liq: number; ageMin: number; lastAt: number; dev: number | null; top: number | null;
}
export interface Danger { items: DangerItem[]; auditAt: number; rot: number }
export const newDanger = (): Danger => ({ items: [], auditAt: 0, rot: 0 });

export function upgradeDanger(raw: any): Danger {
  const items = (Array.isArray(raw?.items) ? raw.items : []).filter((d: any) => d && typeof d.mint === "string" && typeof d.symbol === "string" && typeof d.why === "string"
    && [d.at, d.mcapAt, d.priceAt, d.price, d.mcap, d.peak, d.liq, d.ageMin, d.lastAt].every(Number.isFinite)).slice(0, DANGER.max);
  return { items: items.map((i: any) => ({ ...i, mcapVerified: i.mcapVerified === true, mcapAtVerified: i.mcapAtVerified === true,
    ...(typeof i.mcapSource === "string" ? { mcapSource: i.mcapSource } : {}), ...(typeof i.mcapAtSource === "string" ? { mcapAtSource: i.mcapAtSource } : {}) })),
    auditAt: Number.isFinite(raw?.auditAt) ? raw.auditAt : 0, rot: Number.isFinite(raw?.rot) ? raw.rot : 0 };
}

/** Penolakan karena data belum ada atau sumber mati bukan bukti koinnya berbahaya. */
export const isDanger = (why: string) => !/belum (tersedia|lengkap)|RugCheck mati|tidak bisa diperiksa|kurang dari 50/.test(why);

/** Semua tanda bahaya dari data Jupiter (ambang sama dengan saringan beli). Kosong = tidak ada tanda. */
export function auditFlags(t: any): string[] {
  const a = t?.audit, out: string[] = [];
  if (!a) return out;
  if (a.isSus) out.push("ditandai mencurigakan oleh Jupiter");
  if (a.mintAuthorityDisabled === false) out.push("mint authority masih aktif");
  if (a.freezeAuthorityDisabled === false) out.push("freeze authority masih aktif");
  if (a.devBalancePercentage > 10) out.push(`dev masih memegang ${Math.round(a.devBalancePercentage)}%`);
  if (a.topHoldersPercentage > 40) out.push(`10 pemegang teratas menguasai ${Math.round(a.topHoldersPercentage)}%`);
  if (a.devMints > 100) out.push("pembuat sudah meluncurkan ratusan token");
  return out;
}

const percent = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

export function addDanger(d: Danger, m: Market, why: string, now: number, t?: any) {
  if (!isDanger(why) || !(m.price > 0) || d.items.some((i) => i.mint === m.mint)) return;
  const verified = m.mcap > 0 && !!m.mcapSource;
  d.items.unshift({ mint: m.mint, symbol: m.symbol, why, at: now, mcapAt: m.mcap, mcapAtVerified: verified, ...(verified ? { mcapAtSource: m.mcapSource } : {}), priceAt: m.price, price: m.price, mcap: m.mcap, mcapVerified: verified, ...(verified ? { mcapSource: m.mcapSource } : {}), peak: m.price,
    liq: m.liq, ageMin: m.ageMin, lastAt: now, dev: percent(t?.audit?.devBalancePercentage), top: percent(t?.audit?.topHoldersPercentage) });
  d.items.length = Math.min(d.items.length, DANGER.max);
}

/** Perbarui harga dan buang yang sudah lewat 24 jam. */
export function refreshDanger(d: Danger, map: Map<string, Market>, now: number) {
  d.items = d.items.filter((i) => now - i.at < DANGER.keepMs);
  for (const i of d.items) {
    const m = map.get(i.mint);
    if (!m || !(m.price > 0)) continue;
    i.price = m.price; i.mcapVerified = m.mcap > 0 && !!m.mcapSource;
    if (i.mcapVerified) { i.mcap = m.mcap; i.mcapSource = m.mcapSource; }
    i.peak = Math.max(i.peak, m.price); i.ageMin = m.ageMin; i.lastAt = now;
    if (!m.noLiq) i.liq = m.liq;
  }
}

/** Mint yang harganya ditanyakan siklus ini, digilir. */
export function rotateDanger(d: Danger): string[] {
  const all = d.items.map((i) => i.mint);
  if (all.length <= DANGER.perCycle) return all;
  const at = d.rot % all.length;
  d.rot = at + DANGER.perCycle;
  return [...all, ...all].slice(at, at + DANGER.perCycle);
}

/** Koin yang cukup ramai untuk diperiksa pemegangnya, tanpa batas marketcap atas maupun batas lonjakan harga. */
export const busy = (m: Market, minLiq: number, minMcap: number) =>
  m.price > 0 && !!m.mcapSource && m.mcap > 0 && m.liq >= minLiq && m.mcap >= minMcap && m.ageMin <= RULES.maxAgeMin && m.buys + m.sells >= RULES.minTx5;
