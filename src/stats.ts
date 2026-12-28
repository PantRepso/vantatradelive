// Metrik performa dari riwayat trade (terbaru di depan).
export interface Closed { openedAt: number; closedAt: number; pnl: number; ret: number }

/** Akumulasi semua trade. Disimpan di state karena riwayat hanya memuat 300 trade terakhir. */
export const newTally = () => ({ n: 0, wins: 0, gain: 0, loss: 0, pnl: 0, peak: 0, maxDrawdown: 0, held: 0, best: 0, worst: 0 });
export type Tally = ReturnType<typeof newTally>;

export function addTrade(a: Tally, t: Closed) {
  a.n++; a.pnl += t.pnl; a.peak = Math.max(a.peak, a.pnl); a.maxDrawdown = Math.max(a.maxDrawdown, a.peak - a.pnl);
  if (t.pnl > 0) { a.wins++; a.gain += t.pnl; } else a.loss -= t.pnl;
  a.best = Math.max(a.best, t.ret); a.worst = Math.min(a.worst, t.ret); a.held += t.closedAt - t.openedAt;
}

/** Riwayat berurutan dari yang terbaru. */
export function tallyOf(closed: Closed[]): Tally {
  const a = newTally();
  for (let i = closed.length - 1; i >= 0; i--) addTrade(a, closed[i]);
  return a;
}

export const computeStats = (closed: Closed[], startUsd: number) => statsFrom(tallyOf(closed), startUsd);

export function statsFrom(a: Tally, startUsd: number) {
  const { n, wins, gain, loss, pnl, maxDrawdown, held, best, worst } = a;
  return { n, wins, winRate: n ? wins / n : 0, pnl, profitFactor: loss > 0 ? gain / loss : null, expectancy: n ? pnl / n : 0,
    maxDrawdown, maxDrawdownPct: maxDrawdown / startUsd, best, worst, avgHoldMin: n ? held / n / 60_000 : 0 };
}

/** Syarat minimum sebelum hasil paper layak dipertimbangkan. Bukan jaminan untung. */
export function readiness(s: ReturnType<typeof computeStats>) {
  const checks = [
    { label: "Minimal 100 trade", ok: s.n >= 100 },
    { label: "Rata-rata per trade positif setelah biaya", ok: s.n > 0 && s.expectancy > 0 },
    { label: "Profit factor di atas 1,3", ok: s.n > 0 && s.pnl > 0 && (s.profitFactor === null || s.profitFactor > 1.3) },
    { label: "Penurunan terburuk di bawah 10% modal", ok: s.n > 0 && s.maxDrawdownPct < 0.1 },
  ];
  return { checks, ready: checks.every((c) => c.ok) };
}
