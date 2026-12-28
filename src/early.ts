// Jalur "Masuk Awal": mode bayangan saja. Membaca kurva pump.fun langsung dari chain (RPC gratis).
import { getJson } from "./feeds";
import { newTally3, addResult, type Tally3 } from "./lanes";

const PUMP_FUN_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const PUMP_CURVE_DISCRIMINATOR = 6966180631402821399n;
const PDA_MARKER = new TextEncoder().encode("ProgramDerivedAddress");
const CURVE_SEED = new TextEncoder().encode("bonding-curve");
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const ED_P = (1n << 255n) - 19n;
const mod = (n: bigint) => ((n % ED_P) + ED_P) % ED_P;
function powMod(base: bigint, exp: bigint): bigint {
  let x = mod(base), n = exp, out = 1n;
  while (n > 0n) { if (n & 1n) out = mod(out * x); x = mod(x * x); n >>= 1n; }
  return out;
}
function base58Decode(value: string): Uint8Array | null {
  if (!value || value.length > 64) return null;
  let n = 0n;
  for (const c of value) { const d = BASE58.indexOf(c); if (d < 0) return null; n = n * 58n + BigInt(d); }
  const tail: number[] = [];
  while (n > 0n) { tail.push(Number(n & 255n)); n >>= 8n; }
  tail.reverse();
  const zeros = value.match(/^1*/)?.[0].length ?? 0;
  return new Uint8Array([...Array(zeros).fill(0), ...tail]);
}
export function base58Encode(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) + BigInt(b);
  let out = "";
  while (n > 0n) { out = BASE58[Number(n % 58n)] + out; n /= 58n; }
  const zeros = bytes.findIndex((b) => b !== 0);
  const leading = zeros < 0 ? bytes.length : zeros;
  return "1".repeat(leading) + (out || (leading ? "" : "1"));
}
function isEd25519Point(encoded: Uint8Array): boolean {
  if (encoded.length !== 32) return false;
  const copy = encoded.slice();
  const sign = copy[31] >>> 7;
  copy[31] &= 0x7f;
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(copy[i]);
  if (y >= ED_P) return false;
  const d = mod(-121665n * powMod(121666n, ED_P - 2n));
  const y2 = mod(y * y);
  const denominator = mod(d * y2 + 1n);
  if (denominator === 0n) return false;
  const x2 = mod((y2 - 1n) * powMod(denominator, ED_P - 2n));
  const legendre = powMod(x2, (ED_P - 1n) / 2n);
  return x2 === 0n ? sign === 0 : legendre === 1n;
}

/** PDA bonding curve Pump.fun yang kanonis untuk mint tertentu. */
export async function deriveBondingCurveAddress(mint: string): Promise<string | null> {
  const mintBytes = base58Decode(mint), programBytes = base58Decode(PUMP_FUN_PROGRAM);
  if (!mintBytes || mintBytes.length !== 32 || !programBytes || programBytes.length !== 32) return null;
  const seedParts = [CURVE_SEED, mintBytes];
  for (let bump = 255; bump >= 0; bump--) {
    const parts = [...seedParts, new Uint8Array([bump]), programBytes, PDA_MARKER];
    const length = parts.reduce((sum, part) => sum + part.length, 0);
    const buffer = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) { buffer.set(part, offset); offset += part.length; }
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
    if (!isEd25519Point(hash)) return base58Encode(hash);
  }
  return null;
}

export const AWAL = { watchSec: 180, lahirSec: 30, devMin: 0.1, devMax: 3, inflowSol: 1, maxOpen: 10, sl: 0.3, half: 0.5, trail: 0.25, maxHoldSec: 600, cost: 0.03, keepDone: 100 };
export type Variant = "lahir" | "konfirmasi";
export interface Birth { mint: string; symbol: string; curve: string; dev: string; devSol: number; vsol: number; at: number }
export interface EarlySignal { v: Variant; mint: string; symbol: string; curve: string; openedAt: number; lastAt: number; entry: number; peak: number; half?: number }
export interface Early { open: EarlySignal[]; done: { v: Variant; mint: string; symbol: string; closedAt: number; ret: number; reason: string }[]; stat: Record<Variant, Tally3> }
export const newEarly = (): Early => ({ open: [], done: [], stat: { lahir: newTally3(), konfirmasi: newTally3() } });
export const upgradeEarly = (r: any): Early => (Array.isArray(r?.open) && Array.isArray(r.done) && r.stat?.lahir && r.stat.konfirmasi ? r : newEarly());

const watch = new Map<string, Birth & { top: number; got: Set<Variant> }>();
const devs = new Set<string>();
export const resetEarly = () => { watch.clear(); devs.clear(); };

export interface Curve { price: number; vsol: number; complete: boolean; supply?: number; mayhem?: boolean }
export function parseCurve(base64: string): Curve | null {
  try {
    const b = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    if (b.length < 49) return null;
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (d.getBigUint64(0, true) !== PUMP_CURVE_DISCRIMINATOR || (b[48] !== 0 && b[48] !== 1)) return null;
    const vtok = Number(d.getBigUint64(8, true)) / 1e6, vsol = Number(d.getBigUint64(16, true)) / 1e9;
    const price = vsol / vtok, supply = Number(d.getBigUint64(40, true)) / 1e6;
    return vtok > 0 && vsol > 0 && Number.isFinite(price) && price > 0
      ? { price, vsol, complete: b[48] === 1, ...(supply > 0 ? { supply } : {}), ...(b[81] === 1 ? { mayhem: true } : {}) } : null;
  } catch { return null; }
}

const pdaCache = new Map<string, string | null>(); // penurunan PDA mahal di CPU
export async function readCurves(keys: string[], mintByCurve: Map<string, string>, env: any, errors: string[]) {
  const validKeys = await Promise.all(keys.map(async (curve) => {
    const mint = mintByCurve.get(curve);
    if (!mint) return false;
    try {
      if (!pdaCache.has(mint)) pdaCache.set(mint, await deriveBondingCurveAddress(mint));
      if (pdaCache.size > 1000) pdaCache.delete(pdaCache.keys().next().value!);
      return pdaCache.get(mint) === curve;
    } catch { return false; }
  }));
  const rpcs = [env?.SOLANA_RPC_URL, env?.HELIUS_API_KEY && `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}`,
    "https://api.mainnet-beta.solana.com"].filter((v, i, a): v is string => typeof v === "string" && !!v && a.indexOf(v) === i);
  for (const url of rpcs) {
    try {
      const d = await getJson(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [keys, { encoding: "base64", commitment: "processed" }] }) }, { attempts: 1 });
      if (!Array.isArray(d.result?.value)) continue;
      return new Map(keys.map((k, i) => {
        const account = d.result.value[i];
        // Validasi PDA terhadap mint, owner program dan discriminator dilakukan sebelum data dipakai.
        const raw = validKeys[i] && account?.owner === PUMP_FUN_PROGRAM ? account?.data?.[0] : undefined;
        return [k, typeof raw === "string" ? parseCurve(raw) : null];
      }));
    } catch { errors.push("masuk awal: RPC gagal"); }
  }
  return new Map<string, Curve | null>();
}

const mayhemCache = new Map<string, boolean>(); // penandanya permanen sejak koin dibuat
export const resetMayhem = () => mayhemCache.clear();

/** Mayhem Mode pump.fun, dibaca dari akun bonding curve. null = tidak bisa dipastikan (jangan beli). */
export async function isMayhem(mint: string, env: any, errors: string[]): Promise<boolean | null> {
  const known = mayhemCache.get(mint);
  if (known !== undefined) return known;
  const curve = await deriveBondingCurveAddress(mint);
  if (!curve) return null;
  const rpcs = [env?.SOLANA_RPC_URL, env?.HELIUS_API_KEY && `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}`,
    "https://api.mainnet-beta.solana.com"].filter((v): v is string => typeof v === "string" && !!v);
  for (const url of rpcs) {
    try {
      const d = await getJson(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [[curve], { encoding: "base64", commitment: "processed" }] }) }, { attempts: 1 });
      if (!Array.isArray(d.result?.value)) continue;
      const account = d.result.value[0];
      // Tidak ada akun kurva: bukan koin pump.fun. Koin berakhiran "pump" wajib punya, jadi jangan disimpulkan.
      if (account === null) return mint.endsWith("pump") ? null : false;
      if (account?.owner !== PUMP_FUN_PROGRAM || !parseBytes(account.data?.[0])) return null;
      const mayhem = parseBytes(account.data[0])![81] === 1;
      mayhemCache.set(mint, mayhem);
      if (mayhemCache.size > 2000) mayhemCache.delete(mayhemCache.keys().next().value!);
      return mayhem;
    } catch { /* coba RPC berikutnya */ }
  }
  errors.push("cek Mayhem: RPC gagal, pembelian ditunda");
  return null;
}

/** Isi akun bonding curve yang sah, termasuk yang kurvanya sudah lulus. */
function parseBytes(base64: unknown): Uint8Array | null {
  if (typeof base64 !== "string") return null;
  try {
    const b = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return b.length >= 49 && new DataView(b.buffer).getBigUint64(0, true) === PUMP_CURVE_DISCRIMINATOR ? b : null;
  } catch { return null; }
}

export async function earlyTick(e: Early, births: Birth[], env: any, errors: string[], now: number) {
  for (const b of births) {
    // Pembuat yang meluncurkan lebih dari satu koin dilewati.
    if (devs.has(b.dev)) continue;
    devs.add(b.dev); if (devs.size > 3000) devs.delete(devs.values().next().value!);
    watch.set(b.mint, { ...b, top: b.vsol, got: new Set() });
  }
  for (const [mint, c] of watch) if (now - c.at > AWAL.watchSec * 1000) watch.delete(mint);
  // Celah data panjang (bot dijeda atau deploy) tidak dihitung sebagai hasil.
  e.open = e.open.filter((g) => now - g.lastAt < 120_000);
  const mintByCurve = new Map<string, string>();
  for (const g of e.open) mintByCurve.set(g.curve, g.mint);
  for (const c of watch.values()) mintByCurve.set(c.curve, c.mint);
  const keys = [...mintByCurve.keys()].reverse().slice(0, 100);
  if (!keys.length) return;
  const curves = await readCurves(keys, mintByCurve, env, errors);

  e.open = e.open.filter((g) => {
    const c = curves.get(g.curve);
    if (!c) return true;
    const gain = c.price / g.entry - 1, value = (c.price * (1 - AWAL.cost)) / g.entry - 1;
    g.lastAt = now; g.peak = Math.max(g.peak, gain);
    if (g.half === undefined && gain >= AWAL.half) g.half = value;
    const reason = g.half === undefined && gain <= -AWAL.sl ? "stop loss"
      : g.half !== undefined && 1 + gain <= (1 + g.peak) * (1 - AWAL.trail) ? "separuh di +50%, sisa trailing"
      : c.complete ? "lulus kurva" : now - g.openedAt >= AWAL.maxHoldSec * 1000 ? "batas waktu" : null;
    if (!reason) return true;
    const ret = g.half === undefined ? value : (g.half + value) / 2;
    addResult(e.stat[g.v], ret);
    e.done.unshift({ v: g.v, mint: g.mint, symbol: g.symbol, closedAt: now, ret, reason });
    e.done.length = Math.min(e.done.length, AWAL.keepDone);
    return false;
  });

  for (const w of watch.values()) {
    const c = curves.get(w.curve);
    if (!c || c.complete || c.mayhem) continue;
    w.top = Math.max(w.top, c.vsol);
    const enter = (v: Variant) => {
      if (w.got.has(v) || e.open.filter((g) => g.v === v).length >= AWAL.maxOpen) return;
      w.got.add(v);
      e.open.push({ v, mint: w.mint, symbol: w.symbol, curve: w.curve, openedAt: now, lastAt: now, entry: c.price * (1 + AWAL.cost), peak: 0 });
    };
    // "lahir": baru pembuat yang beli dan belum ada yang menjual.
    if (now - w.at <= AWAL.lahirSec * 1000 && w.devSol >= AWAL.devMin && w.devSol <= AWAL.devMax && c.vsol >= w.vsol * 0.999) enter("lahir");
    // "konfirmasi": pembelian orang lain bersih (beli dikurangi jual) sudah masuk, dan belum turun dari puncak.
    if (c.vsol - w.vsol >= AWAL.inflowSol && c.vsol >= w.top * 0.95) enter("konfirmasi");
  }
}
