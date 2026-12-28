// Model 13.153 parameter (regresi logistik: 8 sinyal x 6 rentang + semua pasangan dan tiga serangkai), belajar dari sampel.
import type { Market } from "./brain";
import { volSurge, type Lane } from "./lanes";
const OLD_PARAMS = 1 + 8 * 6 + 28 * 36;
export const PARAMS = OLD_PARAMS + 56 * 216;
export interface Model { v: 4; w: number[]; g: number[]; n: number; pos: number; all: [number, number]; pick: [number, number] }
export const newModel = (): Model => ({ v: 4, w: Array(PARAMS).fill(0), g: Array(PARAMS).fill(0), n: 0, pos: 0, all: [0, 0], pick: [0, 0] });

/** Jaga agar model yang tersimpan dari versi lama/tidak lengkap tidak merusak tampilan dashboard. */
export function upgradeModel(raw: any): Model {
  const base = newModel();
  // Model versi lama belajar dengan label lain, jadi tidak dipakai lagi.
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.v !== 4) return base;
  const num = (v: any, fallback: number) => typeof v === "number" && Number.isFinite(v) ? v : fallback;
  // Model 1.057 lama menempati indeks yang sama, jadi hasil belajarnya dibawa dan sisanya mulai dari nol.
  const vector = (value: any, fallback: number[]) => Array.isArray(value) && (value.length === PARAMS || value.length === OLD_PARAMS)
    ? fallback.map((f, i) => num(value[i], f)) : fallback;
  const pair = (value: any, fallback: [number, number]): [number, number] => Array.isArray(value) && value.length >= 2
    ? [num(value[0], fallback[0]), num(value[1], fallback[1])] : fallback;
  return {
    v: 4, w: vector(raw.w, base.w), g: vector(raw.g, base.g),
    n: Math.max(0, num(raw.n, 0)), pos: Math.max(0, num(raw.pos, 0)),
    all: pair(raw.all, base.all), pick: pair(raw.pick, base.pick),
  };
}


// Model Kebangkitan punya ukuran sama, tetapi dua sinyal terakhirnya umur (skala hari) dan lonjakan volume.
function ids(m: Omit<Market, "mint" | "symbol">, lane: Lane): number[] {
  const tx = m.buys + m.sells, lg = (x: number) => Math.log10(1 + Math.max(0, x || 0));
  const b = [(lg(m.liq) - 3) / 3, (lg(m.mcap) - 3.5) / 3, lg(tx) / 3, m.buys / (tx || 1), lg(m.vol5) / 5,
    (m.chg5 + 50) / 100,
    ...(lane === "bangkit" ? [lg(m.ageMin) / 4.7, volSurge(m as Market) / 6] : [lg(m.ageMin) / 3.2, m.vol5 / (m.liq || 1)])].map((x) => Math.min(5, Math.max(0, Math.floor((x || 0) * 6))));
  const out = [0, ...b.map((v, i) => 1 + i * 6 + v)];
  for (let i = 0, p = 0; i < 8; i++) for (let j = i + 1; j < 8; j++, p++) out.push(49 + p * 36 + b[i] * 6 + b[j]);
  for (let i = 0, t = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) for (let k = j + 1; k < 8; k++, t++) out.push(OLD_PARAMS + t * 216 + b[i] * 36 + b[j] * 6 + b[k]);
  return out;
}
const prob = (md: Model, id: number[]) => 1 / (1 + Math.exp(-id.reduce((s, i) => s + md.w[i], 0)));
export const approve = (md: Model, m: Market, lane: Lane = "baru") => prob(md, ids(m, lane)) > 1.3 * ((md.pos + 1) / (md.n + 10));

/**
 * Model sampel hanya memberi pengaruh kecil pada skor setelah lulus validasi.
 * Ia tidak boleh menjadi gerbang veto mandiri: keselamatan dan risk limit tetap
 * menjadi hard gate, sedangkan model memberi nudge terbatas +/- 0,03.
 */
export function modelAdjustment(md: Model | undefined, m: Market, lane: Lane = "baru"): number {
  if (!md || !ready(md)) return 0;
  const baseline = (md.pos + 1) / (md.n + 2);
  const predicted = prob(md, ids(m, lane));
  return Math.max(-0.03, Math.min(0.03, (predicted - baseline) * 0.08));
}

export function adjustedEntryScore(brainScore: number, md: Model | undefined, m: Market, lane: Lane = "baru"): number {
  return Math.max(0, Math.min(1, brainScore + modelAdjustment(md, m, lane)));
}
/** Model dianggap tervalidasi untuk penyesuaian skor kecil setelah mengungguli baseline out-of-sample. */
export const ready = (md: Model) => md.n >= 2000 && md.pick[0] >= 100 && md.pick[1] / md.pick[0] > Math.max(0.02, md.all[1] / md.all[0]);

/** Tebak dulu, baru belajar: statistik all/pick selalu berasal dari data yang belum dilihat. */
export function train(md: Model, m: Omit<Market, "mint" | "symbol">, ret: number, eligible: boolean, lane: Lane = "baru") {
  const id = ids(m, lane), p = prob(md, id), picked = p > 1.3 * ((md.pos + 1) / (md.n + 10)), capped = Math.min(3, Math.max(-1, ret)) - 0.03; // potong perkiraan biaya
  if (eligible) for (const s of picked ? [md.all, md.pick] : [md.all]) { s[0] = s[0] * 0.999 + 1; s[1] = s[1] * 0.999 + capped; }
  const y = capped > 0 ? 1 : 0, err = y - p;
  for (const i of id) { md.g[i] += err * err; md.w[i] *= 0.999; md.w[i] += (0.02 * err) / Math.sqrt(md.g[i] + 1); }
  md.n++; md.pos += y;
}
