// Jalur "bangkit" (Kebangkitan): token umur 6 jam sampai 30 hari yang mendadak ramai dibeli lagi.
// Semua angka sinyal ada di BANGKIT supaya mudah diubah.
import { RULES, type Market, type Brain } from "./brain";
import { getJson } from "./feeds";

export type Lane = "baru" | "bangkit";

export const BANGKIT = {
  // Kandidat
  minAgeMin: 6 * 60, maxAgeMin: 30 * 24 * 60,
  minMcap: 30_000, maxMcap: 20_000_000,
  minTx5: 30, minVol5: 1_000,
  slots: 40,               // bagian dari 150 slot pantauan
  idleTtlMin: 90,          // dikeluarkan bila selama ini tidak pernah ramai
  idleSurge: 1.5,
  // Sinyal
  volSurge: 3,             // volume 5 menit >= 3x rata-rata 5 menit dalam 1 jam
  buyShare: 0.6,
  traderSurge: 3,          // trader unik 5 menit x 12 >= 3x trader unik 1 jam (perkiraan "pembeli naik")
  maxRise1h: 40,           // % dalam 1 jam
  minHistoryMin: 60,       // riwayat harga minimum sebelum "tembus puncak" bisa dinilai
  liqKeep: 0.97,           // likuiditas sekarang >= 97% dari awal riwayat
  // Cek transaksi per pool (GeckoTerminal)
  tradeTop: 5, bigTradeUsd: 500, tradeWindowMin: 15, minWallets: 10, minOrganicScore: 35,
  // Keluar
  tp: 0.25, sl: 0.12, maxHoldMin: 240,
  // Sinyal bayangan
  maxSignals: 20, cooldownMin: 6 * 60, keepDone: 200,
  // Syarat memakai modal (diaktifkan pengguna, tidak otomatis)
  needSignals: 100,
};

export const EXIT_NAME = `Kebangkitan +${Math.round(BANGKIT.tp * 100)}/-${Math.round(BANGKIT.sl * 100)}`;
export const B_AGENTS = ["lonjakan_volume", "arus_beli", "tembus_puncak", "likuiditas", "trader_naik", "keamanan", "beli_besar"] as const;
export type BBrain = Pick<Brain, "bias" | "w" | "trades">;
export const newBBrain = (): BBrain => ({ bias: 0, w: [1, 1.2, 0.6, 0.8, 0.8, 1.5, 1], trades: 0 });

export interface Tally3 { n: number; wins: number; sum: number }
export const newTally3 = (): Tally3 => ({ n: 0, wins: 0, sum: 0 });
export const addResult = (t: Tally3, ret: number) => { t.n++; t.sum += ret; if (ret > 0) t.wins++; };
export const canUseCapital = (t: Tally3) =>
  t.n >= BANGKIT.needSignals && Number.isFinite(t.sum) && Number.isFinite(t.wins) &&
  t.sum / t.n > 0 && t.wins / t.n >= 0.45;

export interface Signal {
  mint: string; symbol: string; src: string; openedAt: number; entry: number; liq: number; last: number; lastAt: number;
  peak: number; miss: number; spike?: boolean; size: number; extra: number; f: number[]; mcapVerified?: boolean; score: number; why: string;
  priceSrc?: string; pool?: string; doubt?: { at: number; up: boolean; src: string; seen: number };
}
export interface SignalDone { mint: string; symbol: string; src: string; openedAt: number; closedAt: number; ret: number; reason: string; score: number; why: string }

/** Saringan dasar jalur ini (tanpa permintaan tambahan). */
export function gateBangkit(m: Market, minLiq: number): string | null {
  if (!(m.price > 0)) return "tanpa harga";
  if (m.ageMin < BANGKIT.minAgeMin) return "terlalu muda";
  if (m.ageMin > BANGKIT.maxAgeMin) return "terlalu tua";
  if (!(m.liq >= minLiq)) return "likuiditas kurang";
  if (!m.mcapSource) return "marketcap tidak terverifikasi";
  if (!(m.mcap >= BANGKIT.minMcap && m.mcap <= BANGKIT.maxMcap)) return "marketcap di luar rentang";
  if (m.buys + m.sells < BANGKIT.minTx5) return "transaksi sepi";
  if (m.sells < RULES.minSells) return "belum ada penjual (risiko honeypot)";
  if (m.vol5 < BANGKIT.minVol5) return "volume kecil";
  return null;
}

export const volSurge = (m: Market) => (m.vol1h && m.vol1h > 0 ? m.vol5 / (m.vol1h / 12) : 0);

/* ---------- riwayat harga 1 jam (hanya di memori) ---------- */
type Bucket = [minute: number, high: number, liq: number, src: string];
const history = new Map<string, Bucket[]>();
export function remember(m: Market, now: number) {
  const minute = Math.floor(now / 60_000);
  const list = history.get(m.mint) ?? [];
  const last = list[list.length - 1];
  const src = m.liqSrc ?? "";
  if (last && last[0] === minute) { last[1] = Math.max(last[1], m.price); if (!m.noLiq) { last[2] = m.liq; last[3] = src; } }
  else list.push([minute, m.price, m.noLiq ? 0 : m.liq, src]);
  while (list.length && list[0][0] < minute - 75) list.shift();
  history.set(m.mint, list);
}
export const forget = (keep: Set<string>) => { for (const k of history.keys()) if (!keep.has(k)) history.delete(k); };

/** Aturan sinyal yang bisa dinilai dari data pasar dan riwayat. null = lolos. */
export function marketSignal(m: Market, now: number): string | null {
  if (!(volSurge(m) >= BANGKIT.volSurge)) return "volume belum melonjak";
  if (!(m.buys / (m.buys + m.sells || 1) > BANGKIT.buyShare)) return "porsi beli kurang";
  if (m.chg1h === undefined || m.chg1h > BANGKIT.maxRise1h) return "kenaikan 1 jam terlalu tinggi atau tidak diketahui";
  const minute = Math.floor(now / 60_000), list = history.get(m.mint) ?? [];
  const before = list.filter((b) => b[0] <= minute - 2);
  if (!before.length || before[0][0] > minute - BANGKIT.minHistoryMin) return "riwayat harga belum cukup";
  if (!(m.price > Math.max(...before.map((b) => b[1])))) return "belum menembus puncak 1 jam";
  if (m.noLiq) return "likuiditas berkurang";
  const ref = before.find((b) => b[3] === (m.liqSrc ?? "") && b[2] > 0);
  if (!ref) return "riwayat likuiditas belum cukup";
  if (m.liq < ref[2] * BANGKIT.liqKeep) return "likuiditas berkurang";
  return null;
}

/**
 * Konfirmasi trader dari Jupiter. Organic Score adalah sinyal relatif, bukan bukti bahwa
 * pembeli pasti manusia; nilai yang hilang harus menunggu, bukan dianggap lolos.
 */
export function traderSignal(t: any): string | null {
  const five = t?.stats5m, hour = t?.stats1h;
  const a = Number(five?.numTraders), b = Number(hour?.numTraders);
  const organic = Number(t?.organicScore), organicBuyers = Number(five?.numOrganicBuyers);
  const buyOrganicVolume = Number(five?.buyOrganicVolume), sellOrganicVolume = Number(five?.sellOrganicVolume);
  if (!Number.isFinite(organic) || organic < 0 || organic > 100) return "Organic Score belum tersedia";
  if (organic < BANGKIT.minOrganicScore) return "aktivitas organik terlalu rendah";
  if (!(a > 0) || !(b > 0) || !Number.isFinite(organicBuyers) ||
      !Number.isFinite(buyOrganicVolume) || !Number.isFinite(sellOrganicVolume)) return "statistik pembeli organik belum tersedia";
  if (organicBuyers < 3) return "pembeli organik 5 menit kurang dari 3";
  if (!(buyOrganicVolume > sellOrganicVolume)) return "volume beli organik tidak mengungguli jual organik";
  return (a * 12) / b >= BANGKIT.traderSurge ? null : "trader unik belum naik";
}
export const traderRate = (t: any) => (Number(t?.stats1h?.numTraders) > 0 && Number.isFinite(Number(t?.stats5m?.numTraders))
  ? (Number(t.stats5m.numTraders) * 12) / Number(t.stats1h.numTraders) : 0);

/* ---------- transaksi per pool ---------- */
export interface TradeCheck {
  why: string | null;
  bigBuy: number;
  bigSell: number;
  bigBuyWallets: number;
  wallets: number | null;
  validBuyRows: number;
  unknownWalletBuys: number;
}
const checked = new Map<string, { until: number; res: TradeCheck }>();
export const cachedTrades = (mint: string) => { const c = checked.get(mint); return c && c.until > Date.now() ? c.res : undefined; };
const unavailableTrades = (why = "data transaksi tidak tersedia"): TradeCheck =>
  ({ why, bigBuy: 0, bigSell: 0, bigBuyWallets: 0, wallets: null, validBuyRows: 0, unknownWalletBuys: 0 });

export function judgeTrades(rows: any[], now: number): TradeCheck {
  let bigBuy = 0, bigSell = 0, validBuyRows = 0, unknownWalletBuys = 0;
  const wallets = new Set<string>(), bigBuyWallets = new Set<string>();
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const validWallet = (v: unknown): v is string => {
    if (typeof v !== "string") return false;
    const address = v.trim();
    if (address.length < 32 || address.length > 44) return false;
    let decoded = 0n;
    for (const char of address) {
      const digit = alphabet.indexOf(char);
      if (digit < 0) return false;
      decoded = decoded * 58n + BigInt(digit);
    }
    let bytes = 0;
    for (let n = decoded; n > 0n; n >>= 8n) bytes++;
    const leadingZeroBytes = address.match(/^1*/)?.[0].length ?? 0;
    return bytes + leadingZeroBytes === 32;
  };
  for (const r of rows) {
    const a = r?.attributes, usd = Number(a?.volume_in_usd), at = Date.parse(a?.block_timestamp);
    if (!a || !Number.isFinite(usd) || usd <= 0 || !Number.isFinite(at) || at > now + 5_000 || now - at > BANGKIT.tradeWindowMin * 60_000) continue;
    if (a.kind === "buy") {
      validBuyRows++;
      if (validWallet(a.tx_from_address)) {
        const buyer = a.tx_from_address.trim();
        wallets.add(buyer);
        if (usd > BANGKIT.bigTradeUsd) { bigBuy += usd; bigBuyWallets.add(buyer); }
      } else unknownWalletBuys++;
    } else if (a.kind === "sell" && usd > BANGKIT.bigTradeUsd) bigSell += usd;
  }
  const unique = wallets.size ? wallets.size : null;
  let why: string | null = null;
  if (!validBuyRows) why = "data pembelian valid belum tersedia";
  else if (unique === null) why = "alamat wallet pembeli tidak tersedia";
  else if (unique < BANGKIT.minWallets) why = `alamat wallet pembeli unik kurang dari ${BANGKIT.minWallets}`;
  else if (unknownWalletBuys / validBuyRows > 0.2) why = "cakupan alamat wallet pembeli kurang dari 80%";
  else if (bigBuyWallets.size < 2) why = "transaksi beli besar berasal dari kurang dari 2 wallet";
  else if (!(bigBuy > bigSell)) why = "beli besar terverifikasi tidak lebih besar dari jual besar";
  return { why, bigBuy, bigSell, bigBuyWallets: bigBuyWallets.size, wallets: unique, validBuyRows, unknownWalletBuys };
}

/** Data tidak lengkap/timeout selalu menjadi WAIT, tidak pernah dianggap lolos. */
export async function checkTrades(mint: string, pool: string, errors: string[]): Promise<TradeCheck> {
  try {
    const d = await getJson(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(pool)}/trades?token=${mint}`, {}, { attempts: 1 });
    if (!Array.isArray(d?.data)) {
      const res = unavailableTrades("format data transaksi tidak valid");
      checked.set(mint, { until: Date.now() + 60_000, res });
      return res;
    }
    const res = judgeTrades(d.data, Date.now());
    checked.set(mint, { until: Date.now() + 60_000, res });
    if (checked.size > 100) checked.delete(checked.keys().next().value!);
    return res;
  } catch (e) {
    errors.push(`cek transaksi: ${String(e).slice(0, 100)}`);
    const res = unavailableTrades();
    checked.set(mint, { until: Date.now() + 60_000, res });
    return res;
  }
}

const clamp = (x: number) => Math.min(1, Math.max(0, x || 0));
export function bangkitFeatures(m: Market, stats: any, trades: TradeCheck, risk: number): number[] {
  const total = trades.bigBuy + trades.bigSell;
  return [clamp(volSurge(m) / 8), clamp(m.buys / (m.buys + m.sells || 1)), clamp(1 - (m.chg1h ?? 0) / BANGKIT.maxRise1h),
    clamp(m.liq / (m.mcap || 1) / 0.4), clamp(traderRate(stats) / 6), clamp(1 - risk / 100), clamp(total ? trades.bigBuy / total : 0.5)];
}

export const resetLanes = () => { history.clear(); checked.clear(); };
