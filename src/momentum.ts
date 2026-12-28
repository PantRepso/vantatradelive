// Konfirmasi momentum sebelum beli dan potong rugi dini. Riwayat pendek hanya di memori.
import type { Market, Settings } from "./brain";

type Tick = { at: number; price: number; liq: number; src?: string };
const ticks = new Map<string, Tick[]>();

export function track(m: Market, now: number) {
  if (!(m.price > 0)) return;
  const list = ticks.get(m.mint) ?? [], last = list[list.length - 1];
  if (last && now - last.at < 3_000) return;
  list.push({ at: now, price: m.price, liq: m.noLiq ? 0 : m.liq, src: m.liqSrc });
  while (list.length && now - list[0].at > 20 * 60_000) list.shift();
  ticks.set(m.mint, list);
}
export const dropTicks = (keep: Set<string>) => { for (const k of ticks.keys()) if (!keep.has(k)) ticks.delete(k); };
export const resetMomentum = () => ticks.clear();

/** null = arah gerak mendukung beli. confirmSec 0 mematikan gerbang ini. */
export function momentumGate(m: Market, cfg: Settings, now: number): string | null {
  if (!cfg.confirmSec) return null;
  const span = cfg.confirmSec * 1000, win = (ticks.get(m.mint) ?? []).filter((t) => now - t.at <= span * 2);
  if (win.length < 4 || now - win[0].at < span) return "mengamati momentum";
  if (m.buys / (m.buys + m.sells || 1) < cfg.minBuyShare / 100) return "penjual masih dominan";
  const move = m.price / win[0].price - 1;
  if (move < 0.01) return "harga belum naik";
  if (move > 0.35) return "naik terlalu tajam, tunggu koreksi";
  if (m.price < Math.max(...win.map((t) => t.price)) * 0.92) return "sedang turun dari puncak";
  const recent = win.filter((t) => now - t.at <= 30_000);
  if (recent.length > 1 && m.price < recent[0].price * 0.98) return "30 detik terakhir melemah";
  if (m.noLiq) return "likuiditas turun";
  const same = win.filter((t) => t.src === m.liqSrc && t.liq > 0);
  if (!same.length) return "menunggu data likuiditas";
  if (m.liq < Math.max(...same.map((t) => t.liq)) * 0.95) return "likuiditas turun";
  if (m.chg5 < 0) return "tren 5 menit turun";
  if (m.chg5 > 80) return "sudah naik terlalu jauh";
  if (m.vol1h && m.ageMin >= 60 && m.vol5 < (m.vol1h / 12) * 0.7) return "volume meredup";
  return null;
}

/** Arus 5 menit dari Jupiter (ikut dalam data audit). Tanpa data: hanya gerbang harga yang berlaku. */
export function flowGate(t: any): string | null {
  const s = t?.stats5m;
  if (!s) return null;
  if (s.sellVolume > (s.buyVolume ?? 0)) return "volume jual lebih besar";
  if (s.numNetBuyers < 0) return "lebih banyak penjual bersih";
  if (s.holderChange < -1) return "pemegang berkurang";
  if (s.liquidityChange < -8) return "likuiditas ditarik bertahap";
  return null;
}

/**
 * Patokan likuiditas per sumber. DexScreener, Jupiter, dan GeckoTerminal menghitung likuiditas secara berbeda
 * (bisa selisih setengahnya untuk pool yang sama), jadi angka hanya boleh dibandingkan dengan sumber yang sama.
 * Bacaan pertama dari sumber baru menjadi patokan, bukan dianggap penurunan. 0 = belum ada patokan.
 */
export function liqBaseline(refs: Record<string, number>, m: Market): number {
  if (m.noLiq) return 0;
  const key = m.liqSrc ?? "";
  if (!(refs[key] > 0) && m.liq > 0) refs[key] = m.liq;
  return refs[key] ?? 0;
}

/** Keluar lebih cepat daripada stop loss profil. maxSl dalam persen. entryLiq: patokan dari sumber yang sama dengan m. */
export function earlyExit(m: Market, entryLiq: number, gain: number, heldMin: number, maxSl: number): string | null {
  if (gain <= -maxSl / 100) return "stop loss";
  if (gain < 0 && !m.noLiq && entryLiq > 0 && m.liq < entryLiq * 0.8) return "likuiditas turun tajam";
  const tx = m.buys + m.sells;
  return heldMin <= 10 && gain <= -0.07 && tx >= 10 && m.buys / tx < 0.45 ? "potong dini: tekanan jual" : null;
}
