// Data on-chain pump.fun: alamat kurva, harga kurva, dan aliran koin baru.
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

export interface Birth { mint: string; symbol: string; curve: string; dev: string; devSol: number; vsol: number; at: number }

export interface Curve { price: number; vsol: number; complete: boolean; supply?: number }
export function parseCurve(base64: string): Curve | null {
  try {
    const b = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    if (b.length < 49) return null;
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (d.getBigUint64(0, true) !== PUMP_CURVE_DISCRIMINATOR || (b[48] !== 0 && b[48] !== 1)) return null;
    const vtok = Number(d.getBigUint64(8, true)) / 1e6, vsol = Number(d.getBigUint64(16, true)) / 1e9;
    const price = vsol / vtok, supply = Number(d.getBigUint64(40, true)) / 1e6;
    return vtok > 0 && vsol > 0 && Number.isFinite(price) && price > 0
      ? { price, vsol, complete: b[48] === 1, ...(supply > 0 ? { supply } : {}) } : null;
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
      const d = await (await fetch(url, { signal: AbortSignal.timeout(8000), method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [keys, { encoding: "base64", commitment: "processed" }] }) })).json() as any;
      if (!Array.isArray(d.result?.value)) continue;
      return new Map(keys.map((k, i) => {
        const account = d.result.value[i];
        // Validasi PDA terhadap mint, owner program dan discriminator dilakukan sebelum data dipakai.
        const raw = validKeys[i] && account?.owner === PUMP_FUN_PROGRAM ? account?.data?.[0] : undefined;
        return [k, typeof raw === "string" ? parseCurve(raw) : null];
      }));
    } catch { errors.push("RPC kurva gagal"); }
  }
  return new Map<string, Curve | null>();
}

export class Launches {
  private ws: any; private tried = 0; private last = 0; private buf: Birth[] = [];
  get connected() { return !!this.ws; }
  take() { return this.buf.splice(0); }
  close() { try { this.ws?.close(); } catch { /* sudah tertutup */ } this.ws = undefined; }
  async connect() {
    const now = Date.now();
    if (this.ws && now - this.last > 120_000) this.close();
    if (this.ws || now - this.tried < 30_000) return;
    this.tried = now;
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 8000);
    let r: any;
    try { r = await fetch("https://pumpportal.fun/api/data", { headers: { Upgrade: "websocket" }, signal: abort.signal }); }
    finally { clearTimeout(timer); }
    const ws = r.webSocket;
    if (!ws) throw new Error("PumpPortal: websocket gagal");
    ws.accept();
    ws.send(JSON.stringify({ method: "subscribeNewToken" }));
    ws.addEventListener("message", (e: any) => {
      try {
        const d = JSON.parse(e.data);
        this.last = Date.now();
        if (d.txType !== "create" || d.pool !== "pump" || !d.mint || !d.bondingCurveKey) return;
        this.buf.push({ mint: d.mint, symbol: String(d.symbol ?? "?").slice(0, 16), curve: d.bondingCurveKey, dev: String(d.traderPublicKey), devSol: Number(d.solAmount) || 0, vsol: Number(d.vSolInBondingCurve) || 0, at: Date.now() });
        if (this.buf.length > 90) this.buf.shift();
      } catch { /* pesan bukan JSON */ }
    });
    const drop = () => { if (this.ws === ws) this.ws = undefined; };
    ws.addEventListener("close", drop); ws.addEventListener("error", drop);
    this.ws = ws; this.last = now;
  }
}
