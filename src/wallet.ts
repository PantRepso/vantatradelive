// Dompet khusus bot. Kunci hanya ada di Cloudflare Secret, tidak pernah dikirim ke browser.
import { base58Encode } from "./early";

const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function decode58(s: string) {
  let n = 0n;
  for (const ch of s) { const i = A.indexOf(ch); if (i < 0) throw new Error("kunci bukan base58"); n = n * 58n + BigInt(i); }
  const out: number[] = [];
  while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const ch of s) { if (ch !== "1") break; out.unshift(0); }
  return new Uint8Array(out);
}
function secret(env: any) {
  const k = decode58(String(env.SOLANA_PRIVATE_KEY).trim());
  if (k.length !== 64) throw new Error("SOLANA_PRIVATE_KEY harus 64 byte base58");
  return k;
}
export const walletAddress = (env: any) => base58Encode(secret(env).slice(32));

export async function rpc(env: any, method: string, params: unknown[]): Promise<any> {
  const url = env?.SOLANA_RPC_URL || (env?.HELIUS_API_KEY ? `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}` : "https://api.mainnet-beta.solana.com");
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(8000) });
  const d: any = await res.json();
  if (d.error || d.result === undefined) throw new Error(`${method}: ${d.error?.message ?? res.status}`);
  return d.result;
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

export async function send(env: any, order: { action: "buy" | "sell"; mint: string; amount: number | string }, before: (sig: string) => Promise<void>) {
  const key = secret(env), me = base58Encode(key.slice(32)), buy = order.action === "buy";
  const res = await fetch("https://pumpportal.fun/api/trade-local", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ publicKey: me, ...order, denominatedInSol: String(buy), slippage: buy ? 15 : 30, priorityFee: 0.00005, pool: "auto" }) });
  if (!res.ok) throw new Error(`PumpPortal ${res.status}`);
  const tx = new Uint8Array(await res.arrayBuffer());
  // Format: jumlah tanda tangan, tanda tangan, lalu pesan. Hanya terima 1 penanda tangan: dompet ini.
  if (tx[0] !== 1) throw new Error("transaksi butuh penanda tangan lain");
  const msg = tx.slice(65), head = msg[0] & 0x80 ? 1 : 0;
  if (msg[head] !== 1 || base58Encode(msg.slice(head + 4, head + 36)) !== me) throw new Error("pembayar biaya bukan dompet bot");
  checkInstructions(msg, me, String(env.LIVE_EXTRA_PROGRAMS ?? "").split(",").filter(Boolean));
  const pkcs8 = new Uint8Array([0x30, 0x2e, 2, 1, 0, 0x30, 5, 6, 3, 0x2b, 0x65, 0x70, 4, 0x22, 4, 0x20, ...key.slice(0, 32)]);
  const signer = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, signer, msg));
  tx.set(sig, 1);
  // Simulasi dulu: tolak bila SOL yang keluar melebihi batas.
  const pre = (await rpc(env, "getBalance", [me])).value;
  const sim = (await rpc(env, "simulateTransaction", [b64(tx), { encoding: "base64", accounts: { encoding: "base64", addresses: [me] } }])).value;
  if (sim.err) throw new Error(`simulasi gagal ${JSON.stringify(sim.err)}`);
  const spend = (pre - sim.accounts[0].lamports) / 1e9, limit = (buy ? Number(order.amount) * 1.2 : 0) + 0.006;
  if (!(spend <= limit)) throw new Error(`pengeluaran ${spend} SOL melebihi batas`);
  const id = base58Encode(sig);
  await before(id); // dicatat sebelum dikirim, supaya tidak pernah beli dua kali
  await rpc(env, "sendTransaction", [b64(tx), { encoding: "base64", maxRetries: 3 }]);
}

export async function status(env: any, sig: string): Promise<"ok" | "gagal" | "wait" | "hilang"> {
  try {
    const s = (await rpc(env, "getSignatureStatuses", [[sig], { searchTransactionHistory: true }])).value[0];
    return !s ? "hilang" : s.err ? "gagal" : s.confirmationStatus === "processed" ? "wait" : "ok";
  } catch { return "wait"; }
}
export async function txDelta(env: any, sig: string): Promise<number | null> {
  try {
    const t = await rpc(env, "getTransaction", [sig, { encoding: "json", maxSupportedTransactionVersion: 0 }]);
    return t ? (t.meta.postBalances[0] - t.meta.preBalances[0]) / 1e9 : null;
  } catch { return null; }
}
export async function tokenBalance(env: any, mint: string): Promise<number | null> {
  try {
    const r = await rpc(env, "getTokenAccountsByOwner", [walletAddress(env), { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]);
    return r.value.reduce((n: number, a: any) => n + Number(a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  } catch { return null; }
}

const SYSTEM = "11111111111111111111111111111111", TOKENS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const PROGRAMS = [SYSTEM, ...TOKENS, "ComputeBudget111111111111111111111111111111", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P", "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"];
/** Tolak program asing serta perintah token yang bisa memindahkan aset atau memberi izin. */
export function checkInstructions(msg: Uint8Array, me: string, extra: string[] = []) {
  let at = (msg[0] & 0x80 ? 1 : 0) + 3;
  const len = () => { let n = 0, shift = 0, b: number; do { b = msg[at++]; n |= (b & 127) << shift; shift += 7; } while (b & 128); return n; };
  const keys = Array.from({ length: len() }, () => base58Encode(msg.slice(at, (at += 32))));
  at += 32; // blockhash
  for (let i = len(); i > 0; i--) {
    const program = keys[msg[at++]], accounts = Array.from({ length: len() }, () => msg[at++]), n = len(), data = msg.slice(at, (at += n));
    if (!program || ![...PROGRAMS, ...extra].includes(program)) throw new Error(`program tidak diizinkan: ${program}`);
    // Token: hanya tutup akun (ke dompet sendiri), sync, dan inisialisasi.
    if (TOKENS.includes(program) && !([17, 18, 22].includes(data[0]) || (data[0] === 9 && keys[accounts[1]] === me))) throw new Error(`perintah token ${data[0]} ditolak`);
    if (program === SYSTEM && data[0] !== 2) throw new Error("perintah System selain transfer ditolak");
  }
}
