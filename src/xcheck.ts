// Jenis centang akun X lewat FxTwitter (pihak ketiga, gratis). Centang bisa dibeli dan akunnya bisa dipinjam.
import { getJson } from "./feeds";

export type Badge = "emas" | "biru" | "abu" | "tanpa";
export interface XInfo { badge: Badge; followers: number; at: number }
export interface XState { accounts: Record<string, XInfo>; coins: Record<string, { symbol: string; handle: string; mcap: number; at: number }> }
export const newX = (): XState => ({ accounts: {}, coins: {} });
export const upgradeX = (r: any): XState => (r?.accounts && r.coins ? r : newX());

const failed = new Map<string, number>();
export const resetX = () => failed.clear();
const handleOf = (url: string) => url.split("/").pop()!.toLowerCase();

export function parseProfile(d: any, now: number): XInfo | null {
  const u = d?.user ?? d?.profile ?? d, v = u?.verification;
  if (!v && typeof u?.followers !== "number") return null;
  const badge: Badge = !v?.verified ? "tanpa" : v.type === "organization" ? "emas" : v.type === "government" ? "abu" : "biru";
  return { badge, followers: Number(u.followers) || 0, at: now };
}

/** Ingat koin yang punya akun X (24 jam, paling banyak 80). */
export function xTrack(st: XState, list: Iterable<{ mint: string; symbol: string; mcap: number; x?: string }>, now: number) {
  for (const m of list) if (m.x) st.coins[m.mint] = { symbol: m.symbol, handle: handleOf(m.x), mcap: m.mcap, at: now };
  const keep = Object.entries(st.coins).filter(([, c]) => now - c.at < 86_400_000).sort((a, b) => b[1].at - a[1].at).slice(0, 80);
  st.coins = Object.fromEntries(keep);
  const used = new Set(keep.map(([, c]) => c.handle));
  st.accounts = Object.fromEntries(Object.entries(st.accounts).filter(([h]) => used.has(h)));
}

/** Satu akun per siklus; hasil disimpan 24 jam, kegagalan dicoba lagi setelah 30 menit. */
export async function xTick(st: XState, errors: string[], now: number) {
  const handle = Object.values(st.coins).map((c) => c.handle).find((h) => !(st.accounts[h] && now - st.accounts[h].at < 86_400_000) && (failed.get(h) ?? 0) < now);
  if (!handle) return;
  failed.set(handle, now + 30 * 60_000);
  if (failed.size > 500) failed.delete(failed.keys().next().value!);
  try {
    const info = parseProfile(await getJson(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}`, { headers: { "user-agent": "VantaTrade/2.9" } }, { attempts: 1 }), now);
    if (info) st.accounts[handle] = info;
  } catch { errors.push("centang X: sumber tidak menjawab"); }
}

/** Centang hanya menambah skor bila website proyek menautkan balik ke akun yang sama. */
export function xPoints(st: XState, x: string | undefined, linked: boolean): number {
  const badge = x && linked ? st.accounts[handleOf(x)]?.badge : undefined;
  return badge === "emas" || badge === "abu" ? 10 : badge === "biru" ? 3 : 0;
}

/** Daftar untuk dashboard. `shared` = jumlah koin yang memakai akun yang sama. */
export function xList(st: XState) {
  const coins = Object.entries(st.coins);
  return coins.flatMap(([mint, c]) => {
    const a = st.accounts[c.handle];
    return a ? [{ mint, symbol: c.symbol, handle: c.handle, mcap: c.mcap, badge: a.badge, followers: a.followers, shared: coins.filter(([, o]) => o.handle === c.handle).length }] : [];
  }).sort((a, b) => b.followers - a.followers);
}
