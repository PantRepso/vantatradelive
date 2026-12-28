// Borongan beli: banyak wallet membeli besar dalam waktu singkat. Hanya sinyal bayangan, tanpa modal.
import { netReturn, slippage, type Market } from "./brain";
import { getJson, priceSrcOf, type Doubt } from "./feeds";
import { checkToken } from "./safety";

export const BURST = { wallets: 5, usd: 100, windowSec: 60, tp: 0.5, sl: 0.15, holdMin: 60, maxOpen: 10, everyMs: 30_000, coolMs: 180_000, need: 50 };
export interface BurstSignal { mint: string; symbol: string; openedAt: number; entry: number; last: number; liq: number; priceSrc?: string; pool?: string; doubt?: Doubt; lastAt: number; size: number; why: string }
export interface BurstDone { mint: string; symbol: string; openedAt: number; closedAt: number; ret: number; reason: string; why: string }
export interface Burst { open: BurstSignal[]; done: BurstDone[]; n: number; wins: number; sum: number; cool: Record<string, number>; at: number }
export const newBurst = (): Burst => ({ open: [], done: [], n: 0, wins: 0, sum: 0, cool: {}, at: 0 });

export function upgradeBurst(raw: any): Burst {
  const b = newBurst(), num = (v: unknown) => (Number.isFinite(v) ? (v as number) : 0);
  if (!raw || typeof raw !== "object") return b;
  return {
    open: Array.isArray(raw.open) ? raw.open.filter((g: any) => g && typeof g.mint === "string" && g.entry > 0 && g.size > 0).slice(0, BURST.maxOpen) : [],
    done: Array.isArray(raw.done) ? raw.done.filter((d: any) => d && typeof d.mint === "string").slice(0, 60) : [],
    n: num(raw.n), wins: num(raw.wins), sum: num(raw.sum), cool: raw.cool && typeof raw.cool === "object" ? raw.cool : {}, at: num(raw.at),
  };
}

/** Alasan sinyal, atau null bila syarat tidak terpenuhi. Data tanpa wallet atau waktu tidak dihitung. */
export function judgeBurst(rows: any[], now: number): string | null {
  const wallets = new Set<string>();
  let buy = 0, sell = 0;
  for (const r of rows) {
    const a = r?.attributes ?? {}, usd = Number(a.volume_in_usd), age = (now - Date.parse(a.block_timestamp)) / 1000;
    if (!(usd > 0) || !(age >= -5 && age <= BURST.windowSec)) continue;
    if (a.kind === "sell") sell += usd;
    else if (a.kind === "buy") {
      buy += usd;
      if (usd >= BURST.usd && typeof a.tx_from_address === "string" && a.tx_from_address.length >= 32) wallets.add(a.tx_from_address);
    }
  }
  return wallets.size >= BURST.wallets && buy > sell ? `${wallets.size} wallet membeli ≥$${BURST.usd} dalam ${BURST.windowSec} detik` : null;
}

export async function burstTick(b: Burst, map: Map<string, Market>, opts: { scan: boolean; watched: Record<string, number>; minLiq: number; size: number; extra: number; env: any; errors: string[]; now: number; note: (text: string) => void }) {
  const { now, errors } = opts;
  for (const g of [...b.open]) {
    const m = map.get(g.mint), expired = now - g.openedAt >= BURST.holdMin * 60_000;
    if (m && m.price > 0) { g.last = m.price; g.lastAt = now; if (!m.noLiq) g.liq = m.liq; }
    const lost = expired && now - g.lastAt > 30 * 60_000;
    const ret = lost ? -1 : netReturn(g.entry, g.last, g.liq, g.size, opts.extra);
    // Keputusan hanya memakai harga segar, kecuali datanya memang hilang lama.
    if (!lost && g.lastAt !== now) continue;
    const reason = lost ? "data harga hilang" : ret >= BURST.tp ? "target +50%" : ret <= -BURST.sl ? "stop loss" : expired ? "waktu habis" : null;
    if (!reason) continue;
    b.open.splice(b.open.indexOf(g), 1);
    b.n++; b.sum += ret; if (ret > 0) b.wins++;
    b.done.unshift({ mint: g.mint, symbol: g.symbol, openedAt: g.openedAt, closedAt: now, ret, reason, why: g.why });
    b.done.length = Math.min(b.done.length, 60);
  }
  for (const [mint, until] of Object.entries(b.cool)) if (until <= now) delete b.cool[mint];
  if (!opts.scan || b.open.length >= BURST.maxOpen || now - b.at < BURST.everyMs) return;
  // Satu koin teramai per giliran, supaya kuota GeckoTerminal tidak habis.
  const m = [...map.values()].filter((c) => c.mint in opts.watched && c.pool && !c.noLiq && c.liq >= opts.minLiq && c.price > 0 && !b.cool[c.mint] && !b.open.some((g) => g.mint === c.mint))
    .sort((x, y) => y.vol5 - x.vol5)[0];
  if (!m) return;
  b.at = now; b.cool[m.mint] = now + BURST.coolMs;
  try {
    const d = await getJson(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(m.pool!)}/trades?token=${m.mint}`, {}, { attempts: 1 });
    const why = judgeBurst(Array.isArray(d?.data) ? d.data : [], Date.now());
    if (!why || !(await checkToken(m, opts.env, errors, opts.size)).ok) return;
    b.open.push({ mint: m.mint, symbol: m.symbol, openedAt: now, entry: m.price * (1 + slippage(m.liq, opts.size) + opts.extra), last: m.price, liq: m.liq,
      priceSrc: priceSrcOf(m), pool: m.pool, lastAt: now, size: opts.size, why });
    opts.note(`Sinyal borongan ${m.symbol} (tanpa modal): ${why}`);
  } catch (e) { errors.push(`borongan: ${String(e).slice(0, 100)}`); }
}
