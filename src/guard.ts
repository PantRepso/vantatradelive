// Penjaga profit: membaca arah dari volume, transaksi beli/jual, likuiditas, dan harga,
// lalu keluar sebelum untung yang sudah didapat berubah jadi stop loss. Fungsi murni.
import { RULES, slippage, type Market } from "./brain";

export const GUARDS = [
  { name: "Mati", arm: Infinity, keep: 0, weak: 2, cut: 2 },
  { name: "Longgar", arm: 0.25, keep: 0.35, weak: 0.75, cut: 2 },
  { name: "Seimbang", arm: 0.15, keep: 0.5, weak: 0.65, cut: 0.82 },
  { name: "Ketat", arm: 0.1, keep: 0.65, weak: 0.55, cut: 0.72 },
];
export const AUTO = GUARDS.length; // nilai pengaturan "otomatis"
const BALANCED = 2;
const MIN_PROOF = 30; // trade simulasi per varian sebelum mode otomatis berani berganti

export const SIGNALS = ["dominasi_jual", "pembeli_kabur", "volume_surut", "turun_dari_puncak", "arah_harga", "likuiditas_turun"] as const;

/** Radar pelemahan: regresi logistik kecil yang bobotnya diperbarui dari apa yang terjadi sesudahnya. */
export interface Radar { b: number; w: number[]; n: number; hit: number }
export const newRadar = (): Radar => ({ b: -3, w: [1.5, 1, 1, 2, 2, 1], n: 0, hit: 0 });

/** Ingatan pendek per posisi. */
export interface Watch {
  top: { price: number; vol: number; ratio: number; liq: number };
  liqTop?: Record<string, number>; // puncak likuiditas per sumber data
  hist: [number, number][];
  x: number[];
  wk: number;            // peluang arah sedang berbalik turun, 0..1
  ratio?: number | null; // porsi transaksi beli 5 menit terakhir
  strikes: number[];     // hitungan sinyal berturut-turut per varian
  pend?: { t: number; price: number; x: number[] };
}
export const newWatch = (price: number, liq: number, src = ""): Watch =>
  ({ top: { price, vol: 0, ratio: 0, liq }, liqTop: liq > 0 ? { [src]: liq } : {}, hist: [], x: SIGNALS.map(() => 0), wk: 0, strikes: GUARDS.map(() => 0) });

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));
export const weakness = (r: Radar, x: number[]) => 1 / (1 + Math.exp(-(r.b + x.reduce((s, v, i) => s + r.w[i] * v, 0))));

/** Perbarui ingatan posisi dari data pasar terbaru, dan biarkan radar belajar. */
export function observe(w: Watch, r: Radar, m: Market, now: number) {
  const tx = m.buys + m.sells;
  // Sampel transaksi terlalu sedikit tidak bermakna: anggap netral.
  const ratio = tx >= 10 ? m.buys / tx : null;
  const top = w.top;
  w.ratio = ratio;
  top.price = Math.max(top.price, m.price);
  top.vol = Math.max(top.vol, m.vol5 || 0);
  if (ratio !== null) top.ratio = Math.max(top.ratio, ratio);
  const liqTop = (w.liqTop ??= {}), src = m.liqSrc ?? "";
  if (!m.noLiq) { liqTop[src] = Math.max(liqTop[src] ?? 0, m.liq); top.liq = liqTop[src]; }

  w.hist.push([now, m.price]);
  while (w.hist.length > 2 && now - w.hist[1][0] >= 30_000) w.hist.shift();
  const past = w.hist[0][1];

  w.x = [
    ratio === null ? 0 : clamp((0.55 - ratio) / 0.25),
    ratio === null ? 0 : clamp((top.ratio - ratio) / 0.2),
    top.vol > 0 ? clamp((1 - (m.vol5 || 0) / top.vol) / 0.6) : 0,
    clamp((1 - m.price / top.price) / 0.15),
    past > 0 ? clamp((1 - m.price / past) / 0.08) : 0,
    !m.noLiq && liqTop[src] > 0 ? clamp((1 - m.liq / liqTop[src]) / 0.25) : 0,
  ];
  w.wk = weakness(r, w.x);

  // Belajar: apakah sesudah sinyal ini harga benar-benar turun?
  if (!w.pend) w.pend = { t: now, price: m.price, x: w.x };
  else if (now - w.pend.t >= 45_000) {
    const move = m.price / w.pend.price - 1;
    // Gerak kecil tidak memberi pelajaran apa pun.
    if (move <= -0.05 || move >= 0.02) {
      const y = move < 0 ? 1 : 0, p = weakness(r, w.pend.x), err = y - p;
      r.b = clamp(r.b + 0.05 * err, -5, -1);
      // Bobot tidak boleh negatif: sinyal bahaya tidak pernah berubah jadi alasan bertahan.
      r.w = r.w.map((v, i) => clamp(v + 0.1 * err * w.pend!.x[i], 0, 4));
      r.n++; if ((p >= 0.5 ? 1 : 0) === y) r.hit++;
    }
    w.pend = { t: now, price: m.price, x: w.x };
  }
}

/** Kenaikan harga minimum agar penjualan tidak rugi setelah slippage dan biaya. */
export const breakEven = (liq: number, size: number, extra = 0) => 1 / ((1 - Math.min(0.9, slippage(liq, size) + extra)) * (1 - RULES.fee) ** 2) - 1;

/** Batas bawah untung yang sudah dikunci, atau null bila penjaga belum aktif. */
export function lockFloor(k: number, peak: number, liq: number, size: number, extra = 0): number | null {
  const g = GUARDS[k];
  return peak >= g.arm ? Math.max(breakEven(liq, size, extra) + 0.005, peak * g.keep) : null;
}

/** Alasan keluar menurut varian penjaga k, atau null. Dipanggil sekali per data baru. */
export function guardExit(k: number, w: Watch, gain: number, peak: number, sl: number, liq: number, size: number, extra = 0): string | null {
  const g = GUARDS[k];
  if (k === 0) return null;
  const floor = lockFloor(k, peak, liq, size, extra);
  if (floor !== null && gain <= floor) return "kunci profit";
  // Keluar karena arah melemah butuh dua data berturut-turut agar tidak tertipu satu sentakan.
  const fading = gain > breakEven(liq, size, extra) && peak >= g.arm * 0.6 && peak - gain >= 0.03 && w.wk >= g.weak;
  const dumping = gain < 0 && gain <= -sl * 0.4 && w.wk >= g.cut;
  w.strikes[k] = fading || dumping ? w.strikes[k] + 1 : 0;
  return w.strikes[k] >= 2 ? (dumping ? "tekanan jual, potong awal" : "momentum melemah") : null;
}

export interface Tally { n: number; sum: number; wins: number }
/** Varian yang dipakai posisi baru. Otomatis = Seimbang sampai data cukup, lalu yang rata-ratanya terbaik. */
export function pickGuard(setting: number, stats: Tally[]): number {
  if (setting < AUTO) return setting;
  if (stats.some((s) => s.n < MIN_PROOF)) return BALANCED;
  const mean = stats.map((s) => s.sum / s.n);
  return mean.indexOf(Math.max(...mean));
}
