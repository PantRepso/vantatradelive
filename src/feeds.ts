// Sumber data gratis dengan cadangan. Kunci API bersifat opsional.
import type { Market } from "./brain";
import { projectLinks } from "./project";
import { collect } from "./intel";

const cooling = new Map<string, number>();
const nextAllowed = new Map<string, number>();
const cache = new Map<string, { expiresAt: number; value: unknown }>();
let pacing = true;
let secondOpinionAt = 0;
const SECOND_OPINION_MS = 12_000; // hemat kuota sumber cadangan
export interface SourceStatus { host: string; ok: boolean; okAt: number; failAt: number; error: string }
const health = new Map<string, SourceStatus>();
function mark(host: string, error?: unknown) {
  const s = health.get(host) ?? { host, ok: true, okAt: 0, failAt: 0, error: "" };
  if (error === undefined) { s.ok = true; s.okAt = Date.now(); }
  else { s.ok = false; s.failAt = Date.now(); s.error = String(error instanceof Error ? error.message : error).slice(0, 100); }
  health.set(host, s);
}
/** Status terakhir tiap sumber data (hanya di memori). */
export const sourceStatus = () => [...health.values()].sort((a, b) => a.host.localeCompare(b.host));

/** Dipakai tes agar cache dan jeda antar-tes tidak saling memengaruhi. */
export function resetFeeds(opts: { pacing?: boolean } = {}) { pacing = opts.pacing ?? true; cooling.clear(); nextAllowed.clear(); cache.clear(); health.clear(); secondOpinionAt = 0; opinions.clear(); }

export const isMint = (m: unknown): m is string => typeof m === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m);
const cleanSymbol = (s: unknown) => String(s ?? "?").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, "").slice(0, 16) || "?";
const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Opts { ttl?: number; attempts?: number; timeout?: number; gap?: number }

/** GET/POST JSON dengan cache opsional, jeda per host, dan jeda panjang setelah HTTP 429. */
export async function getJson(url: string, init: RequestInit = {}, opts: Opts = {}): Promise<any> {
  const host = new URL(url).host;
  const isGet = (init.method ?? "GET").toUpperCase() === "GET";
  const ttl = isGet ? opts.ttl ?? 0 : 0;
  const hit = ttl ? cache.get(url) : undefined;
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  if (Date.now() < (cooling.get(host) ?? 0)) throw new Error(`${host}: jeda setelah HTTP 429`);

  const gap = !pacing ? 0 : opts.gap ?? (host.includes("geckoterminal") ? 6_100 : host.includes("dexscreener") ? 220 : 250);
  const now = Date.now(), slot = Math.max(now, nextAllowed.get(host) ?? now);
  // Antrean terlalu panjang: gagal cepat supaya sumber cadangan mengambil alih.
  if (slot - now > 8_000) throw new Error(`${host}: antrean penuh`);
  nextAllowed.set(host, slot + gap);
  if (slot > now) await sleep(slot - now);

  const attempts = opts.attempts ?? 2;
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(opts.timeout ?? 6_000) });
      if (res.status === 429) {
        const raw = res.headers.get("retry-after");
        const sec = raw ? (Number.isFinite(Number(raw)) ? Number(raw) : (Date.parse(raw) - Date.now()) / 1000) : 60;
        cooling.set(host, Date.now() + Math.max(30_000, Math.min(15 * 60_000, sec * 1000 || 60_000)));
        throw new Error(`${host} HTTP 429`);
      }
      if (!res.ok) throw new Error(`${host} HTTP ${res.status}`);
      const data = await res.json();
      mark(host);
      if (ttl) {
        cache.set(url, { expiresAt: Date.now() + ttl, value: data });
        if (cache.size > 300) cache.delete(cache.keys().next().value!);
      }
      return data;
    } catch (e) {
      lastError = e;
      if (/HTTP 4\d\d/.test(String(e))) break; // kesalahan klien tidak akan hilang dengan diulang
      if (i < attempts - 1) await sleep(350);
    }
  }
  // Quote tanpa rute (HTTP 400) adalah jawaban normal, bukan sumber yang mati.
  if (!((url.includes("/quote?") || url.includes("/swap/v2/order?")) && /HTTP 400/.test(String(lastError)))) mark(host, lastError);
  else mark(host);
  throw lastError instanceof Error ? lastError : new Error(`${host}: permintaan gagal`);
}

/** Jupiter Tokens V2. Tanpa key dibatasi 0,5 request/detik; key gratis 1 request/detik. */
export function jupiter(path: string, key?: string, ttl = 0): Promise<any[]> {
  return getJson(`https://api.jup.ag/tokens/v2/${path}`, key ? { headers: { "x-api-key": key } } : {}, { ttl, attempts: 1, gap: key ? 1_100 : 2_100 });
}

export interface Found { baru: Map<string, string>; bangkit: Map<string, string>; proyek: Map<string, { site: string; x: string }> }
export interface Want { baru: boolean; proyek?: boolean; bangkit: null | ((ageMin: number, liq: number | null, mcap: number | null) => boolean) }
const BANGKIT_LISTS = ["toptrending/1h", "toptraded/1h", "toptrending/6h", "toptraded/6h", "toptrending/24h", "toptraded/24h"];

const LAUNCHPADS = ["meteora-dbc", "raydium-launchlab", "boop-fun"];

/**
 * Token kandidat per jalur, beserta sumber temuannya.
 * Jalur Kebangkitan hanya menambah satu request Jupiter per menit; trending pool Gecko dipakai bersama.
 */
export async function discover(errors: string[], key?: string, want: Want = { baru: true, bangkit: null }): Promise<Found> {
  const out: Found = { baru: new Map(), bangkit: new Map(), proyek: new Map() };
  // Profil DexScreener sudah membawa tautan proyek: dipakai tanpa permintaan tambahan.
  const profile = (t: any, src: string) => {
    if (t.chainId !== "solana") return;
    collect(t.tokenAddress, "dexscreener", Array.isArray(t.links) ? t.links : []);
    if (want.baru) put("baru", t.tokenAddress, src);
    if (!want.proyek || !isMint(t.tokenAddress)) return;
    const links = Array.isArray(t.links) ? t.links : [];
    const { site, x } = projectLinks(links.filter((l: any) => !l?.type), links.filter((l: any) => l?.type === "twitter"));
    if (site && x) out.proyek.set(t.tokenAddress, { site, x });
  };
  const put = (lane: "baru" | "bangkit", mint: unknown, src: string) => { if (isMint(mint) && !out[lane].has(mint)) out[lane].set(mint, src); };
  const get = (url: string) => getJson(url, {}, { ttl: 45_000 });
  const age = (at: unknown) => (typeof at === "string" ? (Date.now() - Date.parse(at)) / 60_000 : NaN);
  // Endpoint bergiliran tiap menit: jeda antar-permintaan per host tidak sampai menahan pembaruan harga.
  const minute = Math.floor(Date.now() / 60_000), odd = minute % 2 === 1;
  const sources: (() => Promise<void>)[] = [];
  if (want.baru) sources.push(
    async () => { for (const t of await jupiter(odd ? "toporganicscore/5m?limit=30" : "recent", key, 45_000)) put("baru", t.id, odd ? "jupiter organik" : "jupiter baru"); },
  );
  if (want.baru) sources.push(
    // Koin muda yang sedang trending, digilir tiap menit.
    async () => {
      const list = ["toptrending/5m", "toptraded/5m", "toptrending/1h"][minute % 3];
      for (const t of await jupiter(`${list}?limit=50`, key, 45_000)) if (age(t.firstPool?.createdAt) <= 1440) put("baru", t.id, "jupiter trending");
    },
    // API situs pump.fun tidak resmi: bisa berubah atau diblokir kapan saja.
    async () => {
      const d = await get(`https://frontend-api-v3.pump.fun/coins?offset=0&limit=50&sort=${odd ? "market_cap" : "last_trade_timestamp"}&order=DESC&includeNsfw=false`);
      for (const t of d) collect(t.mint, "pumpfun", [t.website, t.twitter, t.telegram], t.symbol);
      for (const t of d) if (!t.created_timestamp || Date.now() - t.created_timestamp <= 86_400_000) put("baru", t.mint, "pumpfun");
    },
  );
  if (want.baru || want.proyek) sources.push(
    async () => { for (const t of await get("https://api.dexscreener.com/token-profiles/latest/v1")) profile(t, "dexscreener profil"); },
    async () => { for (const t of await get("https://api.dexscreener.com/token-boosts/latest/v1")) profile(t, "dexscreener boost"); },
  );
  // Launchpad selain pump.fun, digilir satu per dua menit (API publik GeckoTerminal, tanpa key).
  if (want.baru && !odd) sources.push(async () => {
    const dex = LAUNCHPADS[Math.floor(minute / 2) % LAUNCHPADS.length];
    const d = await get(`https://api.geckoterminal.com/api/v2/networks/solana/dexes/${dex}/pools?sort=h24_tx_count_desc`);
    for (const p of d.data) {
      const mint = p.relationships?.base_token?.data?.id?.replace("solana_", "");
      if (age(p.attributes?.pool_created_at) <= 1440 && isMint(mint)) out.baru.set(mint, `gecko ${dex}`);
    }
  });
  if (want.baru || (want.bangkit && odd)) sources.push(async () => {
    const d = await get(`https://api.geckoterminal.com/api/v2/networks/solana/${odd ? "trending_pools" : "new_pools"}`);
    for (const p of d.data) {
      const mint = p.relationships?.base_token?.data?.id?.replace("solana_", ""), a = p.attributes ?? {}, src = odd ? "gecko trending" : "gecko baru";
      if (want.baru) put("baru", mint, src);
      if (odd && want.bangkit?.(age(a.pool_created_at), Number(a.reserve_in_usd) || null, Number(a.market_cap_usd) || null)) put("bangkit", mint, src);
    }
  });
  const fits = want.bangkit;
  if (fits) {
    const list = BANGKIT_LISTS[minute % BANGKIT_LISTS.length];
    sources.push(async () => {
      for (const t of await jupiter(`${list}?limit=50`, key, 45_000))
        if (fits(age(t.firstPool?.createdAt), Number(t.liquidity) || null, Number(t.mcap) || null)) put("bangkit", t.id, `jupiter ${list.replace("/", " ")}`);
    });
  }
  let good = 0;
  const failed: string[] = [];
  await Promise.all(sources.map(async (run) => {
    try { await run(); good++; } catch (e) { failed.push(String(e)); }
  }));
  // Satu sumber gagal itu biasa; baru dilaporkan bila mayoritas mati.
  if (good < Math.min(2, sources.length)) errors.push(...failed);
  return out;
}

function fromDex(pairs: any[], wanted: Set<string>, map: Map<string, Market>) {
  for (const p of pairs) {
    const mint = p.baseToken?.address;
    if (!wanted.has(mint)) continue;
    let liq = num(p.liquidity?.usd), est = false;
    const native = num(p.priceNative), price = num(p.priceUsd);
    // Kurva pump.fun tidak punya field likuiditas: taksir dari cadangan virtual (k = 30 SOL x 1,073 miliar token).
    if (!liq && p.dexId === "pumpfun" && p.quoteToken?.symbol === "SOL" && native > 0) { liq = (2 * Math.sqrt(3.219e10 * native) * price) / native; est = true; }
    // Angka yang tidak dikirim berbeda dari nol: jangan dianggap likuiditas ditarik.
    const noLiq = !est && p.liquidity?.usd == null;
    const old = map.get(mint);
    const newHasMcap = num(p.marketCap) > 0, oldHasMcap = !!old && old.mcap > 0;
    const active = num(p.volume?.h1) + num(p.volume?.m5) + num(p.txns?.m5?.buys) + num(p.txns?.m5?.sells) > 0;
    const oldActive = !!old && (old.vol1h ?? 0) + old.vol5 + old.buys + old.sells > 0;
    // Pool tanpa transaksi menyimpan harga basi: tidak boleh mengalahkan pool yang aktif.
    if (old && oldActive && !active) continue;
    // Pilih pool dengan MC eksplisit sebelum membandingkan likuiditas. FDV tidak boleh menjadi pengganti MC.
    if (old && !(active && !oldActive) && ((oldHasMcap && !newHasMcap) || (oldHasMcap === newHasMcap
      && !(old.noLiq && !noLiq) && (noLiq || (est !== !!old.est ? est : old.liq >= liq))))) continue;
    collect(mint, "dexscreener", [...(Array.isArray(p.info?.websites) ? p.info.websites : []), ...(Array.isArray(p.info?.socials) ? p.info.socials : [])], p.baseToken.symbol);
    map.set(mint, { ...projectLinks(p.info?.websites, p.info?.socials), mint, symbol: cleanSymbol(p.baseToken.symbol), price, liq,
      // Jangan pernah mengganti Market Cap yang tidak tersedia dengan FDV. Keduanya metrik berbeda.
      mcap: num(p.marketCap), ...(num(p.fdv) > 0 ? { fdv: num(p.fdv) } : {}), ...(newHasMcap ? { mcapSource: "DexScreener" } : {}),
      dex: p.dexId, est, noLiq, liqSrc: est ? "kurva" : "DexScreener",
      buys: num(p.txns?.m5?.buys), sells: num(p.txns?.m5?.sells), vol5: num(p.volume?.m5), chg5: num(p.priceChange?.m5),
      pool: p.pairAddress, ...(p.volume?.h1 != null ? { vol1h: num(p.volume.h1), chg1h: num(p.priceChange?.h1) } : {}),
      ageMin: p.pairCreatedAt ? (Date.now() - p.pairCreatedAt) / 60000 : 1e9 });
  }
}

/** Cadangan data pasar: GeckoTerminal (maks. 30 token per panggilan). */
export function geckoMarkets(mints: string[]): Promise<Market[]> {
  return poolMarkets("https://api.geckoterminal.com/api/v2", mints);
}

/** Cadangan terakhir, hanya bila ada key demo gratis: data onchain CoinGecko (bentuknya sama dengan GeckoTerminal). */
export function coingeckoMarkets(mints: string[], key: string): Promise<Market[]> {
  return poolMarkets("https://api.coingecko.com/api/v3/onchain", mints, { headers: { "x-cg-demo-api-key": key } });
}

async function poolMarkets(base: string, mints: string[], init: RequestInit = {}): Promise<Market[]> {
  const d = await getJson(`${base}/networks/solana/tokens/multi/${mints.join(",")}?include=top_pools`, init, { attempts: 1 });
  const pools = new Map<string, any>((d.included ?? []).map((p: any) => [p.id, p.attributes]));
  const source = base.includes("coingecko.com") ? "CoinGecko Onchain" : "GeckoTerminal";
  return d.data.flatMap((t: any) => {
    const a = t.attributes, p = pools.get(t.relationships?.top_pools?.data?.[0]?.id);
    if (!p || !a.price_usd) return [];
    return [{ mint: a.address, symbol: cleanSymbol(a.symbol), price: num(a.price_usd), liq: num(p.reserve_in_usd), noLiq: p.reserve_in_usd == null, liqSrc: "GeckoTerminal",
      // FDV disimpan terpisah; tidak boleh masuk ke kolom/ambang Market Cap.
      mcap: num(a.market_cap_usd), ...(num(a.fdv_usd) > 0 ? { fdv: num(a.fdv_usd) } : {}), ...(num(a.market_cap_usd) > 0 ? { mcapSource: source } : {}), buys: num(p.transactions?.m5?.buys), sells: num(p.transactions?.m5?.sells),
      vol5: num(p.volume_usd?.m5), chg5: num(p.price_change_percentage?.m5),
      pool: p.address, ...(p.volume_usd?.h1 != null ? { vol1h: num(p.volume_usd.h1), chg1h: num(p.price_change_percentage?.h1) } : {}),
      ageMin: p.pool_created_at ? (Date.now() - Date.parse(p.pool_created_at)) / 60000 : 1e9 }];
  });
}

/** Cadangan kedua. Token tanpa angka likuiditas dilewati agar tidak dianggap "likuiditas ditarik". */
export async function jupiterMarkets(mints: string[], key?: string): Promise<Market[]> {
  const found = await jupiter(`search?query=${mints.join(",")}`, key);
  for (const t of found) collect(t.id, "jupiter", [t.website, t.twitter, t.telegram, t.discord], t.symbol);
  return found.filter((t) => t.usdPrice > 0 && t.liquidity > 0).map((t) => ({
    mint: t.id, symbol: cleanSymbol(t.symbol), price: num(t.usdPrice), liq: num(t.liquidity), liqSrc: "Jupiter",
    // API Jupiter menyediakan mcap dan fdv secara terpisah; jangan fallback lintas-metrik.
    mcap: num(t.mcap), ...(num(t.fdv) > 0 ? { fdv: num(t.fdv) } : {}), ...(num(t.mcap) > 0 ? { mcapSource: "Jupiter" } : {}),
    buys: num(t.stats5m?.numBuys), sells: num(t.stats5m?.numSells), vol5: num(t.stats5m?.buyVolume) + num(t.stats5m?.sellVolume),
    buyVol5: num(t.stats5m?.buyVolume), sellVol5: num(t.stats5m?.sellVolume), chg5: num(t.stats5m?.priceChange), pool: t.firstPool?.id,
    ...(t.stats1h ? { vol1h: num(t.stats1h.buyVolume) + num(t.stats1h.sellVolume), chg1h: num(t.stats1h.priceChange) } : {}), ageMin: t.firstPool?.createdAt ? (Date.now() - Date.parse(t.firstPool.createdAt)) / 60000 : 1e9 }));
}

/**
 * Data pasar per mint. DexScreener utama (batch paralel). Yang gagal atau tidak mengirim MC
 * dimintakan MC terpisah ke Jupiter, lalu GeckoTerminal dan CoinGecko bila ada key.
 * `ok` berisi mint yang datanya benar-benar berhasil ditanyakan.
 * `tracked` (posisi dan sampel yang sedang diukur): didahulukan, dan bila tidak ikut di jawaban, dikonfirmasi ke sumber lain.
 */
export async function markets(mints: string[], errors: string[], key?: string, tracked: string[] = [], cgKey?: string) {
  const map = new Map<string, Market>(), ok = new Set<string>(), failed = new Set<string>();
  const batches: string[][] = [];
  for (let i = 0; i < mints.length; i += 30) batches.push(mints.slice(i, i + 30));
  await Promise.all(batches.map(async (batch) => {
    try {
      const pairs = await getJson(`https://api.dexscreener.com/tokens/v1/solana/${batch.join(",")}`);
      fromDex(pairs, new Set(batch), map);
      batch.forEach((m) => ok.add(m));
    } catch (e) { errors.push(String(e)); batch.forEach((m) => failed.add(m)); }
  }));
  // Minta cadangan bukan hanya ketika DexScreener gagal, tetapi juga ketika pool
  // berhasil ditemukan tanpa Market Cap. FDV tidak boleh dipakai untuk mengisi MC.
  const first = new Set(tracked);
  const needsFallback = new Set([
    ...failed,
    ...mints.filter((mint) => {
      const current = map.get(mint);
      return !current || !(current.mcap > 0) || !current.mcapSource;
    }),
  ]);
  let pending = [...needsFallback].sort((a, b) => Number(first.has(b)) - Number(first.has(a)));
  const sources: [number, (list: string[]) => Promise<Market[]>][] = [[100, (list) => jupiterMarkets(list, key)], [30, geckoMarkets]];
  if (cgKey) sources.push([30, (list) => coingeckoMarkets(list, cgKey)]);
  for (const [limit, source] of sources) {
    if (!pending.length) break;
    try {
      for (const candidate of await source(pending.slice(0, limit))) {
        const old = map.get(candidate.mint);
        ok.add(candidate.mint);
        if (!old) map.set(candidate.mint, candidate);
        else if (candidate.mcap > 0 && candidate.mcapSource) {
          // Pertahankan harga, pool, volume, dan likuiditas DexScreener; isi hanya
          // metrik kapitalisasi dari sumber yang benar-benar menyediakannya.
          map.set(candidate.mint, {
            ...old, mcap: candidate.mcap,
            ...(candidate.fdv && candidate.fdv > 0 ? { fdv: candidate.fdv } : {}),
            mcapSource: candidate.mcapSource,
          });
        }
      }
    } catch (e) { errors.push(String(e)); }
    pending = pending.filter((mint) => {
      const current = map.get(mint);
      return !(current && current.mcap > 0 && current.mcapSource);
    });
  }
  await secondOpinion(tracked, map, ok, errors, key);
  return { map, ok };
}

/**
 * DexScreener yang tidak menyebut sebuah token belum berarti token itu hilang. Tanpa konfirmasi, posisi bisa
 * dicatat rugi 100% padahal masih diperdagangkan. "Hilang" hanya dihitung bila kedua sumber cadangan
 * menjawab dan sama-sama tidak mengenalnya; selain itu statusnya "belum diketahui" (dihapus dari `ok`).
 */
async function secondOpinion(tracked: string[], map: Map<string, Market>, ok: Set<string>, errors: string[], key?: string) {
  let missing = [...new Set(tracked)].filter((m) => ok.has(m) && !map.has(m)).slice(0, 30);
  if (!missing.length) return;
  const unsure = [...missing];
  let answered = 0;
  if (Date.now() - secondOpinionAt >= SECOND_OPINION_MS) {
    secondOpinionAt = Date.now();
    for (const source of [(list: string[]) => jupiterMarkets(list, key), geckoMarkets]) {
      try { for (const m of await source(missing)) map.set(m.mint, m); answered++; }
      catch (e) { errors.push(String(e)); }
      missing = missing.filter((m) => !map.has(m));
      if (!missing.length) break;
    }
  }
  for (const mint of unsure) if (!map.has(mint) && answered < 2) ok.delete(mint);
}

// ---------- Verifikasi harga antar sumber ----------
// Satu sumber yang basi (mis. DexScreener 2K padahal pump.fun/Jupiter 10K) tidak boleh memicu stop loss.
export const PRICE = { drift: 0.15, sourceDrift: 0.08, agree: 0.2, holdSameMs: 15_000, holdOtherMs: 180_000, cacheMs: 8_000, quoteAfterMs: 30_000, forceAfterMs: 90_000 };
export interface Doubt { since?: number; at: number; up: boolean; src: string; seen: number }
export interface Priced { mint: string; symbol: string; last: number; liq: number; size?: number; priceSrc?: string; pool?: string; doubt?: Doubt }
const opinions = new Map<string, { at: number; asked: number; list: Market[] }>();

export const priceSrcOf = (m: Market) => (m.liqSrc === "kurva" ? "DexScreener" : m.liqSrc ?? "");
const gap = (a: number, b: number) => Math.max(a, b) / Math.min(a, b) - 1;

/** Data yang layak dicurigai: harga melompat, pindah sumber dengan harga lain, atau likuiditas mendadak hilang. */
function suspicious(p: Priced, m: Market) {
  const off = gap(m.price, p.last);
  return off > PRICE.drift || (!!p.priceSrc && priceSrcOf(m) !== p.priceSrc && off > PRICE.sourceDrift)
    || (!m.noLiq && p.liq >= 1000 && (m.liq < 1000 || m.liq < p.liq * 0.4));
}

async function askOthers(wanted: [string, number][], errors: string[], key: string | undefined, now: number) {
  // Jawaban lama hanya dipakai ulang selama harga yang dipersoalkan belum bergerak.
  const fresh = wanted.filter(([m, price]) => { const o = opinions.get(m); return !o || now - o.at >= PRICE.cacheMs || now < o.at || gap(price, o.asked) > 0.02; });
  if (!fresh.length) return;
  for (const [m, price] of fresh) opinions.set(m, { at: now, asked: price, list: [] });
  const need = fresh.map(([m]) => m);
  await Promise.all([(l: string[]) => jupiterMarkets(l, key), geckoMarkets].map(async (source) => {
    try { for (const m of await source(need.slice(0, 30))) if (m.price > 0) opinions.get(m.mint)?.list.push(m); }
    catch (e) { errors.push(String(e)); }
  }));
  while (opinions.size > 100) opinions.delete(opinions.keys().next().value!);
}

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** Harga jual nyata dari quote Jupiter (token -> USDC). Dipakai sebagai penentu bila sumber terus berselisih. */
export async function sellQuotePrice(p: Priced, key?: string): Promise<number | null> {
  if (!p.size || !(p.last > 0)) return null;
  try {
    const decimals = p.mint.endsWith("pump") ? 6 : Number((await jupiter(`search?query=${p.mint}`, key, 60_000)).find((t) => t.id === p.mint)?.decimals);
    const raw = Math.floor((p.size / p.last) * 10 ** decimals);
    if (!Number.isSafeInteger(raw) || raw < 1) return null;
    const q = `inputMint=${p.mint}&outputMint=${USDC}&amount=${raw}`;
    const d = key
      ? await getJson(`https://api.jup.ag/swap/v2/order?${q}`, { headers: { "x-api-key": key } }, { attempts: 1, gap: 1_100 })
      : await getJson(`https://api.jup.ag/swap/v1/quote?${q}&slippageBps=500`, {}, { attempts: 1, gap: 2_100 });
    const price = Number(d?.outAmount) / 1e6 / (raw / 10 ** decimals);
    return Number.isFinite(price) && price > 0 ? price : null;
  } catch { return null; }
}

/**
 * Periksa harga posisi dan sinyal sebelum dipakai untuk memutuskan apa pun. Harga mencurigakan harus disetujui
 * sumber lain; bila sumber lain justru membantah, data sumber lain yang dipakai. Bila belum bisa dipastikan,
 * mint dihapus dari `map` dan `ok` (= tidak ada keputusan). Mengembalikan posisi yang baru mulai diragukan.
 */
export async function verifyPrices(items: Priced[], map: Map<string, Market>, ok: Set<string>, errors: string[], key: string | undefined, now: number) {
  const first = new Map<string, Priced>();
  for (const p of items) if (!first.has(p.mint)) first.set(p.mint, p);
  const suspects: [Priced, Market][] = [];
  for (const p of first.values()) {
    const m = map.get(p.mint);
    if (!m || !(m.price > 0) || !(p.last > 0)) continue;
    if (suspicious(p, m)) suspects.push([p, m]); else delete p.doubt;
  }
  const flagged: Priced[] = [];
  if (!suspects.length) return flagged;
  await askOthers(suspects.map(([p, m]) => [p.mint, m.price]), errors, key, now);
  const hold = (p: Priced) => { map.delete(p.mint); ok.delete(p.mint); };
  for (const [p, m] of suspects) {
    const src = priceSrcOf(m), up = m.price > p.last;
    const others = (opinions.get(p.mint)?.list ?? []).filter((o) => priceSrcOf(o) !== src);
    const agree = others.filter((o) => gap(o.price, m.price) <= PRICE.agree);
    const deny = others.filter((o) => gap(o.price, p.last) <= PRICE.drift && gap(o.price, m.price) > PRICE.agree);
    if (agree.length > deny.length) { delete p.doubt; continue; }
    if (!p.doubt) flagged.push(p);
    // Perselisihan tidak boleh berlangsung tanpa batas, supaya posisi tetap bisa dijual.
    const since = p.doubt?.since ?? now;
    if (p.size && now - since >= PRICE.quoteAfterMs) {
      const quote = await sellQuotePrice(p, key);
      // Tanpa rute jual setelah batas kedua: pakai harga terendah supaya hasil simulasi tidak terlalu bagus.
      const price = quote ?? (now - since >= PRICE.forceAfterMs ? Math.min(m.price, ...others.map((o) => o.price)) : null);
      if (price !== null) {
        map.set(p.mint, { ...m, price, mcap: m.mcap * (price / m.price), liq: p.liq, noLiq: true });
        delete p.doubt; continue;
      }
    }
    // Seri atau kalah suara: percaya sumber yang membantah (Jupiter ditanya lebih dulu dalam daftar).
    if (deny.length) {
      const best = deny.find((o) => priceSrcOf(o) === "Jupiter") ?? deny[0];
      map.set(p.mint, best); p.doubt = { at: now, since, up, src, seen: now }; continue;
    }
    // Sumber lain sama-sama bergerak ke arah yang sama tetapi angkanya beda: ambil yang paling dekat ke harga lama.
    const same = others.filter((o) => gap(o.price, p.last) > PRICE.drift && (o.price > p.last) === up);
    if (same.length) { map.set(p.mint, [m, ...same].sort((a, b) => gap(a.price, p.last) - gap(b.price, p.last))[0]); delete p.doubt; continue; }
    if (others.length) { p.doubt = { at: p.doubt?.at ?? now, since, up, src, seen: now }; hold(p); continue; }
    // Hanya satu sumber: percaya setelah bertahan cukup lama. Sumber atau pool asing harus menunggu jauh lebih lama.
    const d = p.doubt && p.doubt.up === up && p.doubt.src === src && now - p.doubt.seen < 60_000 ? p.doubt : { at: now, up, src, seen: now };
    d.since = since; d.seen = now; p.doubt = d;
    const known = !p.priceSrc || (p.priceSrc === src && (!p.pool || !m.pool || p.pool === m.pool));
    if (now - d.at < (known ? PRICE.holdSameMs : PRICE.holdOtherMs)) hold(p);
  }
  return flagged;
}

/**
 * Konfirmasi harga entry dengan provider independen. Sumber yang hilang, timeout,
 * atau tidak mengenali mint menghasilkan UNKNOWN (false), bukan persetujuan otomatis.
 */
export async function entryAgrees(m: Market, errors: string[], key?: string): Promise<boolean> {
  try {
    let other: Market | undefined;
    if (priceSrcOf(m) === "Jupiter") {
      const pairs = await getJson(`https://api.dexscreener.com/tokens/v1/solana/${m.mint}`, {}, { attempts: 1, gap: 220 });
      const map = new Map<string, Market>();
      fromDex(Array.isArray(pairs) ? pairs : [], new Set([m.mint]), map);
      other = map.get(m.mint);
    } else {
      try { other = (await jupiterMarkets([m.mint], key)).find((x) => x.mint === m.mint); }
      catch (e) { errors.push(`konfirmasi harga entry: ${String(e).slice(0, 100)}`); }
      // Cadangan hanya bila Jupiter tidak menjawab. Jawaban yang berbeda tetap berarti tidak setuju.
      if (!other) other = (await geckoMarkets([m.mint])).find((x) => x.mint === m.mint);
    }
    if (!other || !(other.price > 0) || !Number.isFinite(other.price)) return false;
    return gap(other.price, m.price) <= PRICE.agree;
  } catch (e) {
    errors.push(`konfirmasi harga entry: ${String(e).slice(0, 100)}`);
    return false;
  }
}

/** Aliran real-time gratis PumpPortal: token baru dan token yang lulus bonding curve. Hanya satu koneksi. */
export class PumpStream {
  private ws: any; private born: string[] = []; private migrated: string[] = [];
  private births: any[] = [];
  private hype: { mint: string; symbol: string; curve?: string; uri?: string; at: number }[] = [];
  /** Semua koin lahir beserta tautan metadatanya, untuk jalur Hype. */
  takeHype() { return this.hype.splice(0); }
  takeBirths() { return this.births.splice(0); }
  private nursery: { mint: string; due: number; again: boolean }[] = [];
  private lastTry = 0; private opened = 0;
  lastMessage = 0;
  get connected() { return !!this.ws; }
  async connect() {
    const now = Date.now();
    // Koneksi diam terlalu lama dianggap mati.
    if (this.ws && now - Math.max(this.lastMessage, this.opened) > 120_000) this.close();
    // PumpPortal memblokir klien yang terlalu sering menyambung ulang.
    if (this.ws || now - this.lastTry < 30_000) return;
    this.lastTry = now;
    // Batas waktu hanya untuk proses sambung. AbortSignal.timeout ikut memutus WebSocket yang sudah terbuka.
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 8_000);
    let r: any;
    try { r = await fetch("https://pumpportal.fun/api/data", { headers: { Upgrade: "websocket" }, signal: abort.signal }); }
    finally { clearTimeout(timer); }
    const ws = r.webSocket;
    if (!ws) throw new Error("PumpPortal: koneksi websocket gagal");
    ws.accept();
    ws.send(JSON.stringify({ method: "subscribeNewToken" }));
    ws.send(JSON.stringify({ method: "subscribeMigration" }));
    ws.addEventListener("message", (e: any) => {
      try {
        const d = JSON.parse(e.data);
        if (!isMint(d.mint)) return;
        this.lastMessage = Date.now();
        const list = d.txType === "create" ? this.born : this.migrated;
        list.push(d.mint); if (list.length > 30) list.shift();
        if (d.txType === "create") {
          this.hype.push({ mint: d.mint, symbol: cleanSymbol(d.symbol), at: Date.now(), ...(d.pool === "pump" && d.bondingCurveKey ? { curve: String(d.bondingCurveKey) } : {}), ...(typeof d.uri === "string" && d.uri.length < 300 ? { uri: d.uri } : {}) });
          if (this.hype.length > 100) this.hype.shift();
        }
        if (d.txType === "create" && d.pool === "pump" && d.bondingCurveKey && d.vSolInBondingCurve > 0) {
          this.births.push({ mint: d.mint, symbol: cleanSymbol(d.symbol), curve: d.bondingCurveKey, dev: String(d.traderPublicKey), devSol: num(d.solAmount), vsol: num(d.vSolInBondingCurve), at: Date.now() });
          if (this.births.length > 40) this.births.shift();
        }
        if (d.txType === "create") { this.nursery.push({ mint: d.mint, due: Date.now() + 3 * 60_000, again: true }); if (this.nursery.length > 600) this.nursery.shift(); }
      } catch { /* pesan bukan JSON diabaikan */ }
    });
    const drop = () => { if (this.ws === ws) this.ws = undefined; };
    ws.addEventListener("close", drop); ws.addEventListener("error", drop);
    this.ws = ws; this.opened = now;
  }
  /** Semua token lulus + hanya 1 token terbaru, agar bayi pump.fun tidak membanjiri pantauan. */
  drain(): string[] { return [...this.migrated.splice(0), ...this.born.splice(0).slice(-1)]; }
  /** Koin lahir yang dicek ulang pada umur 3 dan 12 menit, supaya yang mulai ramai tidak terlewat. */
  ripe(now = Date.now()): string[] {
    const due = this.nursery.filter((n) => n.due <= now).slice(0, 90), taken = new Set(due);
    this.nursery = this.nursery.filter((n) => !taken.has(n));
    for (const n of due) if (n.again) this.nursery.push({ mint: n.mint, due: now + 9 * 60_000, again: false });
    return due.map((n) => n.mint);
  }
  close() { try { this.ws?.close(); } catch { /* sudah tertutup */ } this.ws = undefined; }
}

/** Ulasan trade oleh LLM gratis, berurutan: Groq, Gemini, Workers AI. Hanya saran, tidak mengubah parameter. */
export async function review(env: any, prompt: string, errors: string[]): Promise<string | null> {
  const messages = [{ role: "user", content: prompt }];
  const chat = (url: string, key: string, model: string) => async () => (await getJson(url, { method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ model, messages }) },
    { attempts: 1, timeout: 15_000 })).choices?.[0]?.message?.content;
  const providers: [string, unknown, () => Promise<string | undefined>][] = [
    ["Groq", env?.GROQ_API_KEY, chat("https://api.groq.com/openai/v1/chat/completions", env?.GROQ_API_KEY, env?.GROQ_MODEL ?? "openai/gpt-oss-120b")],
    ["Gemini", env?.GEMINI_API_KEY, chat("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", env?.GEMINI_API_KEY, env?.GEMINI_MODEL ?? "gemini-3.5-flash-lite")],
    ["Workers AI", env?.AI, async () => { let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("batas waktu")), 20_000); });
      const r: any = await Promise.race([env.AI.run(env.AI_MODEL ?? "@cf/meta/llama-3.3-70b-instruct-fp8-fast", { messages, max_tokens: 1500 }), limit]).finally(() => clearTimeout(timer));
      return r.response ?? r.choices?.[0]?.message?.content; }],
  ];
  for (const [name, key, run] of providers) {
    if (!key) continue;
    try { const text = await run(); if (text) return `[${name}] ${String(text).slice(0, 6000)}`; }
    catch (e) { errors.push(`${name}: ${String(e).slice(0, 120)}`); }
  }
  return null;
}
