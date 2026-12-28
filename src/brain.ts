// Otak bot: agen penilai, gerbang kualitas, profil TP/SL, pengaturan, dan pembelajaran. Fungsi murni.
import { GUARDS, newRadar, type Radar } from "./guard";
export const AGENTS = ["momentum", "arus_beli", "keramaian", "likuiditas", "volume", "keamanan", "kesegaran"] as const;
export const EXITS = [
  { name: "Scalp +30/-15", tp: 0.3, sl: 0.15, trail: 0 },
  { name: "Swing +60/-25", tp: 0.6, sl: 0.25, trail: 0 },
  { name: "Moon +150/-35", tp: 1.5, sl: 0.35, trail: 0 },
  { name: "Trailing +40, ikut 18%", tp: 0.4, sl: 0.2, trail: 0.18 },
];

/** Pengaturan yang boleh diubah dari dashboard. */
export const DEFAULTS = {
  sizeUsd: 10, maxOpen: 5, maxDailyLoss: 50, lossStreak: 4, cooldownMin: 30, maxHoldMin: 60,
  threshold: 0.55, explore: 0.1, guard: 4, minLiq: 10_000, minMcap: 15_000, maxMcap: 2_000_000,
  // Jalur (1 = hidup), modal jalur Kebangkitan (dikunci sampai terbukti), slippage tambahan mode pesimis (%).
  laneBaru: 1, laneBangkit: 1, bangkitModal: 0, extraSlip: 0, laneProyek: 1,
  // Konfirmasi momentum (detik, 0 = mati), porsi beli minimum (%), batas stop loss (%), skor kepercayaan minimum.
  confirmSec: 90, minBuyShare: 55, maxSl: 15, minTrust: 45, laneAwal: 1,
  // Jalur Hype Komunitas (aturan pemilik). hypeOnly = 1: hanya jalur ini yang memakai saldo.
  laneHype: 1, hypeOnly: 1, hypeBuy: 7_000, hypeDead: 10_000, emasBuy: 30_000, emasDead: 32_000,
};
export type Settings = typeof DEFAULTS;
export const LIMITS: Record<keyof Settings, [number, number]> = {
  sizeUsd: [1, 500], maxOpen: [1, 10], maxDailyLoss: [5, 1000], lossStreak: [0, 20], cooldownMin: [0, 240], maxHoldMin: [5, 1440],
  threshold: [0.3, 0.9], explore: [0, 0.3], guard: [0, 4], minLiq: [1000, 10_000_000], minMcap: [0, 100_000_000], maxMcap: [10_000, 1_000_000_000],
  laneBaru: [0, 1], laneBangkit: [0, 1], bangkitModal: [0, 1], extraSlip: [0, 3], laneProyek: [0, 1],
  confirmSec: [0, 600], minBuyShare: [50, 80], maxSl: [8, 35], minTrust: [0, 90], laneAwal: [0, 1],
  laneHype: [0, 1], hypeOnly: [0, 1], hypeBuy: [1000, 100_000], hypeDead: [2000, 200_000], emasBuy: [5000, 500_000], emasDead: [6000, 1_000_000],
};
export const INTEGERS: (keyof Settings)[] = ["maxOpen", "lossStreak", "guard", "laneBaru", "laneBangkit", "bangkitModal", "laneProyek", "laneAwal", "laneHype", "hypeOnly"];

/** Aturan tetap. */
export const RULES = { minAgeMin: 3, maxAgeMin: 1440, minTx5: 30, minSells: 3, minVol5: 300, maxDrop5: -30, maxPump5: 300,
  startUsd: 1000, fee: 0.01, lr: 0.15, ...DEFAULTS };

/** Gabungkan input ke pengaturan lama. Melempar Error bila ada nilai di luar batas. */
export function mergeSettings(input: unknown, base: Settings = DEFAULTS): Settings {
  const out: Settings = { ...DEFAULTS, ...base };
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    if (obj[key] === undefined) continue;
    const v = obj[key], [min, max] = LIMITS[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max || (INTEGERS.includes(key) && !Number.isInteger(v)))
      throw new Error(`${key} harus ${INTEGERS.includes(key) ? "bilangan bulat " : ""}antara ${min} dan ${max}`);
    out[key] = v;
  }
  if (out.minMcap >= out.maxMcap) throw new Error("minMcap harus lebih kecil dari maxMcap");
  return out;
}

export interface Market { mint: string; symbol: string; price: number; liq: number; mcap: number; fdv?: number; mcapSource?: string; buys: number; sells: number; vol5: number; chg5: number; ageMin: number;
  dex?: string; est?: boolean; noLiq?: boolean; liqSrc?: string; vol1h?: number; chg1h?: number; buyVol5?: number; sellVol5?: number; pool?: string; site?: string; x?: string }
export interface Brain { bias: number; w: number[]; trades: number; exits: { n: number; sum: number; wins: number }[];
  guards: { n: number; sum: number; wins: number }[]; radar: Radar }
export const newBrain = (): Brain => ({ bias: 0, w: [0.8, 1.2, 0.6, 0.8, 0.6, 1.5, 0.3], trades: 0, exits: EXITS.map(() => ({ n: 0, sum: 0, wins: 0 })),
  guards: GUARDS.map(() => ({ n: 0, sum: 0, wins: 0 })), radar: newRadar() });

const clamp = (x: number) => Math.min(1, Math.max(0, x || 0));

/** Alasan sebuah token tidak layak dibeli, atau null bila lolos. */
export function gate(m: Market, cfg: Settings = DEFAULTS): string | null {
  if (!(m.price > 0)) return "tanpa harga";
  if (m.ageMin < RULES.minAgeMin) return "terlalu baru";
  if (m.ageMin > RULES.maxAgeMin) return "terlalu tua";
  if (!(m.liq >= cfg.minLiq)) return "likuiditas kurang";
  if (!m.mcapSource) return "marketcap tidak terverifikasi";
  if (!(m.mcap >= cfg.minMcap && m.mcap <= cfg.maxMcap)) return "marketcap di luar rentang";
  if (m.buys + m.sells < RULES.minTx5) return "transaksi sepi";
  if (m.sells < RULES.minSells) return "belum ada penjual (risiko honeypot)";
  if (m.vol5 < RULES.minVol5) return "volume kecil";
  if (m.chg5 <= RULES.maxDrop5) return "harga sedang anjlok";
  if (m.chg5 >= RULES.maxPump5) return "lonjakan terlalu ekstrem";
  return null;
}

/** risk: skor RugCheck ternormalisasi 0..100 (makin tinggi makin berbahaya). */
export function features(m: Market, risk: number): number[] {
  const tx = m.buys + m.sells;
  return [clamp(0.5 + m.chg5 / 60), clamp(m.buys / (tx || 1)), clamp(tx / 300), clamp(m.liq / (m.mcap || 1) / 0.4),
    clamp(m.vol5 / (m.liq || 1)), clamp(1 - risk / 100), clamp(1 - m.ageMin / 360)];
}
export function score(b: Pick<Brain, "bias" | "w">, f: number[]): number {
  return 1 / (1 + Math.exp(-(b.bias + f.reduce((s, x, i) => s + b.w[i] * (x - 0.5) * 2, 0))));
}
/** Skor tertinggi yang mungkin sebelum risiko diketahui; dipakai agar panggilan cek keamanan hemat. */
export const bestScore = (b: Brain, m: Market) => score(b, features(m, b.w[5] >= 0 ? 0 : 100));

/**
 * Belajar dengan target kontinu: profit besar, profit tipis, rugi kecil, dan
 * rugi besar tidak lagi diberi label biner yang sama.
 */
export function learn(b: Pick<Brain, "bias" | "w" | "trades">, f: number[], pnl: number) {
  const bounded = Math.max(-1, Math.min(3, Number.isFinite(pnl) ? pnl : 0));
  const target = 0.5 + 0.5 * Math.tanh(bounded * 2.5);
  const err = target - score(b, f);
  b.bias += RULES.lr * 0.3 * err;
  b.w = b.w.map((w, i) => Math.max(i === 3 || i === 5 ? 0 : -3, Math.min(3, w + RULES.lr * err * (f[i] - 0.5) * 2)));
  b.trades++;
}

/** Entry dinilai dari excursion yang sempat tersedia dan hasil realisasi, bukan exit saja. */
export const entryLearningTarget = (realized: number, mfe: number) =>
  Math.max(-1, Math.min(3, 0.6 * Math.max(0, mfe) + 0.4 * realized));
export function pickExit(b: Brain, rnd = Math.random()): number {
  const untried = b.exits.findIndex((e) => e.n < 5);
  if (untried >= 0) return (b.trades + untried) % EXITS.length;
  if (rnd < 0.15) return Math.floor((rnd / 0.15) * EXITS.length);
  const mean = b.exits.map((e) => e.sum / e.n);
  return mean.indexOf(Math.max(...mean));
}
/** Apakah profil keluar pada harga sekarang? gain/peak = perubahan terhadap harga entry. */
export function exitReason(i: number, gain: number, peak: number, heldMin: number, maxHoldMin = DEFAULTS.maxHoldMin): string | null {
  const x = EXITS[i];
  if (gain <= -x.sl) return "stop loss";
  if (x.trail) { if (peak >= x.tp && (1 + gain) <= (1 + peak) * (1 - x.trail)) return "trailing stop"; }
  else if (gain >= x.tp) return "take profit";
  return heldMin >= maxHoldMin ? "batas waktu" : null;
}
/** Slippage perkiraan: 1% dasar + dampak ukuran order terhadap sisi quote pool. */
export const slippage = (liq: number, size = DEFAULTS.sizeUsd) => Math.min(0.9, 0.01 + size / Math.max(liq / 2, 1));
/** extra: slippage tambahan mode pesimis (0.01 = 1%). */
export const netReturn = (entry: number, price: number, liq: number, size = DEFAULTS.sizeUsd, extra = 0) =>
  Math.max(-1, (price * (1 - Math.min(0.9, slippage(liq, size) + extra))) / entry * (1 - RULES.fee) ** 2 - 1);

/** Angka 0..1 yang tetap untuk satu mint. Eksplorasi diputuskan sekali per token, bukan diundi ulang tiap siklus. */
export function mintDice(mint: string): number {
  let h = 2166136261;
  for (let i = 0; i < mint.length; i++) h = Math.imul(h ^ mint.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10_000) / 10_000;
}
