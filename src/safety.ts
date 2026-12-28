// Pemeriksaan keamanan sebelum beli. Gagal diperiksa = tidak dibeli (fail closed).
import type { Market } from "./brain";
import { getJson, jupiter } from "./feeds";
import { isMayhem } from "./early";

export type Verdict = { ok: true; risk: number } | { ok: false; why: string; ttlMin: number };
const passed = new Map<string, { until: number; risk: number; size: number; price: number; liq: number }>();
export const resetSafety = () => { passed.clear(); audits.clear(); };

const DANGEROUS_EXTENSIONS: Record<string, string> = {
  permanentDelegate: "token bisa dipindah paksa", transferHook: "transfer dikendalikan program lain",
  transferFeeConfig: "ada pajak transfer", nonTransferable: "tidak bisa dipindahkan", defaultAccountState: "akun bisa dibekukan",
  pausable: "penerbit dapat menghentikan transfer", confidentialTransferMint: "confidential transfer tidak didukung",
  confidentialTransferFeeConfig: "confidential transfer fee tidak didukung", mintCloseAuthority: "mint memiliki close authority",
  interestBearingConfig: "interest-bearing token belum didukung", scaledUiAmount: "scaled UI amount belum didukung",
};
const SAFE_EXTENSIONS = new Set(["metadataPointer", "tokenMetadata", "groupPointer", "groupMemberPointer", "tokenGroup", "tokenGroupMember"]);
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPF6zBz3mR8t1b4xV4";

/** Cadangan saat RugCheck mati: baca mint authority, freeze authority, dan ekstensi Token-2022 langsung on-chain. */
const TOKEN_PROGRAMS = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPF6zBz3mR8t1b4xV4",
]);

async function onchain(mint: string, expectedDecimals: number | undefined, env: any, errors: string[]): Promise<Verdict> {
  const rpcs = [env?.SOLANA_RPC_URL, env?.HELIUS_API_KEY && `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}`,
    "https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"].filter((v, i, a): v is string => typeof v === "string" && !!v && a.indexOf(v) === i);
  for (const url of rpcs) {
    try {
      const d = await getJson(url, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed" }] }) }, { attempts: 1 });
      const value = d.result?.value;
      const info = value?.data?.parsed?.info;
      if (!value || !info || !TOKEN_PROGRAMS.has(value.owner) || info.isInitialized !== true ||
          !Number.isInteger(info.decimals) || info.decimals < 0 || info.decimals > 18 || (expectedDecimals !== undefined && info.decimals !== expectedDecimals) ||
          !Object.prototype.hasOwnProperty.call(info, "mintAuthority") ||
          !Object.prototype.hasOwnProperty.call(info, "freezeAuthority")) continue;
      if (info.mintAuthority !== null) return { ok: false, why: "mint authority masih aktif", ttlMin: 60 };
      if (info.freezeAuthority !== null) return { ok: false, why: "freeze authority masih aktif", ttlMin: 60 };
      if (info.extensions !== undefined && !Array.isArray(info.extensions)) continue;
      if (value.owner === TOKEN_2022_PROGRAM && !Array.isArray(info.extensions)) continue;
      for (const ext of info.extensions ?? []) {
        const name = typeof ext?.extension === "string" ? ext.extension : "";
        if (DANGEROUS_EXTENSIONS[name]) return { ok: false, why: DANGEROUS_EXTENSIONS[name], ttlMin: 60 };
        if (!SAFE_EXTENSIONS.has(name)) return { ok: false, why: `ekstensi Token-2022 belum didukung${name ? `: ${name.slice(0, 32)}` : ""}`, ttlMin: 15 };
      }
      return { ok: true, risk: 50 };
    } catch { errors.push(`RPC gagal: ${new URL(url).host}`); }
  }
  return { ok: false, why: "keamanan tidak bisa diperiksa", ttlMin: 2 };
}

const needsLp = (m: Market) => !m.dex || m.dex === "raydium" || m.dex === "pumpswap";

/**
 * Cadangan RugCheck: GoPlus (gratis tanpa key, 30 permintaan/menit, satu mint per permintaan).
 * Fail-closed: field yang hilang atau tidak dikenali dianggap belum aman.
 */
async function goplus(m: Market, errors: string[]): Promise<Verdict> {
  const no = (why: string, ttlMin = 2): Verdict => ({ ok: false, why, ttlMin });
  let t: any;
  try {
    const d = await getJson(`https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${m.mint}`, {}, { attempts: 1, gap: 2_100, ttl: 60_000 });
    t = d?.result?.[m.mint];
  } catch (e) { errors.push(String(e)); return no("RugCheck dan GoPlus tidak tersedia"); }
  if (!t) return no("GoPlus belum punya data token ini", 3);
  for (const key of ["mintable", "freezable", "closable", "balance_mutable_authority"]) {
    if (t[key]?.status === "1") return no(`GoPlus: ${key} aktif`, 60);
    if (t[key]?.status !== "0") return no(`GoPlus: status ${key} belum diketahui`, 3);
  }
  if (t.non_transferable !== "0" || t.default_account_state === "2") return no("GoPlus: token bisa tidak dapat dipindahkan", 15);
  if (!Array.isArray(t.transfer_hook) || t.transfer_hook.length) return no("GoPlus: transfer hook ada atau belum diketahui", 15);
  if (!t.transfer_fee || typeof t.transfer_fee !== "object" || Object.keys(t.transfer_fee).length) return no("GoPlus: pajak transfer ada atau belum diketahui", 15);
  if (needsLp(m)) {
    const pool = Array.isArray(t.dex) ? t.dex.find((x: any) => !!m.pool && x?.id === m.pool) : undefined;
    if (!(Number(pool?.burn_percent) >= 25)) return no("GoPlus: penguncian likuiditas pool ini belum terbukti", 3);
  }
  return { ok: true, risk: 50 };
}

async function rugcheck(m: Market, env: any, errors: string[]): Promise<Verdict> {
  let d: any;
  try { d = await getJson(`https://api.rugcheck.xyz/v1/tokens/${m.mint}/report/summary`, {}, { attempts: 1, ttl: 60_000 }); }
  catch (e) {
    errors.push(String(e));
    // Kurva pump.fun cukup dilanjutkan ke cek on-chain; pool lain wajib lolos penyedia cadangan.
    return m.dex === "pumpfun" ? { ok: true, risk: 50 } : goplus(m, errors);
  }
  if (!Array.isArray(d.risks) || !Number.isFinite(d.score_normalised)) return { ok: false, why: "laporan RugCheck belum lengkap", ttlMin: 3 };
  const danger = d.risks.find((r: any) => r.level === "danger");
  if (danger) return { ok: false, why: `RugCheck: ${String(danger.name).slice(0, 40)}`, ttlMin: 60 };
  if (d.score_normalised >= 60) return { ok: false, why: "skor risiko RugCheck tinggi", ttlMin: 30 };
  if (needsLp(m)) {
    if (!Number.isFinite(d.lpLockedPct)) return { ok: false, why: "status penguncian likuiditas belum diketahui", ttlMin: 3 };
    if (d.lpLockedPct < 25) return { ok: false, why: "likuiditas pool belum dikunci", ttlMin: 15 };
  }
  return { ok: true, risk: d.score_normalised };
}

const audits = new Map<string, { until: number; t: any }>();
const freshAudit = (mint: string) => { const a = audits.get(mint); return a && a.until > Date.now() ? a.t : undefined; };

/** Data token Jupiter yang sedang di-cache (dipakai juga untuk statistik trader). */
export const auditOf = (mint: string) => freshAudit(mint);

/** Satu request Jupiter untuk banyak kandidat sekaligus (maks. 100), supaya hemat batas permintaan. */
export async function prefetchAudits(mints: string[], env: any, errors: string[]) {
  const need = mints.filter((m) => !freshAudit(m)).slice(0, 100);
  if (!need.length) return;
  try {
    for (const t of await jupiter(`search?query=${need.join(",")}`, env?.JUPITER_API_KEY)) audits.set(t.id, { until: Date.now() + 60_000, t });
    while (audits.size > 300) audits.delete(audits.keys().next().value!);
  } catch { errors.push("Jupiter: data pemegang tidak bisa diambil, pembelian ditunda"); }
}

/** Data pemegang dan dev dari Jupiter. Tidak ada data = tidak dibeli. */
function holders(t: any): { why: string; ttlMin: number } | null {
  const a = t?.audit, no = (why: string, ttlMin = 30) => ({ why, ttlMin });
  if (!a || typeof a !== "object") return no("data audit pemegang belum tersedia", 2);
  // Jupiter menyatakan isSus hanya hadir ketika token ditandai mencurigakan.
  if (Object.prototype.hasOwnProperty.call(a, "isSus")) return no("ditandai mencurigakan oleh Jupiter");
  if (a.mintAuthorityDisabled !== true) return no("status mint authority belum aman atau belum diketahui", 2);
  if (a.freezeAuthorityDisabled !== true) return no("status freeze authority belum aman atau belum diketahui", 2);
  if (!Number.isFinite(a.topHoldersPercentage) || a.topHoldersPercentage < 0 || a.topHoldersPercentage > 100)
    return no("konsentrasi top holder belum bisa diverifikasi", 2);
  if (a.topHoldersPercentage > 40) return no(`10 pemegang teratas menguasai ${Math.round(a.topHoldersPercentage)}%`);
  if (!Number.isFinite(t.holderCount) || t.holderCount < 50) return no("jumlah pemegang belum cukup atau belum diketahui", 5);
  // Field devBalancePercentage/devMints bukan field inti yang dijamin oleh schema Token API.
  // Pakai hanya ketika provider benar-benar mengembalikannya; jangan tafsirkan field hilang sebagai nol.
  if (Number.isFinite(a.devBalancePercentage) && a.devBalancePercentage > 10)
    return no(`dev masih memegang ${Math.round(a.devBalancePercentage)}%`);
  if (Number.isFinite(a.devMints) && a.devMints > 100) return no("pembuat sudah meluncurkan ratusan token");
  return null;
}

const SOL = "So11111111111111111111111111111111111111112";
export const MAX_IMPACT = 0.15;

/** Simulasi jual lewat quote Jupiter: harus ada rute kembali ke SOL dengan price impact wajar. */
async function sellRoute(m: Market, decimals: unknown, size: number, env: any, errors: string[]): Promise<{ why: string; ttlMin: number } | null> {
  if (!Number.isInteger(decimals) || Number(decimals) < 0 || Number(decimals) > 18 ||
      !Number.isFinite(m.price) || !(m.price > 0) || !Number.isFinite(size) || !(size > 0))
    return { why: "ukuran token atau harga untuk simulasi jual tidak valid", ttlMin: 2 };
  const rawAmount = (size / m.price) * (10 ** Number(decimals));
  if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > Number.MAX_SAFE_INTEGER)
    return { why: "jumlah token untuk quote jual di luar batas presisi", ttlMin: 2 };
  const amount = String(Math.floor(rawAmount));
  const key = typeof env?.JUPITER_API_KEY === "string" && env.JUPITER_API_KEY.length >= 8 ? env.JUPITER_API_KEY : undefined;
  try {
    const params = new URLSearchParams({ inputMint: m.mint, outputMint: SOL, amount });
    let q: any, impact: number;
    if (key) {
      // Swap API V2 /order memberi quote tanpa taker, sehingga tidak membuat transaksi.
      q = await getJson(`https://api.jup.ag/swap/v2/order?${params.toString()}`,
        { headers: { "x-api-key": key } }, { attempts: 1, gap: 1_100 });
      const impactPctPoints = Number(q?.priceImpact); // V2: percentage points, mis. -0.1 = -0.1%
      impact = Math.abs(impactPctPoints) / 100;
    } else {
      // Mode kompatibilitas gratis: V1 masih dipakai hanya bila key V2 tidak dikonfigurasi.
      // Semua field rute tetap divalidasi; endpoint/provider gagal berarti UNKNOWN.
      q = await getJson(`https://api.jup.ag/swap/v1/quote?${params.toString()}&slippageBps=500`, {}, { attempts: 1, gap: 2_100 });
      const impactRatio = Number(q?.priceImpactPct);
      impact = Math.abs(impactRatio);
    }
    const outAmount = typeof q?.outAmount === "string" ? Number(q.outAmount) : Number(q?.outAmount);
    if (q?.inputMint !== m.mint || q?.outputMint !== SOL || !(Number(q?.inAmount) > 0) ||
        !(Number.isFinite(outAmount) && outAmount > 0) || !Array.isArray(q?.routePlan) || q.routePlan.length === 0 ||
        !Number.isFinite(impact))
      return { why: "quote jual tidak lengkap atau rute tidak valid", ttlMin: 2 };
    return impact > MAX_IMPACT ? { why: "price impact jual terlalu besar", ttlMin: 10 } : null;
  } catch (e) {
    errors.push(`Jupiter: verifikasi rute jual gagal (${String(e).slice(0, 70)})`);
    if (/HTTP 400/.test(String(e))) return { why: "Jupiter tidak menemukan rute jual", ttlMin: 5 };
    return { why: "rute jual belum dapat diverifikasi (provider tidak tersedia)", ttlMin: 2 };
  }
}

/** Koin Mayhem Mode pump.fun tidak pernah dibeli, di jalur mana pun. */
async function mayhemBlock(mint: string, env: any, errors: string[]): Promise<Verdict | null> {
  const m = await isMayhem(mint, env, errors);
  if (m === false) return null;
  return m ? { ok: false, why: "koin Mayhem Mode pump.fun (diblokir)", ttlMin: 1440 } : { ok: false, why: "status Mayhem belum bisa dipastikan", ttlMin: 1 };
}

export function cached(mint: string): number | undefined {
  const c = passed.get(mint);
  return c && c.until > Date.now() ? c.risk : undefined;
}

/**
 * Cek cepat jalur Hype: koin berumur menit belum punya 50 pemegang atau audit lengkap.
 * Kurva pump.fun cukup dibaca on-chain (mint/freeze authority, ekstensi); pool lain juga wajib lolos RugCheck.
 */
export async function quickCheck(m: Market, env: any, errors: string[]): Promise<Verdict> {
  const mayhem = await mayhemBlock(m.mint, env, errors);
  if (mayhem) return mayhem;
  if (m.dex !== "pumpfun") { const r = await rugcheck(m, env, errors); if (!r.ok) return r; }
  return onchain(m.mint, m.dex === "pumpfun" ? 6 : undefined, env, errors);
}

export async function checkToken(m: Market, env: any, errors: string[], size = 10): Promise<Verdict> {
  const prior = passed.get(m.mint);
  // Cache hanya untuk snapshot yang sama, jumlah simulasi sama, dan umur sangat pendek.
  if (prior && prior.until > Date.now() && prior.size === size && prior.price === m.price && prior.liq === m.liq)
    return { ok: true, risk: prior.risk };
  const mayhem = await mayhemBlock(m.mint, env, errors);
  if (mayhem) return mayhem;
  const v = await rugcheck(m, env, errors);
  if (!v.ok) return v;
  await prefetchAudits([m.mint], env, errors);
  const t = freshAudit(m.mint), bad = holders(t);
  if (bad) return { ok: false, ...bad };
  // Authority dan ekstensi SPL Token/Token-2022 harus terbaca dan cocok dengan data Token API.
  const chain = await onchain(m.mint, Number(t.decimals), env, errors);
  if (!chain.ok) return chain;
  const sell = await sellRoute(m, t.decimals, size, env, errors);
  if (sell) return { ok: false, ...sell };
  passed.set(m.mint, { until: Date.now() + 30_000, risk: v.risk, size, price: m.price, liq: m.liq });
  if (passed.size > 200) passed.delete(passed.keys().next().value!);
  return v;
}
