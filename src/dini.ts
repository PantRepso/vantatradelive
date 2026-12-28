// Jalur "Kurva Dini": satu posisi, koin pump.fun yang baru lahir, MC $2.000-$5.000.
import { readCurves, type Birth, type Curve } from "./early";
import { rpc, send, txDelta, tokenBalance, status, walletAddress } from "./wallet";

// Biaya per sisi (pump.fun + PumpPortal, perkiraan), biaya jaringan, sewa akun token, cadangan saldo.
export const DINI = { minMc: 2000, maxMc: 5000, tp: 0.5, sl: 0.5, buyerMs: 10_000, graceMs: 4_000, watchSec: 300, usd: 1, fee: 0.0175, net: 0.000055, rent: 0.00204, reserve: 0.01 };
interface Pos { mint: string; symbol: string; curve: string; dev: string; openedAt: number; entry: number; peak: number; peakAt: number; live: boolean; spent?: number; hype?: boolean; mc?: number; why?: string }
interface Pending { side: "buy" | "sell"; sig: string; at: number; pos: Pos; why: string }
export interface Stat { n: number; win: number; pnl: number }
export interface Dini { stat?: Partial<Record<"paper" | "live", Stat>>; pos?: Pos; pending?: Pending; bought: string[]; lossUsd: number; watch?: Birth[]; research?: Pos & { closedAt: number; ret: number };
  done: { symbol: string; mint: string; at: number; ret: number; reason: string; live: boolean; riset?: string }[] }
export const newDini = (): Dini => ({ bought: [], lossUsd: 0, done: [] });

export function diniExit(gain: number, noBuyer: boolean): string | null {
  if (gain <= -DINI.sl) return "STOP_LOSS_50";
  if (noBuyer) return "NO_EXTERNAL_BUY_WITHIN_10S";
  return gain >= DINI.tp ? "TAKE_PROFIT_50" : null;
}
export const entryState = (mc: number): "tunggu" | "beli" | "lewat" => mc >= DINI.maxMc ? "lewat" : mc >= DINI.minMc ? "beli" : "tunggu";

/** true = ada pembeli lain; false = data lengkap dan tidak ada; null = tidak bisa dipastikan. */
export async function externalBuy(env: any, p: Pos, me: string): Promise<boolean | null> {
  try {
    const from = Math.floor(p.openedAt / 1000), to = Math.ceil((p.openedAt + DINI.buyerMs) / 1000);
    const sigs: any[] = await rpc(env, "getSignaturesForAddress", [p.curve, { limit: 100, commitment: "confirmed" }]);
    let gap = sigs.length === 100 && sigs[99].blockTime > from;
    const inWindow = sigs.filter((s) => !s.err && (s.blockTime == null || (s.blockTime >= from && s.blockTime <= to))).reverse();
    if (inWindow.length > 15) gap = true;
    for (const s of inWindow.slice(0, 15)) {
      const t: any = await rpc(env, "getTransaction", [s.signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 }]).catch(() => null);
      if (!t) { gap = true; continue; }
      const keys: string[] = [...t.transaction.message.accountKeys, ...(t.meta.loadedAddresses?.writable ?? []), ...(t.meta.loadedAddresses?.readonly ?? [])];
      const i = keys.indexOf(p.curve);
      if (keys[0] === me || i < 0 || t.meta.postBalances[i] <= t.meta.preBalances[i]) continue; // bukan SOL masuk ke kurva
      const amount = (list: any[] | undefined, owner: string) => (list ?? []).filter((b) => b.mint === p.mint && b.owner === owner).reduce((n, b) => n + Number(b.uiTokenAmount.amount), 0);
      if ((t.meta.postTokenBalances ?? []).some((b: any) => b.mint === p.mint && b.owner !== p.curve && b.owner !== me && amount(t.meta.postTokenBalances, b.owner) > amount(t.meta.preTokenBalances, b.owner))) return true;
    }
    return gap ? null : false;
  } catch { return null; }
}

let sol = { usd: 0, at: 0 };
async function solUsd(now: number) {
  if (now - sol.at < 60_000) return sol.usd;
  try {
    const d: any = await (await fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", { signal: AbortSignal.timeout(5000) })).json();
    const usd = Number(d?.data?.amount);
    if (usd > 0) sol = { usd, at: now };
  } catch { /* pakai harga lama di bawah */ }
  return now - sol.at < 600_000 ? sol.usd : 0;
}

type Ctx = { env: any; errors: string[]; canOpen: boolean; live: boolean; fallback: boolean; paperOk: boolean; panic: boolean; log: (t: string) => void; save: () => Promise<void> };

function close(d: Dini, p: Pos, ret: number, reason: string, x: Ctx) {
  const now = Date.now();
  d.done.unshift({ symbol: p.symbol, mint: p.mint, at: now, ret, reason, live: p.live });
  const s = ((d.stat ??= {})[p.live ? "live" : "paper"] ??= { n: 0, win: 0, pnl: 0 });
  s.n++; s.win += ret > 0 ? 1 : 0; s.pnl += ret * DINI.usd;
  d.done.length = Math.min(d.done.length, 200);
  if (p.live) d.lossUsd = Math.max(0, d.lossUsd - ret * DINI.usd);
  d.research = { ...p, closedAt: now, ret };
  d.pos = undefined;
  x.log(`Jual 100% ${p.symbol} ${(ret * 100).toFixed(1)}% (${reason})${p.live ? " LIVE" : " paper"}`);
}

/** Transaksi live yang belum pasti: selama ada, tidak boleh beli atau jual lagi. */
async function settlePending(d: Dini, x: Ctx) {
  const q = d.pending!, st = await status(x.env, q.sig);
  // "hilang" setelah 3 menit: blockhash pasti kedaluwarsa, transaksi tidak akan masuk lagi.
  if (st === "wait" || (st === "hilang" && Date.now() - q.at < 180_000)) return;
  if (st !== "ok") x.log(`${q.side === "buy" ? "Beli" : "Jual"} ${q.pos.symbol} gagal di chain${q.side === "sell" ? ", dicoba lagi" : ""}`);
  else {
    const delta = await txDelta(x.env, q.sig), tokens = await tokenBalance(x.env, q.pos.mint);
    if (delta === null || tokens === null) return;
    if (q.side === "buy") {
      if (!tokens) return;
      d.pos = { ...q.pos, openedAt: Date.now(), spent: Math.max(1e-6, -delta - DINI.rent) };
      x.log(`Beli ${q.pos.symbol} LIVE terkonfirmasi`);
    } else if (tokens > 0) x.log(`Jual ${q.pos.symbol}: masih ada sisa token, dijual lagi`);
    else close(d, q.pos, delta / (q.pos.spent || 1) - 1, q.why, x);
  }
  d.pending = undefined;
}

export async function diniTick(d: Dini, births: Birth[], x: Ctx) {
  const now = Date.now();
  d.watch = [...(d.watch ?? []), ...births].filter((b) => now - b.at < DINI.watchSec * 1000 && !d.bought.includes(b.mint)).slice(-90);
  if (d.pending) return settlePending(d, x);
  const p = d.pos;
  if (p) {
    const c = (await readCurves([p.curve], new Map([[p.curve, p.mint]]), x.env, x.errors)).get(p.curve);
    let gain: number | null = null;
    if (c && !c.complete) {
      if (p.live) {
        const tokens = await tokenBalance(x.env, p.mint);
        if (tokens) gain = (tokens * c.price * (1 - DINI.fee)) / (p.spent || 1) - 1;
      } else gain = (c.price / p.entry) * ((1 - DINI.fee) / (1 + DINI.fee)) - 1;
    }
    if (gain !== null && gain > p.peak) { p.peak = gain; p.peakAt = now; }
    let noBuyer = false;
    if (p.hype === undefined) {
      const seen = await externalBuy(x.env, p, p.live ? walletAddress(x.env) : "");
      if (seen) { p.hype = true; x.log(`${p.symbol}: ada pembeli lain dalam 10 detik`); }
      else if (seen === false && now - p.openedAt >= DINI.buyerMs + DINI.graceMs) noBuyer = true;
      // Data tetap bolong setelah 1 menit: hanya TP/SL yang berlaku.
      else if (now - p.openedAt > 60_000) { p.hype = false; x.errors.push("data pembeli 10 detik tidak lengkap"); }
    }
    // Kurva sudah lulus: MC jauh di atas entry, jadi target pasti terlewati.
    const why = x.panic ? "MANUAL_EMERGENCY_CLOSE" : c?.complete ? "TAKE_PROFIT_50" : diniExit(gain ?? 0, noBuyer);
    if (!why) return;
    if (!p.live) {
      if (!c) return void x.errors.push("harga kurva tidak terbaca, posisi paper ditahan");
      return close(d, p, gain ?? DINI.tp, why, x);
    }
    try {
      await send(x.env, { action: "sell", mint: p.mint, amount: "100%" }, async (sig) => {
        d.pending = { side: "sell", sig, at: Date.now(), pos: p, why };
        await x.save();
      });
    } catch (e) { x.errors.push(`jual live: ${String(e).slice(0, 160)}`); }
    return;
  }
  const usd = await solUsd(now);
  if (d.research) { const mint = d.research.mint; await research(d, x.env, usd).catch((e) => x.errors.push(`riset: ${String(e).slice(0, 100)}`)); d.research = undefined; const t = d.done.find((r) => r.mint === mint); if (t?.riset) x.log(`Riset ${t.symbol}: ${t.riset}`); return; }
  if (!x.canOpen || !usd || !d.watch.length) return;
  const curves = await readCurves(d.watch.map((b) => b.curve), new Map(d.watch.map((b) => [b.curve, b.mint])), x.env, x.errors);
  let pick: { b: Birth; c: Curve; mc: number } | undefined;
  for (const b of [...d.watch].reverse()) {
    const c = curves.get(b.curve);
    if (c?.mayhem) { d.bought.unshift(b.mint); d.watch = d.watch.filter((w) => w !== b); continue; } // Mayhem: tidak pernah dibeli
    if (!c || !c.supply || c.vsol < 25) continue; // data tidak sahih: tunggu
    const mc = c.price * c.supply * usd, state = c.complete ? "lewat" : entryState(mc);
    if (state === "lewat") { d.bought.unshift(b.mint); d.watch = d.watch.filter((w) => w !== b); }
    else if (state === "beli") pick ??= { b, c, mc };
  }
  d.bought.length = Math.min(d.bought.length, 2000);
  if (!pick) return;
  const { b, c, mc } = pick, amount = DINI.usd / usd;
  let live = x.live, why = live ? "configured_live" : "paper";
  if (!live && !x.paperOk) return void x.errors.push("saldo simulasi kurang dari $1, reset saldo simulasi");
  if (live) {
    try {
      const balance = (await rpc(x.env, "getBalance", [walletAddress(x.env)])).value / 1e9;
      if (balance < amount + DINI.reserve) {
        if (!x.fallback) return void x.errors.push("saldo wallet tidak cukup untuk live");
        live = false; why = "insufficient_funds_fallback";
        x.log("Saldo wallet kurang dari $1.00 + cadangan biaya: trade dijalankan sebagai simulasi");
      }
    } catch (e) { return void x.errors.push(`LIVE_CONFIG_ERROR / RPC: ${String(e).slice(0, 120)}`); }
    if (live && d.lossUsd >= Number(x.env.LIVE_MAX_LOSS_USD || 5)) return void x.errors.push("batas rugi live tercapai (LIVE_MAX_LOSS_USD)");
  }
  d.bought.unshift(b.mint); d.watch = d.watch.filter((w) => w !== b);
  const pos: Pos = { mint: b.mint, symbol: b.symbol, curve: b.curve, dev: b.dev, openedAt: Date.now(), entry: c.price, peak: 0, peakAt: now, live, spent: live ? amount : amount * (1 + DINI.fee) + DINI.net, mc: Math.round(mc), why };
  if (!live) { d.pos = pos; return x.log(`Beli ${b.symbol} paper $${DINI.usd} di MC $${pos.mc} (${why})`); }
  try {
    await send(x.env, { action: "buy", mint: b.mint, amount }, async (sig) => {
      d.pending = { side: "buy", sig, at: Date.now(), pos, why };
      await x.save();
    });
  } catch (e) { x.errors.push(`beli live: ${String(e).slice(0, 160)}`); }
}

/** Kenapa harga turun: baca transaksi di kurva sejak sekitar puncak sampai posisi ditutup. */
async function research(d: Dini, env: any, usd: number) {
  const r = d.research!;
  const sigs: any[] = await rpc(env, "getSignaturesForAddress", [r.curve, { limit: 200 }]);
  const window = sigs.filter((s) => !s.err && s.blockTime * 1000 >= r.peakAt - 15_000 && s.blockTime * 1000 <= r.closedAt + 5_000).slice(-20);
  const sells: { who: string; usd: number; dev: boolean }[] = [];
  for (const s of window) {
    const t: any = await rpc(env, "getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 0 }]).catch(() => null);
    const keys: string[] = t ? [...t.transaction.message.accountKeys, ...(t.meta.loadedAddresses?.writable ?? []), ...(t.meta.loadedAddresses?.readonly ?? [])] : [];
    const i = keys.indexOf(r.curve);
    const out = i < 0 ? 0 : (t.meta.preBalances[i] - t.meta.postBalances[i]) / 1e9;
    if (out > 0) sells.push({ who: keys[0], usd: out * usd, dev: keys[0] === r.dev });
  }
  sells.sort((a, b) => b.usd - a.usd);
  const total = sells.reduce((n, s) => n + s.usd, 0), top = sells[0], row = d.done.find((t) => t.mint === r.mint);
  if (row) row.riset = !window.length ? "data transaksi tidak tersedia" : !top ? "tidak ada penjualan di jendela yang dibaca"
    : `puncak +${(r.peak * 100).toFixed(0)}%; ${sells.length} penjualan $${total.toFixed(0)}, terbesar $${top.usd.toFixed(0)} oleh ${top.who.slice(0, 6)}${top.dev ? " (PEMBUAT KOIN)" : ""}; ${sells.filter((s) => s.usd >= 100).length} penjualan >= $100; pembuat ${sells.some((s) => s.dev) ? "ikut jual" : "tidak terlihat jual"}`;
}
export { walletAddress };
