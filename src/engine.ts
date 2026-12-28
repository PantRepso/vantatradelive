import { burstTick, newBurst, upgradeBurst, type Burst } from "./burst";
import { mergeIntel, type Intel } from "./intel";
// Satu siklus bot: cari token, ambil harga, kelola posisi, lalu cari entry baru.
import { AGENTS, EXITS, RULES, DEFAULTS, LIMITS, INTEGERS, Brain, Market, Settings, newBrain, gate, features, score, bestScore, learn, entryLearningTarget, pickExit, exitReason, slippage, netReturn, mintDice } from "./brain";
import { newX, upgradeX, xTrack, xTick, xPoints, type XState } from "./xcheck";
import { newEarly, upgradeEarly, type Early } from "./early";
import { track, dropTicks, momentumGate, flowGate, earlyExit, liqBaseline } from "./momentum";
import { trustScore, judgeUtility } from "./trust";
import { discover, markets, review, jupiterMarkets, verifyPrices, entryAgrees, priceSrcOf, type Doubt } from "./feeds";
import { BANGKIT, EXIT_NAME, B_AGENTS, BBrain, newBBrain, Lane, Tally3, newTally3, addResult, canUseCapital, Signal, SignalDone, gateBangkit, volSurge, remember, forget, marketSignal, traderSignal, cachedTrades, checkTrades, bangkitFeatures } from "./lanes";
import { checkToken, quickCheck, cached, prefetchAudits, auditOf } from "./safety";
import { duePending, labelPending, sampleNew, countSamples, mintOf, RECORD_EVERY_MS } from "./recorder";
import { isQuotaError } from "./quota";
import { GUARDS, Watch, newWatch, observe, guardExit, pickGuard } from "./guard";
import { Tally, newTally, tallyOf, addTrade } from "./stats";
import { Model, train, ready, adjustedEntryScore } from "./model";
import { analyzeTrade, snapshotOf, type MarketSnapshot } from "./postmortem";
import type { TradeEvent } from "./push";
import { HYPE, newHype, upgradeHype, hypeTick, hypeExit, curvePrices, drop, type Hype, type HypePath, type Birth2 } from "./hype";
import { DANGER, Danger, newDanger, upgradeDanger, auditFlags, addDanger, refreshDanger, rotateDanger, busy } from "./danger";
import { PROYEK, Project, ProjectSignal, newProject, upgradeProject, admit, prune, nextSite, rotate, checkSite, siteResult, gateProject, step, finish } from "./project";

export interface Pos { mint: string; symbol: string; openedAt: number; entry: number; entryMid: number; entryMcap: number; lastMcap: number;
  entryFdv?: number; lastFdv?: number; entryMcapVerified?: boolean; lastMcapVerified?: boolean; entryMcapSource?: string; lastMcapSource?: string; lastAt: number; last: number; liq: number; peak: number; liqSrc?: string; liqRef?: Record<string, number>; priceSrc?: string; pool?: string; doubt?: Doubt;
  f: number[]; p: number; primary: number; res: (number | null)[]; miss: number; explore: boolean; size: number; closeReq?: boolean; spike?: boolean;
  guard: number; gres: (number | null)[]; watch: Watch; why?: string; slip?: number; lane?: Lane; src?: string; extra?: number;
  trough?: number; entrySnapshot?: MarketSnapshot; snapshots?: MarketSnapshot[]; hype?: HypePath }
export interface Trade { symbol: string; mint: string; openedAt: number; closedAt: number; entryMcap?: number; exitMcap?: number;
  entryFdv?: number; exitFdv?: number; entryMcapVerified?: boolean; exitMcapVerified?: boolean; entryMcapSource?: string; exitMcapSource?: string; ret: number; pnl: number; reason: string; exit: number;
  entry?: number; exitPrice?: number; size?: number; score?: number; peak?: number; explore?: boolean;
  why?: string; slip?: number; guard?: number; lane?: Lane; src?: string; mfe?: number; mae?: number; capture?: number | null; entryQuality?: number;
  entryLiq?: number; exitLiq?: number; entryLiqSource?: string; exitLiqSource?: string;
  entrySnapshot?: MarketSnapshot; snapshots?: MarketSnapshot[]; postmortem?: ReturnType<typeof analyzeTrade> }
export interface Candidate { mint: string; symbol: string; price: number; mcap: number; mcapVerified?: boolean; liq: number; chg5: number; buys: number; sells: number; vol5: number; ageMin: number; score: number; status: string; pass: boolean }
export interface Log { t: number; text: string; pnl?: number; kind?: "buy" | "exit" | "filter" | "info"; sym?: string; why?: string }
export interface Count { checked: number; filtered: number; lines: number }
export interface BCandidate { mint: string; symbol: string; price: number; mcap: number; mcapVerified?: boolean; liq: number; chg1h: number | null; surge: number; buy: number; ageMin: number; status: string }
export interface Funnel { n: number; r: Record<string, number> }
export interface State {
  cfg: Settings; brain: Brain; cash: number; open: Pos[]; shadow: Pos[]; closed: Trade[];
  watch: Record<string, number>; good?: Record<string, number>; seen: string[]; rej: Record<string, { until: number; why: string; lane?: Lane }>; scan: Candidate[]; scanAt: number; intel?: Intel; burst?: Burst;
  // Jalur Kebangkitan. `signals` adalah sinyal bayangan; `shadow` di atas khusus balapan penjaga.
  bwatch: Record<string, number>; bscan: BCandidate[]; bbrain: BBrain; bstat: Tally3; signals: Signal[]; signalsDone: SignalDone[]; cool: Record<string, number>;
  src: Record<string, string>; bsrc: Record<string, string>; srcStats: Record<string, Tally3>; funnel: { at: number; baru: Funnel; bangkit: Funnel };
  proj: Project;
  hype: Hype;
  early: Early;
  xs: XState;
  danger: Danger;
  marketCapVersion?: number; bsamples?: number; counted?: boolean; rlane?: Lane; lastScan?: number; startedAt?: number;
  count: Count; tally: Tally; day: string; dayPnl: number; streak: number; pauseUntil: number; equity: [number, number][];
  lastDiscover?: number; lastFull?: number; lastRecord?: number; rot?: number; samples?: number; review?: string; reviewedAt?: number; reviewV?: number; log: Log[]; lastTick: number; errors: string[]; errorsAt?: Record<string, number>;
}

export const fresh = (): State => ({ cfg: { ...DEFAULTS }, brain: newBrain(), cash: RULES.startUsd, open: [], shadow: [], closed: [], watch: {}, seen: [], rej: {}, scan: [], scanAt: 0,
  count: { checked: 0, filtered: 0, lines: 0 }, tally: newTally(), day: "", dayPnl: 0, streak: 0, pauseUntil: 0, equity: [], log: [], lastTick: 0, errors: [],
  bwatch: {}, bscan: [], bbrain: newBBrain(), bstat: newTally3(), signals: [], signalsDone: [], cool: {}, src: {}, bsrc: {}, srcStats: {},
  funnel: { at: 0, baru: { n: 0, r: {} }, bangkit: { n: 0, r: {} } }, proj: newProject(), hype: newHype(), early: newEarly(), xs: newX(), danger: newDanger(), marketCapVersion: 3 });

/**
 * Normalisasi state lama/parsial tanpa menghapus data valid.
 * Penyimpanan Durable Object bertahan antar-deploy, sehingga format state bisa
 * berasal dari versi kode sebelumnya. Jangan menganggap setiap properti valid.
 */
export function upgrade(raw: any): State {
  const base = fresh();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;

  const record = (v: any): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
  const arr = (v: any): any[] => Array.isArray(v) ? v : [];
  const num = (v: any, fallback: number) => typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const str = (v: any, fallback = "") => typeof v === "string" ? v : fallback;

  const cfgRaw = record(raw.cfg) ? raw.cfg : {};
  const cfg: Settings = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const candidate = cfgRaw[key];
    const [min, max] = LIMITS[key];
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate >= min && candidate <= max
      && (!INTEGERS.includes(key) || Number.isInteger(candidate))) {
      cfg[key] = candidate;
    }
  }
  if (cfg.minMcap >= cfg.maxMcap) { cfg.minMcap = DEFAULTS.minMcap; cfg.maxMcap = DEFAULTS.maxMcap; }

  const brainRaw = record(raw.brain) ? raw.brain : {};
  const brainBase = newBrain();
  const brain: Brain = {
    bias: num(brainRaw.bias, brainBase.bias),
    w: Array.isArray(brainRaw.w) && brainRaw.w.length === AGENTS.length
      ? brainRaw.w.map((v: any, i: number) => num(v, brainBase.w[i])) : brainBase.w,
    trades: Math.max(0, num(brainRaw.trades, brainBase.trades)),
    exits: Array.isArray(brainRaw.exits) && brainRaw.exits.length === EXITS.length
      ? brainRaw.exits.map((v: any, i: number) => ({
          n: Math.max(0, num(v?.n, brainBase.exits[i].n)),
          sum: num(v?.sum, brainBase.exits[i].sum),
          wins: Math.max(0, num(v?.wins, brainBase.exits[i].wins)),
        })) : brainBase.exits,
    guards: brainBase.guards.map((base, i) => {
      const v = arr(brainRaw.guards)[i];
      return { n: Math.max(0, num(v?.n, base.n)), sum: num(v?.sum, base.sum), wins: Math.max(0, num(v?.wins, base.wins)) };
    }),
    radar: {
      b: num(brainRaw.radar?.b, brainBase.radar.b),
      w: brainBase.radar.w.map((d, i) => num(brainRaw.radar?.w?.[i], d)),
      n: Math.max(0, num(brainRaw.radar?.n, 0)), hit: Math.max(0, num(brainRaw.radar?.hit, 0)),
    },
  };
  const marketCapVersion = 3;
  const legacyMarketCapSemantics = raw.marketCapVersion !== marketCapVersion;
  if (legacyMarketCapSemantics) {
    // Hanya bobot fitur likuiditas/MC yang direset; pembelajaran fitur lain tetap dipertahankan.
    brain.w[3] = brainBase.w[3];
  }

  const normalizePos = (p: any): Pos | null => {
    if (!record(p) || typeof p.mint !== "string" || !p.mint || typeof p.symbol !== "string") return null;
    const entry = num(p.entry, 0), last = num(p.last, entry);
    if (!(entry > 0) || !(last > 0)) return null;
    const primary = Number.isInteger(p.primary) && p.primary >= 0 && p.primary < EXITS.length ? p.primary : 0;
    const f = Array.isArray(p.f) && p.f.length === AGENTS.length
      ? p.f.map((v: any) => num(v, 0)) : Array(AGENTS.length).fill(0);
    const res = Array.isArray(p.res) && p.res.length === EXITS.length
      ? p.res.map((v: any) => v === null || (typeof v === "number" && Number.isFinite(v)) ? v : null)
      : Array(EXITS.length).fill(null);
    const guard = Number.isInteger(p.guard) && p.guard >= 0 && p.guard < GUARDS.length ? p.guard : 2;
    // Posisi dari versi lama: yang sudah terjual tidak dihitung ulang oleh penjaga.
    const gres = Array.isArray(p.gres) && p.gres.length === GUARDS.length
      ? p.gres.map((v: any) => v === null || (typeof v === "number" && Number.isFinite(v)) ? v : null)
      : GUARDS.map(() => res[primary]);
    const fallback = newWatch(Math.max(entry, last), Math.max(0, num(p.liq, 0)));
    fallback.top.price = entry * (1 + Math.max(0, num(p.peak, 0)));
    const w = p.watch;
    const watch: Watch = record(w) && record(w.top) && Array.isArray(w.hist) && Array.isArray(w.x) && Array.isArray(w.strikes)
      && [w.top.price, w.top.vol, w.top.ratio, w.top.liq, w.wk].every(Number.isFinite) ? w as unknown as Watch : fallback;
    return {
      ...(p.lane === "bangkit" ? { lane: "bangkit" as const } : {}), ...(typeof p.src === "string" ? { src: p.src } : {}), ...(Number.isFinite(p.extra) ? { extra: p.extra } : {}),
      ...(p.hype === "komunitas" || p.hype === "emas" ? { hype: p.hype as HypePath } : {}),
      guard, gres, watch, ...(typeof p.why === "string" ? { why: p.why } : {}), ...(Number.isFinite(p.slip) ? { slip: p.slip } : {}),
      ...(Number.isFinite(p.trough) ? { trough: p.trough } : {}),
      ...(record(p.entrySnapshot) && Number.isFinite(p.entrySnapshot.at) && Number.isFinite(p.entrySnapshot.price) ? { entrySnapshot: p.entrySnapshot as MarketSnapshot } : {}),
      ...(Array.isArray(p.snapshots) ? { snapshots: p.snapshots.filter((v: any) => record(v) && Number.isFinite(v.at) && Number.isFinite(v.price)).slice(-30) as MarketSnapshot[] } : {}),
      ...(typeof p.priceSrc === "string" ? { priceSrc: p.priceSrc } : {}), ...(typeof p.pool === "string" ? { pool: p.pool } : {}),
      ...(record(p.doubt) && Number.isFinite(p.doubt.at) && Number.isFinite(p.doubt.seen) ? { doubt: p.doubt as unknown as Doubt } : {}),
      mint: p.mint, symbol: p.symbol,
      openedAt: num(p.openedAt, Date.now()), entry,
      entryMid: num(p.entryMid, entry), entryMcap: num(p.entryMcap, 0),
      lastMcap: num(p.lastMcap, 0),
      ...(Number.isFinite(p.entryFdv) && p.entryFdv > 0 ? { entryFdv: p.entryFdv } : {}),
      ...(Number.isFinite(p.lastFdv) && p.lastFdv > 0 ? { lastFdv: p.lastFdv } : {}),
      entryMcapVerified: p.entryMcapVerified === true, lastMcapVerified: p.lastMcapVerified === true,
      ...(typeof p.entryMcapSource === "string" ? { entryMcapSource: p.entryMcapSource } : {}),
      ...(typeof p.lastMcapSource === "string" ? { lastMcapSource: p.lastMcapSource } : {}), lastAt: num(p.lastAt, num(p.openedAt, Date.now())),
      last, liq: Math.max(0, num(p.liq, 0)), peak: num(p.peak, 0),
      ...(typeof p.liqSrc === "string" ? { liqSrc: p.liqSrc } : {}),
      ...(record(p.liqRef) ? { liqRef: Object.fromEntries(Object.entries(p.liqRef).filter(([, v]) => Number.isFinite(v))) as Record<string, number> } : {}),
      f, p: num(p.p, 0), primary, res, miss: Math.max(0, num(p.miss, 0)),
      explore: p.explore === true, size: Math.max(0, num(p.size, DEFAULTS.sizeUsd)),
      ...(p.closeReq === true ? { closeReq: true } : {}), ...(p.spike === true ? { spike: true } : {}),
    };
  };

  const closed = arr(raw.closed).filter(record).map((t: any) => ({
    ...t,
    symbol: str(t.symbol, "UNKNOWN"), mint: str(t.mint),
    openedAt: num(t.openedAt, 0), closedAt: num(t.closedAt, 0),
    ret: num(t.ret, 0), pnl: num(t.pnl, 0), reason: str(t.reason, "data lama"),
    entryMcapVerified: t.entryMcapVerified === true, exitMcapVerified: t.exitMcapVerified === true,
    exit: Number.isInteger(t.exit) && t.exit >= 0 && t.exit < EXITS.length ? t.exit : 0,
  }));

  const watchRaw = record(raw.watch) ? raw.watch : {};
  const watch = Object.fromEntries(Object.entries(watchRaw).filter(([k, v]) => !!k && typeof v === "number" && Number.isFinite(v))) as Record<string, number>;
  const rejRaw = record(raw.rej) ? raw.rej : {};
  const rej = Object.fromEntries(Object.entries(rejRaw).filter(([, v]) => record(v) && typeof v.until === "number" && Number.isFinite(v.until))
    .map(([k, v]: [string, any]) => [k, { until: v.until, why: str(v.why, "ditolak sebelumnya"), ...(v.lane === "baru" || v.lane === "bangkit" ? { lane: v.lane as Lane } : {}) }]));

  // Data jalur Kebangkitan (state v2.2 belum memilikinya).
  const numbers = (v: any) => Object.fromEntries(Object.entries(record(v) ? v : {}).filter(([, n]) => Number.isFinite(n))) as Record<string, number>;
  const texts = (v: any) => Object.fromEntries(Object.entries(record(v) ? v : {}).filter(([, t]) => typeof t === "string")) as Record<string, string>;
  const tally3 = (v: any): Tally3 => ({ n: Math.max(0, num(v?.n, 0)), wins: Math.max(0, num(v?.wins, 0)), sum: num(v?.sum, 0) });
  const bb = newBBrain(), bbRaw = record(raw.bbrain) ? raw.bbrain : {};
  const bbrain: BBrain = { bias: num(bbRaw.bias, bb.bias), trades: Math.max(0, num(bbRaw.trades, 0)),
    w: Array.isArray(bbRaw.w) && bbRaw.w.length === B_AGENTS.length ? bbRaw.w.map((v: any, i: number) => num(v, bb.w[i])) : bb.w };
  if (legacyMarketCapSemantics) bbrain.w[3] = bb.w[3];
  const signals = arr(raw.signals).filter((v: any) => record(v) && typeof v.mint === "string" && typeof v.symbol === "string"
    && [v.entry, v.last, v.liq, v.openedAt, v.lastAt, v.size].every(Number.isFinite) && v.entry > 0 && Array.isArray(v.f) && v.f.length === B_AGENTS.length)
    .map((v: any) => ({ ...v, miss: num(v.miss, 0), peak: num(v.peak, 0), extra: num(v.extra, 0),
      mcapVerified: v.mcapVerified === true, score: num(v.score, 0), src: str(v.src, "tidak diketahui"), why: str(v.why) })) as Signal[];
  const signalsDone = arr(raw.signalsDone).filter((v: any) => record(v) && typeof v.mint === "string" && [v.ret, v.closedAt, v.openedAt].every(Number.isFinite)).slice(0, BANGKIT.keepDone) as SignalDone[];

  const equity = arr(raw.equity).filter((v: any) => Array.isArray(v) && v.length >= 2
    && typeof v[0] === "number" && Number.isFinite(v[0]) && typeof v[1] === "number" && Number.isFinite(v[1]))
    .map((v: any) => [v[0], v[1]] as [number, number]).slice(-720);
  const logSource = Array.isArray(raw.log) ? raw.log : (typeof raw.log === "string" ? [raw.log] : []);
  const log = arr(logSource).filter((v: any) => typeof v === "string" || record(v)).map((v: any) => typeof v === "string"
    ? { t: 0, text: v } : { t: num(v.t, 0), text: str(v.text, "catatan lama"), ...(typeof v.pnl === "number" && Number.isFinite(v.pnl) ? { pnl: v.pnl } : {}),
      ...(["buy", "exit", "filter", "info"].includes(v.kind) ? { kind: v.kind } : {}), ...(typeof v.sym === "string" ? { sym: v.sym } : {}), ...(typeof v.why === "string" ? { why: v.why } : {}) }).slice(0, 80);

  const s: State = {
    ...base,
    cfg,
    brain,
    marketCapVersion,
    bbrain, signals, signalsDone, bstat: tally3(raw.bstat), proj: upgradeProject(raw.proj), hype: upgradeHype(raw.hype), early: upgradeEarly(raw.early), xs: upgradeX(raw.xs), danger: upgradeDanger(raw.danger),
    bwatch: numbers(raw.bwatch), cool: numbers(raw.cool), src: texts(raw.src), bsrc: texts(raw.bsrc),
    srcStats: Object.fromEntries(Object.entries(record(raw.srcStats) ? raw.srcStats : {}).map(([k, v]) => [k, tally3(v)])),
    bscan: arr(raw.bscan).filter(record).slice(0, 20) as BCandidate[],
    funnel: record(raw.funnel) && record(raw.funnel.baru?.r) && record(raw.funnel.bangkit?.r) ? raw.funnel as State["funnel"] : base.funnel,
    bsamples: raw.marketCapVersion === marketCapVersion ? Math.max(0, num(raw.bsamples, 0)) : 0, ...(raw.counted === true && raw.marketCapVersion === marketCapVersion ? { counted: true } : {}), ...(raw.rlane === "baru" || raw.rlane === "bangkit" ? { rlane: raw.rlane } : {}),
    ...(typeof raw.lastScan === "number" ? { lastScan: raw.lastScan } : {}),
    ...(typeof raw.startedAt === "number" ? { startedAt: raw.startedAt } : {}),
    count: { checked: Math.max(0, num(raw.count?.checked, 0)), filtered: Math.max(0, num(raw.count?.filtered, 0)), lines: Math.max(0, num(raw.count?.lines, log.length)) },
    cash: Math.max(0, num(raw.cash, base.cash)),
    open: arr(raw.open).map(normalizePos).filter((v): v is Pos => !!v),
    shadow: arr(raw.shadow).map(normalizePos).filter((v): v is Pos => !!v),
    closed: closed.slice(0, 300),
    // State lama belum punya akumulasi: mulai dari riwayat yang masih tersimpan.
    tally: record(raw.tally) && Object.keys(base.tally).every((k) => Number.isFinite(raw.tally[k]))
      ? { ...base.tally, ...(raw.tally as Tally) } : tallyOf(closed.slice(0, 300)),
    watch,
    good: Object.fromEntries(Object.entries(record(raw.good) ? raw.good : {}).filter(([, v]) => Number.isFinite(v))) as Record<string, number>,
    seen: arr(raw.seen).filter((v): v is string => typeof v === "string").slice(0, 5000),
    rej,
    scan: arr(raw.scan).filter(record).slice(0, 300) as Candidate[],
    scanAt: num(raw.scanAt, 0),
    burst: upgradeBurst(raw.burst),
    intel: Object.fromEntries(Object.entries(record(raw.intel) ? raw.intel : {}).filter(([, v]: [string, any]) => record(v) && Array.isArray(v.links) && Array.isArray(v.src)).slice(0, 200)) as Intel,
    day: str(raw.day), dayPnl: num(raw.dayPnl, 0),
    streak: Math.max(0, num(raw.streak, 0)), pauseUntil: num(raw.pauseUntil, 0), equity,
    ...(typeof raw.lastDiscover === "number" ? { lastDiscover: raw.lastDiscover } : {}),
    ...(typeof raw.lastFull === "number" ? { lastFull: raw.lastFull } : {}),
    ...(typeof raw.lastRecord === "number" ? { lastRecord: raw.lastRecord } : {}),
    ...(typeof raw.rot === "number" ? { rot: raw.rot } : {}),
    samples: raw.marketCapVersion === marketCapVersion ? Math.max(0, num(raw.samples, 0)) : 0, review: str(raw.review),
    ...(typeof raw.reviewedAt === "number" ? { reviewedAt: raw.reviewedAt } : {}), ...(raw.reviewV === 2 ? { reviewV: 2 } : {}),
    log, lastTick: num(raw.lastTick, 0),
    errors: arr(raw.errors).filter((v): v is string => typeof v === "string").slice(0, 20),
    ...(record(raw.errorsAt) ? { errorsAt: raw.errorsAt as Record<string, number> } : {}),
  };
  return s;
}

/** Gangguan tetap terlihat 2 menit, tidak hilang di siklus berikutnya. */
export function addErrors(s: State, list: string[], now: number) {
  const at = { ...(s.errorsAt ?? {}) };
  for (const e of list) at[e.slice(0, 160)] = now;
  const recent = Object.entries(at).filter(([, t]) => now - t < 120_000).sort((a, b) => b[1] - a[1]).slice(0, 6);
  s.errorsAt = Object.fromEntries(recent);
  s.errors = recent.map(([e]) => e);
}

/** Nilai posisi bila dijual sekarang, sudah dipotong slippage dan biaya. */
export const posReturn = (p: Pos) => netReturn(p.entry, p.last, p.liq, p.size, p.extra);
export const equityOf = (s: State) => s.cash + s.open.reduce((a, p) => a + p.size * (1 + posReturn(p)), 0);

export function markEquity(s: State, now: number, force = false) {
  const last = s.equity[s.equity.length - 1];
  if (!force && last && now - last[0] < 10 * 60_000) return;
  s.equity.push([now, Math.round(equityOf(s) * 100) / 100]);
  if (s.equity.length > 720) s.equity.splice(0, s.equity.length - 720);
}

/** Alasan entry baru sedang ditahan oleh manajemen risiko, atau null. */
export function riskBlock(s: State, now: number): string | null {
  const floating = s.open.reduce((a, p) => a + p.size * posReturn(p), 0);
  if (s.dayPnl + Math.min(0, floating) <= -s.cfg.maxDailyLoss) return "batas rugi harian tercapai";
  if (now < s.pauseUntil) return "jeda setelah rugi beruntun";
  if (s.cash < s.cfg.sizeUsd) return "kas tidak cukup";
  return null;
}

const recorderError = (error: unknown) => isQuotaError(error)
  ? "perekam data: kuota Cloudflare habis, trading tetap berjalan"
  : `perekam data gagal: ${String(error).slice(0, 120)}`;

export interface TickOptions { noBuy?: boolean; env?: any; sql?: any; extra?: string[]; model?: Model; bmodel?: Model; trackOnly?: boolean; panic?: boolean; fast?: boolean; nursery?: () => string[]; births?: () => Birth2[]; background?: (job: Promise<unknown>) => void; onTrades?: (events: TradeEvent[]) => void }

const rejected = (s: State, mint: string, lane: Lane) => { const r = s.rej[mint]; return r && (!r.lane || r.lane === lane) ? r : undefined; };
const reasonKey = (why: string) => why.replace(/^RugCheck: .*/, "RugCheck: bahaya").replace(/\d+%/g, "…%");
const count = (f: Funnel, why: string) => { f.n++; const k = reasonKey(why); f.r[k] = (f.r[k] ?? 0) + 1; };
const bump = (s: State, key: string, ret: number) => addResult((s.srcStats[key] ??= newTally3()), ret);
const TOTAL_SLOTS = 150;

// Kandidat yang lolos saringan awal tetapi batal dibeli dicatat, paling sering sekali per 10 menit per alasan.
const skipSeen = new Map<string, number>();
function skipDue(key: string, now: number) {
  if (now - (skipSeen.get(key) ?? 0) < 600_000) return false;
  if (skipSeen.size > 500) skipSeen.clear();
  skipSeen.set(key, now);
  return true;
}
const pctText = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;

/** Mengembalikan true bila ada trade yang dibuka atau ditutup (harus segera disimpan). */
export async function tick(s: State, allowEntry: () => Promise<boolean>, x: TickOptions = {}): Promise<boolean> {
  const now = Date.now(), errors: string[] = [], cfg = x.noBuy ? { ...s.cfg, maxOpen: 0 } : s.cfg;
  const note = (text: string, extra: Omit<Log, "t" | "text"> = {}) => { s.count.lines++; s.log.unshift({ t: now, text, ...extra }); s.log.length = Math.min(s.log.length, 80); };
  const day = new Date(now).toISOString().slice(0, 10);
  if (s.day !== day) { s.day = day; s.dayPnl = 0; }
  let changed = false;
  const slipExtra = cfg.extraSlip / 100;
  const held = (mint: string) => s.open.some((p) => p.mint === mint);
  const captureMarket = (p: Pos, m: Market | undefined, at: number, force = false) => {
    if (!m || !(m.price > 0)) return;
    const list = p.snapshots ??= [];
    const last = list[list.length - 1];
    // Posisi dipantau tiap beberapa detik; simpan satu snapshot per menit agar
    // state Durable Object tidak membengkak.
    if (!force && last && at - last.at < 60_000) return;
    if (last && at - last.at < 5_000) return;
    list.push(snapshotOf(m, at));
    if (list.length > 30) list.splice(0, list.length - 30);
  };

  // Siklus cepat hanya memperbarui harga posisi. Siklus penuh juga memindai token baru.
  const scanning = !x.fast && !x.trackOnly;
  let look: string[] = [];
  let due: any[] = [];
  if (scanning) {
    s.lastFull = now;
    // Buang yang sudah kedaluwarsa dan batasi jumlahnya supaya state tetap kecil.
    s.rej = Object.fromEntries(Object.entries(s.rej).filter(([, r]) => r.until > now).slice(-600));
    s.cool = Object.fromEntries(Object.entries(s.cool).filter(([, t]) => t > now));
    if (!cfg.laneBaru) { s.watch = {}; s.scan = []; }
    if (!cfg.laneBangkit) { s.bwatch = {}; s.bscan = []; }
    if (!cfg.laneProyek) { s.proj.watch = {}; s.proj.scan = []; }
    const canWatch = (m: string) => Object.keys(s.bwatch).length < BANGKIT.slots && !(m in s.bwatch) && !rejected(s, m, "bangkit") && !s.cool[m] && !held(m) && !s.signals.some((g) => g.mint === m);
    let found = { baru: new Map<string, string>(), bangkit: new Map<string, string>(), proyek: new Map<string, { site: string; x: string }>() };
    if (now - (s.lastDiscover ?? 0) >= 60_000 && (cfg.laneBaru || cfg.laneBangkit || cfg.laneProyek)) {
      s.lastDiscover = now;
      const fits = (age: number, liq: number | null, mcap: number | null) => age >= BANGKIT.minAgeMin && age <= BANGKIT.maxAgeMin
        && (liq === null || liq >= cfg.minLiq) && (mcap === null || (mcap >= BANGKIT.minMcap && mcap <= BANGKIT.maxMcap));
      found = await discover(errors, x.env?.JUPITER_API_KEY, { baru: !!cfg.laneBaru, proyek: !!cfg.laneProyek, bangkit: cfg.laneBangkit ? fits : null });
      const born = cfg.laneBaru ? x.nursery?.() ?? [] : [];
      if (born.length) {
        try {
          for (const m of await jupiterMarkets(born, x.env?.JUPITER_API_KEY))
            if (m.mcap >= cfg.minMcap * 0.7 && m.liq >= cfg.minLiq * 0.7) found.baru.set(m.mint, "pumpfun baru");
        } catch (e) { errors.push(String(e)); }
      }
    }
    if (cfg.laneBaru) for (const [m, src] of [...(x.extra ?? []).map((m): [string, string] => [m, "pumpportal"]), ...found.baru])
      if (!s.seen.includes(m) && !rejected(s, m, "baru")) { s.watch[m] ??= now; s.src[m] ??= src; }
    for (const [m, src] of found.bangkit) if (canWatch(m)) { s.bwatch[m] = now; s.bsrc[m] = src; }
    mergeIntel(s.intel ??= {}, now); // shadow: hanya dicatat
    if (cfg.laneProyek) for (const [m, l] of found.proyek) admit(s.proj, m, l.site, l.x, now);

    // Token Kebangkitan yang lama tidak ramai memberi tempat ke kandidat lain.
    for (const [m, at] of Object.entries(s.bwatch)) if (now - at > BANGKIT.idleTtlMin * 60_000) {
      delete s.bwatch[m]; s.rej[m] ??= { until: now + 3600_000, why: "lama tidak ramai", lane: "bangkit" };
    }
    // 150 slot dibagi dua jalur, jadi jumlah permintaan data tidak bertambah.
    // Koin Baru: sampai 90 untuk token yang sudah terbukti ramai, sisanya untuk yang paling baru.
    const slots = TOTAL_SLOTS - (cfg.laneBangkit ? BANGKIT.slots : 0);
    const alive = Object.entries(s.watch).filter(([, t]) => now - t < 86_400_000).sort((a, b) => b[1] - a[1]);
    const good = s.good ?? {};
    const rank = (m: string) => s.src[m] === "manual" ? Number.MAX_VALUE : good[m];
    const best = alive.filter(([m]) => rank(m) !== undefined).sort((a, b) => rank(b[0]) - rank(a[0])).slice(0, 90);
    const keep = new Set(best.map(([m]) => m));
    s.watch = Object.fromEntries([...best, ...alive.filter(([m]) => !keep.has(m)).slice(0, slots - best.length)]);
    s.good = Object.fromEntries(Object.entries(good).filter(([m]) => m in s.watch));
    s.src = Object.fromEntries(Object.entries(s.src).filter(([m]) => m in s.watch));
    s.bsrc = Object.fromEntries(Object.entries(s.bsrc).filter(([m]) => m in s.bwatch));
    // Perekam hanya pelengkap: kegagalannya tidak boleh menghentikan trading.
    if (x.sql && now - (s.lastRecord ?? 0) >= RECORD_EVERY_MS) {
      try { due = duePending(x.sql, now); } catch (error) { errors.push(recorderError(error)); }
    }
    // Pantauan digilir 90 token per siklus. Posisi terbuka selalu diperiksa.
    // Token yang masih dalam masa tolak tidak ikut digilir.
    look = [...new Set([...Object.keys(s.watch).filter((m) => !rejected(s, m, "baru")), ...Object.keys(s.bwatch).filter((m) => !rejected(s, m, "bangkit"))])];
    if (look.length > 90) { const at = (s.rot ?? 0) % look.length; s.rot = at + 90; look = [...look, ...look].slice(at, at + 90); }
  }

  // Jalur Proyek: satu website diperiksa per siklus, berjalan bersamaan dengan pengambilan harga.
  let siteJob: Promise<void> | undefined;
  let projectLook: string[] = [];
  if (scanning && cfg.laneProyek) {
    prune(s.proj, now);
    projectLook = rotate(s.proj);
    const site = nextSite(s.proj, now);
    const handle = Object.values(s.proj.watch).find((w) => w.site === site)?.x;
    if (site) siteJob = checkSite(site, now, handle).then(({ text, ...r }) => {
      s.proj.sites[site] = r;
      if (r.kind !== "aplikasi" || !text) return;
      const failed: string[] = [];
      const job = judgeUtility(x.env, text, failed).then((ai) => { const cur = s.proj.sites[site]; if (ai && cur) cur.ai = ai; });
      if (x.background) x.background(job); else return job;
    });
  }

  // Jalur Hype berjalan paralel dengan pengambilan harga.
  const hypeOn = scanning && cfg.laneHype === 1 && await allowEntry();
  const hypeJob = hypeOn
    ? hypeTick(s.hype, x.births?.() ?? [], s.intel ?? {}, cfg, x.env, errors, now, x.background).catch((e) => { errors.push(`hype: ${String(e).slice(0, 100)}`); return []; })
    : Promise.resolve([]);
  const tracked = [...s.open, ...s.shadow];
  // Sinyal bayangan cukup diperbarui di siklus penuh.
  const signals = x.fast ? [] : s.signals;
  const closedNow: TradeEvent[] = [];
  const psignals = x.fast ? [] : s.proj.signals;
  const dangerLook = scanning ? rotateDanger(s.danger) : [];
  const bursts = (s.burst ??= newBurst()).open;
  const must = [...bursts.map((g) => g.mint), ...tracked.map((p) => p.mint), ...signals.map((g) => g.mint), ...psignals.map((g) => g.mint), ...due.map((r) => mintOf(r.mint as string))];
  const wanted = [...new Set([...must, ...look, ...projectLook, ...dangerLook])];
  const { map, ok } = wanted.length ? await markets(wanted, errors, x.env?.JUPITER_API_KEY, must, x.env?.COINGECKO_API_KEY) : { map: new Map<string, Market>(), ok: new Set<string>() };
  await siteJob;
  // Posisi hype yang masih di kurva: harga on-chain adalah sumber utama, tidak perlu pemungutan suara antar sumber.
  const onCurve = new Set<string>();
  for (const m of await curvePrices(s.open.filter((p) => p.hype), x.env, errors, now)) { map.set(m.mint, m); ok.add(m.mint); onCurve.add(m.mint); }
  for (const p of await verifyPrices([...s.open.filter((p) => !onCurve.has(p.mint) && !p.closeReq && !x.panic), ...s.shadow, ...signals, ...psignals, ...bursts], map, ok, errors, x.env?.JUPITER_API_KEY, now))
    note(`Harga ${p.symbol} berbeda antar sumber, dicek dulu sebelum menjual`, { kind: "info", sym: p.symbol });
  if (!x.fast) await burstTick(s.burst!, map, { scan: scanning && cfg.laneBaru === 1 && await allowEntry(), watched: s.watch, minLiq: cfg.minLiq, size: cfg.sizeUsd, extra: slipExtra, env: x.env, errors, now,
    note: (text) => note(text, { kind: "info" }) });
  if (scanning && (ok.size > 0 || (!wanted.length && !errors.length))) s.lastScan = now;

  if (scanning && x.sql && now - (s.lastRecord ?? 0) >= RECORD_EVERY_MS) {
    s.lastRecord = now;
    try {
      // Penghitung v2.2 terus naik walau tabel penuh, jadi hitung ulang dari tabel sebelum memangkas.
      if (!s.counted) { const n = countSamples(x.sql); s.samples = n.baru; s.bsamples = n.bangkit; s.counted = true; }
      for (const d of labelPending(x.sql, due, map, ok, now)) {
        if (d.lane === "bangkit") {
          s.bsamples = (s.bsamples ?? 0) + 1;
          if (x.bmodel) train(x.bmodel, d.f, d.ret, !gateBangkit(d.f, cfg.minLiq), "bangkit");
        } else {
          s.samples = (s.samples ?? 0) + 1;
          if (x.model) train(x.model, d.f, d.ret, !gate(d.f, cfg));
        }
      }
      // 80% sampel dari token yang lolos saringan, 20% acak sebagai pembanding.
      const pool = (lane: Lane) => {
        if (!(lane === "baru" ? cfg.laneBaru : cfg.laneBangkit)) return [];
        const all = Object.keys(lane === "baru" ? s.watch : s.bwatch).map((m) => map.get(m)).filter((m): m is Market => !!m)
          .filter((m) => lane === "baru" || (m.ageMin >= BANGKIT.minAgeMin && m.ageMin <= BANGKIT.maxAgeMin)).sort(() => Math.random() - 0.5);
        const first = Math.random() < 0.8 ? all.filter((m) => !(lane === "baru" ? gate(m, cfg) : gateBangkit(m, cfg.minLiq))) : [];
        return [...first, ...all];
      };
      // Bergantian antar jalur; bila giliran jalur ini kosong, jalur lain yang mengisi.
      let lane: Lane = s.rlane === "baru" ? "bangkit" : "baru";
      let list = pool(lane);
      if (!list.length) { lane = lane === "baru" ? "bangkit" : "baru"; list = pool(lane); }
      if (list.length) {
        s.rlane = lane;
        const gone = sampleNew(x.sql, list, (lane === "baru" ? s.samples : s.bsamples) ?? 0, now, lane);
        if (lane === "baru") s.samples = Math.max(0, (s.samples ?? 0) - gone); else s.bsamples = Math.max(0, (s.bsamples ?? 0) - gone);
      }
    } catch (error) { errors.push(recorderError(error)); }
  }

  // 1. Kelola posisi. res = balapan profil TP/SL murni; gres = balapan penjaga profit.
  //    Trade sungguhan (simulasi) ditutup oleh gres[varian posisi itu].
  /** Harga terbaru untuk posisi atau sinyal. false = belum ada yang bisa diputuskan. */
  const refresh = (p: Pos | Signal | ProjectSignal, m: Market | undefined) => {
    if (m && m.price > 0) {
      // Lonjakan harga yang tidak masuk akal harus muncul dua kali sebelum dipercaya.
      if (m.price > p.last * 5 && !p.spike) { p.spike = true; return false; }
      p.spike = false; p.last = m.price; p.lastAt = now; p.miss = 0;
      if (!m.noLiq) { p.liq = m.liq; if ("res" in p) p.liqSrc = m.liqSrc; }
    } else if (ok.has(p.mint)) p.miss++; else return false;
    return true;
  };
  const sold = new Set<Pos>();
  const settle = (p: Pos, value: number, why: string, gone: boolean, scored: boolean) => {
    const pnl = value * p.size, lane: Lane = p.lane ?? "baru";
    sold.add(p);
    s.cash += p.size + pnl; s.dayPnl += pnl; changed = true;
    const snapshots = (p.snapshots ?? []).slice(-30);
    const postmortem = analyzeTrade({ ret: value, mfe: p.peak, mae: p.trough ?? 0, entry: p.entrySnapshot, snapshots, now });
    s.closed.unshift({ symbol: p.symbol, mint: p.mint, openedAt: p.openedAt, closedAt: now, entryMcap: p.entryMcap, exitMcap: p.lastMcap,
      ...(p.entryFdv && p.entryFdv > 0 ? { entryFdv: p.entryFdv } : {}), ...(p.lastFdv && p.lastFdv > 0 ? { exitFdv: p.lastFdv } : {}),
      entryMcapVerified: p.entryMcapVerified === true, exitMcapVerified: p.lastMcapVerified === true,
      ...(p.entryMcapVerified && p.entryMcapSource ? { entryMcapSource: p.entryMcapSource } : {}), ...(p.lastMcapVerified && p.lastMcapSource ? { exitMcapSource: p.lastMcapSource } : {}),
      ret: value, pnl, reason: why, exit: p.primary,
      entry: p.entry, exitPrice: gone ? 0 : p.last * (1 - slippage(p.liq, p.size) - (p.extra ?? 0)), size: p.size, score: p.p, peak: p.peak, explore: p.explore, why: p.why, slip: p.slip, guard: p.guard,
      entryLiq: p.entrySnapshot?.liq, entryLiqSource: p.entrySnapshot?.liqSrc, exitLiq: p.liq, exitLiqSource: p.liqSrc,
      lane, src: p.src, mfe: p.peak, mae: p.trough ?? 0, capture: postmortem.capture, entrySnapshot: p.entrySnapshot, snapshots, postmortem });
    // Simpan snapshot lengkap hanya untuk 30 trade terbaru. Diagnosis ringkas tetap
    // dipertahankan pada 300 riwayat agar pemakaian storage tetap terkendali.
    for (const old of s.closed.slice(30)) { delete old.entrySnapshot; delete old.snapshots; }
    s.closed.length = Math.min(s.closed.length, 300);
    addTrade(s.tally, s.closed[0]);
    bump(s, `${lane}|${p.src ?? "tidak diketahui"}`, value);
    closedNow.push({ type: "close", symbol: p.symbol, mint: p.mint, at: now, mcap: !gone && p.lastMcapVerified ? p.lastMcap : 0, size: p.size, ret: value, pnl, note: why });
    // Penjualan manual tidak melatih otak dan tidak dihitung sebagai rugi beruntun.
    const entryQuality = entryLearningTarget(value, p.peak);
    s.closed[0].entryQuality = entryQuality;
    // Posisi lama mungkin menghitung fitur likuiditas/MC dari FDV. Netralisasi fitur
    // indeks 3 agar penutupan trade lama tidak langsung mencemari bobot MC yang baru direset.
    const learningFeatures = p.entryMcapVerified ? p.f : p.f.map((value, i) => i === 3 ? 0.5 : value);
    if (scored && !p.hype) learn(lane === "bangkit" ? s.bbrain : s.brain, learningFeatures, entryQuality);
    note(`Jual ${p.symbol} ${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}% (${why})`, { pnl, kind: "exit", sym: p.symbol, why });
    if (scored) s.streak = pnl > 0 ? 0 : s.streak + 1;
    if (cfg.lossStreak > 0 && s.streak >= cfg.lossStreak && cfg.cooldownMin > 0) {
      s.pauseUntil = now + cfg.cooldownMin * 60_000; s.streak = 0;
      note(`Entry dijeda ${cfg.cooldownMin} menit setelah ${cfg.lossStreak} kali rugi beruntun`, { kind: "info" });
    }
  };
  const bangkitExit = (gain: number, heldMin: number) => gain <= -BANGKIT.sl ? "stop loss" : gain >= BANGKIT.tp ? "take profit" : heldMin >= BANGKIT.maxHoldMin ? "batas waktu" : null;

  for (const p of tracked) {
    const m = map.get(p.mint);
    // Tutup manual/darurat tidak boleh tertahan oleh data yang hilang.
    if ((x.panic || p.closeReq) && !(m && m.price > 0) && s.open.includes(p)) {
      settle(p, netReturn(p.entry, p.last, p.liq, p.size, p.extra), "ditutup manual (harga terakhir)", false, false);
      continue;
    }
    if (!refresh(p, m)) continue;
    if (m && m.price > 0) {
      if (onCurve.has(p.mint)) p.priceSrc = priceSrcOf(m);
      p.lastMcapVerified = m.mcap > 0 && !!m.mcapSource;
      if (p.lastMcapVerified) { p.lastMcap = m.mcap; p.lastMcapSource = m.mcapSource; }
      if (m.fdv && m.fdv > 0) p.lastFdv = m.fdv;
    }
    const gone = p.miss >= 5 && now - p.lastAt >= 120_000;
    const live = s.open.includes(p), manual = live && (x.panic || p.closeReq);
    if (p.miss > 0 && !gone) continue;
    const gain = gone ? -1 : p.last / p.entry - 1;
    p.peak = Math.max(p.peak, gain);
    const fresh = !!m && m.price > 0;
    if (live && fresh) captureMarket(p, m, now);
    p.trough = Math.min(p.trough ?? 0, gain);
    const rugged = gone ? "data hilang (dianggap rug)" : fresh && p.liq < 1000 ? "likuiditas ditarik" : null;
    const value = gone ? -1 : netReturn(p.entry, p.last, p.liq, p.size, p.extra);
    const heldMin = (now - p.openedAt) / 60000;

    // Posisi Hype: target dan stop sendiri (lihat HYPE di hype.ts).
    if (p.hype) {
      const why = manual ? "ditutup manual" : rugged ?? (fresh ? hypeExit(gain, heldMin) : null);
      if (why && live) { captureMarket(p, m, now, true); settle(p, value, why, gone, !manual); }
      continue;
    }
    // Posisi Kebangkitan: aturan keluar tetap, tanpa balapan penjaga atau profil TP/SL.
    if (p.lane === "bangkit") {
      const why = manual ? "ditutup manual" : rugged ?? (fresh ? bangkitExit(gain, heldMin) : null);
      if (why && live) { captureMarket(p, m, now, true); settle(p, value, why, gone, !manual); }
      continue;
    }
    if (fresh) observe(p.watch, s.brain.radar, m!, now);
    const tallyUp = (t: { n: number; sum: number; wins: number }) => { t.n++; t.sum += value; if (value > 0) t.wins++; };
    const rule = (i: number) => rugged ?? (fresh ? exitReason(i, gain, p.peak, heldMin, cfg.maxHoldMin) : null);

    p.res = p.res.map((r, i) => {
      if (r !== null || !rule(i)) return r;
      tallyUp(s.brain.exits[i]);
      return value;
    });

    const cut = fresh ? earlyExit(m!, liqBaseline((p.liqRef ??= {}), m!), gain, heldMin, cfg.maxSl) : null;
    const base = cut ?? rule(p.primary);
    // Penutupan manual bukan keputusan penjaga: posisi ini tidak ikut dinilai di varian mana pun.
    const unscored = manual && p.gres[p.guard] === null;
    const waiting = p.gres.includes(null);
    p.gres = p.gres.map((r, k) => {
      const mine = live && k === p.guard;
      if (r !== null) return r;
      const why = unscored ? "ditutup manual"
        : base ?? (fresh ? guardExit(k, p.watch, gain, p.peak, Math.min(EXITS[p.primary].sl, cfg.maxSl / 100), p.liq, p.size, p.extra) : null);
      if (!why) return null;
      if (mine) { captureMarket(p, m, now, true); settle(p, value, why, gone, !unscored); }
      return value;
    });

    // Varian yang cepat keluar tidak boleh dinilai lebih dulu: hitung bersamaan setelah semuanya selesai,
    // supaya rata-ratanya berasal dari posisi yang sama.
    if (waiting && !unscored && !p.gres.includes(null)) p.gres.forEach((r, k) => {
      const t = s.brain.guards[k]; t.n++; t.sum += r!; if (r! > 0) t.wins++;
    });
  }
  const pending = (p: Pos) => p.res.includes(null) || p.gres.includes(null);
  s.shadow = [...s.shadow, ...s.open.filter((p) => sold.has(p) && p.lane !== "bangkit" && !p.hype)].filter(pending).slice(-40);
  s.open = s.open.filter((p) => !sold.has(p));
  // Kabari sekarang juga, tidak menunggu pencarian entry yang bisa makan beberapa detik.
  if (closedNow.length) x.onTrades?.(closedNow);

  // Sinyal bayangan: diukur seperti trade sungguhan, tetapi tidak menyentuh saldo.
  const finished = new Set<Signal>();
  for (const g of signals) {
    if (!refresh(g, map.get(g.mint))) continue;
    const gone = g.miss >= 5 && now - g.lastAt >= 120_000;
    if (g.miss > 0 && !gone) continue;
    const gain = gone ? -1 : g.last / g.entry - 1;
    g.peak = Math.max(g.peak, gain);
    const why = gone ? "data hilang (dianggap rug)" : g.liq < 1000 ? "likuiditas ditarik" : bangkitExit(gain, (now - g.openedAt) / 60000);
    if (!why) continue;
    const ret = gone ? -1 : netReturn(g.entry, g.last, g.liq, g.size, g.extra);
    finished.add(g);
    addResult(s.bstat, ret);
    bump(s, `bangkit (bayangan)|${g.src}`, ret);
    const learningFeatures = g.mcapVerified ? g.f : g.f.map((value, i) => i === 3 ? 0.5 : value);
    learn(s.bbrain, learningFeatures, ret);
    s.signalsDone.unshift({ mint: g.mint, symbol: g.symbol, src: g.src, openedAt: g.openedAt, closedAt: now, ret, reason: why, score: g.score, why: g.why });
    s.signalsDone.length = Math.min(s.signalsDone.length, BANGKIT.keepDone);
    note(`Bayangan ${g.symbol} selesai ${ret >= 0 ? "+" : ""}${(ret * 100).toFixed(1)}% (${why})`, { kind: "info", sym: g.symbol, why });
  }
  if (finished.size) s.signals = s.signals.filter((g) => !finished.has(g));

  // Sinyal Proyek: separuh "dijual" di 2x, sisanya mengikuti puncak. Tidak menyentuh saldo.
  const pfinished = new Set<ProjectSignal>();
  for (const g of psignals) {
    if (!refresh(g, map.get(g.mint))) continue;
    const gone = g.miss >= 5 && now - g.lastAt >= 120_000;
    if (g.miss > 0 && !gone) continue;
    const result = step(g, gone, now);
    if (!result) continue;
    pfinished.add(g);
    finish(s.proj, g, result, now);
    bump(s, "proyek (bayangan)|website + X", result.ret);
    note(`Proyek ${g.symbol} selesai ${result.ret >= 0 ? "+" : ""}${(result.ret * 100).toFixed(1)}% (${result.reason})`, { kind: "info", sym: g.symbol, why: result.reason });
  }
  if (pfinished.size) { s.proj.signals = s.proj.signals.filter((g) => !pfinished.has(g)); changed = true; }

  // 2. Cari entry baru (hanya pada siklus penuh).
  // Jalur Hype didahulukan: kesempatannya hanya sebentar.
  for (const r of await hypeJob) {
    const { cand, market: m } = r, size = cfg.sizeUsd;
    if (held(m.mint) || s.open.length >= cfg.maxOpen || riskBlock(s, now)) continue;
    const v = await quickCheck(m, x.env, errors);
    s.count.checked++;
    if (!v.ok) {
      s.count.filtered++; note(`Tolak ${m.symbol}: ${v.why}`, { kind: "filter", sym: m.symbol, why: v.why });
      cand.ok = undefined; cand.status = v.why; cand.next = now + v.ttlMin * 60_000;
      continue;
    }
    // Harga kurva dibaca on-chain; harga dari aggregator wajib dikonfirmasi sumber kedua.
    if (m.dex !== "pumpfun" && !(await entryAgrees(m, errors, x.env?.JUPITER_API_KEY))) { cand.status = "harga belum dikonfirmasi sumber kedua"; continue; }
    if (!(await allowEntry())) break;
    const slip = slippage(m.liq, size) + slipExtra, src = r.path === "emas" ? "hype centang emas" : "hype komunitas";
    s.cash -= size;
    s.open.push({ hype: r.path, mint: m.mint, symbol: m.symbol, openedAt: now, entry: m.price * (1 + slip), entryMid: m.price, slip, why: r.why, src, size, lane: "baru", extra: slipExtra,
      entryMcap: m.mcap, lastMcap: m.mcap, entryMcapVerified: true, lastMcapVerified: true, entryMcapSource: m.mcapSource, lastMcapSource: m.mcapSource,
      lastAt: now, last: m.price, liq: m.liq, liqSrc: m.liqSrc, priceSrc: priceSrcOf(m), pool: m.pool, peak: 0, trough: 0, miss: 0, explore: false,
      f: features(m, v.risk), p: 1, primary: 0, res: EXITS.map(() => null), guard: 0, gres: GUARDS.map(() => null), watch: newWatch(m.price, m.liq, m.liqSrc),
      entrySnapshot: snapshotOf(m, now), snapshots: [snapshotOf(m, now)] });
    changed = true;
    s.seen.unshift(m.mint); s.seen.length = Math.min(s.seen.length, 500);
    delete s.watch[m.mint];
    drop(s.hype, cand, `DIBELI (${r.path})`, now);
    x.onTrades?.([{ type: "open", symbol: m.symbol, mint: m.mint, at: now, mcap: m.mcap, size, note: r.why }]);
    note(`Beli ${m.symbol} [${src}], target +${HYPE.tp * 100}% / stop -${HYPE.sl * 100}%`, { kind: "buy", sym: m.symbol, why: r.why });
  }
  if (scanning) {
    const lucky = (mint: string) => mintDice(mint) < cfg.explore;
    const seenNow = (list: Record<string, number>) => Object.keys(list).map((m) => map.get(m)).filter((m): m is Market => !!m);
    const watched = seenNow(s.watch);
    // Token yang terlalu tua atau sudah nyaris kosong dikeluarkan supaya slot pantauan dipakai token lain.
    for (const m of watched) {
      const old = m.ageMin > RULES.maxAgeMin;
      const dead = old ? "terlalu tua" : m.liq < cfg.minLiq / 3 && now - (s.watch[m.mint] ?? now) > 30 * 60_000 ? "likuiditas tetap kecil" : null;
      if (!dead) continue;
      // Terlalu tua untuk Koin Baru masih boleh diikuti jalur Kebangkitan.
      if (old && cfg.laneBangkit && m.ageMin <= BANGKIT.maxAgeMin && !(m.mint in s.bwatch) && Object.keys(s.bwatch).length < BANGKIT.slots && !rejected(s, m.mint, "bangkit")) {
        s.bwatch[m.mint] = now; s.bsrc[m.mint] = s.src[m.mint] ?? "bekas koin baru";
      }
      s.rej[m.mint] ??= { until: now + 6 * 3600_000, why: dead, lane: "baru" }; delete s.watch[m.mint];
    }

    // Jalur Proyek dinilai sebelum token tua/sepi dikeluarkan dari jalur lain.
    if (cfg.laneProyek) {
      for (const m of map.values()) if ((m.ageMin <= PROYEK.maxAgeMin || m.mint in s.bwatch) && (m.mint in s.proj.watch || (m.site && m.x))) admit(s.proj, m.mint, m.site, m.x, now, m.symbol);
      prune(s.proj, now);
      const status = (mint: string, m: Market | undefined) => {
        const w = s.proj.watch[mint], site = siteResult(s.proj, w.site, now);
        if (s.proj.signals.some((g) => g.mint === mint)) return "sinyal aktif";
        if ((s.proj.cool[mint] ?? 0) > now) return "sudah pernah disinyal, jeda 24 jam";
        if (!site) return "menunggu cek website";
        if (site.kind !== "aplikasi") return "cek website sendiri";
        if (!m) return "menunggu harga";
        return rejected(s, mint, "baru")?.why ?? gateProject(m, cfg.minLiq) ?? "lolos, menunggu cek keamanan";
      };
      const ready = projectLook.filter((mint) => mint in s.proj.watch).map((mint) => map.get(mint))
        .filter((m): m is Market => !!m && status(m.mint, m) === "lolos, menunggu cek keamanan")
        .sort((a, b) => b.vol5 - a.vol5)[0];
      // Paling banyak satu cek keamanan per siklus. Sinyal tetap dicatat saat bot sedang menahan pembelian.
      if (ready && s.proj.signals.length < PROYEK.maxSignals && (await allowEntry())) {
        if (cached(ready.mint) === undefined) s.count.checked++;
        const v = await checkToken(ready, x.env, errors, cfg.sizeUsd);
        if (!v.ok) { addDanger(s.danger, ready, v.why, now, auditOf(ready.mint)); s.rej[ready.mint] = { until: now + v.ttlMin * 60_000, why: v.why }; s.count.filtered++; note(`Tolak ${ready.symbol}: ${v.why}`, { kind: "filter", sym: ready.symbol, why: v.why }); }
        else {
          const w = s.proj.watch[ready.mint], size = cfg.sizeUsd;
          s.proj.signals.push({ mint: ready.mint, symbol: ready.symbol, site: w.site, x: w.x, openedAt: now, entry: ready.price * (1 + slippage(ready.liq, size) + slipExtra),
            entryMcap: ready.mcap, liq: ready.liq, priceSrc: priceSrcOf(ready), pool: ready.pool, last: ready.price, lastAt: now, peak: 0, miss: 0, size, extra: slipExtra });
          s.proj.cool[ready.mint] = now + PROYEK.cooldownMin * 60_000;
          changed = true;
          const why = `website berisi: ${siteResult(s.proj, w.site, now)!.hits.join(", ")}`;
          x.onTrades?.([{ type: "sinyal", symbol: ready.symbol, mint: ready.mint, at: now, mcap: ready.mcap, size, note: why }]);
          note(`Sinyal proyek ${ready.symbol} (tanpa modal)`, { kind: "info", sym: ready.symbol, why });
        }
      }
      // Daftar untuk dashboard. Token yang tidak digilir siklus ini memakai angka terakhirnya.
      const before = new Map(s.proj.scan.map((r) => [r.mint, r]));
      s.proj.scan = Object.entries(s.proj.watch).map(([mint, w]) => {
        const m = map.get(mint), old = before.get(mint), site = siteResult(s.proj, w.site, now);
        return { mint, symbol: w.symbol ?? m?.symbol ?? "?", site: w.site, x: w.x, mcap: m?.mcap ?? old?.mcap ?? 0, liq: m?.liq ?? old?.liq ?? 0,
          ageMin: m?.ageMin ?? old?.ageMin ?? 0, verdict: site?.kind ?? "belum diperiksa", hits: [site?.hits.join(", "), site?.ai && `AI: ${site.ai}`].filter(Boolean).join(" · "), status: m || !old ? status(mint, m) : old.status };
      }).sort((a, b) => Number(b.verdict === "aplikasi") - Number(a.verdict === "aplikasi") || b.mcap - a.mcap).filter((r, i, all) => all.slice(0, i).filter((o) => o.verdict === r.verdict).length < 40);
    }

    for (const m of watched) track(m, now);
    dropTicks(new Set(Object.keys(s.watch)));
    const siteOf = (m: Market) => (m.site ? siteResult(s.proj, m.site, now) : undefined);
    xTrack(s.xs, map.values(), now);
    const xFailed: string[] = [];
    const xJob = xTick(s.xs, xFailed, now).then(() => { if (xFailed.length) addErrors(s, xFailed, Date.now()); });
    if (x.background) x.background(xJob); else await xJob;
    const trustOf = (m: Market, t: any, risk: number) => Math.min(100, trustScore(t, risk, siteOf(m), !!m.x) + xPoints(s.xs, m.x, !!siteOf(m)?.hits.includes("X tertaut di website")));

    s.good ??= {};
    for (const m of watched) {
      if (s.watch[m.mint] !== undefined && m.liq >= cfg.minLiq && m.vol5 >= RULES.minVol5) s.good[m.mint] = m.vol5;
      else delete s.good[m.mint];
    }

    const bwatched = seenNow(s.bwatch);
    for (const m of bwatched) {
      if (m.ageMin > BANGKIT.maxAgeMin) { delete s.bwatch[m.mint]; s.rej[m.mint] ??= { until: now + 24 * 3600_000, why: "terlalu tua", lane: "bangkit" }; continue; }
      if (m.price > 0) remember(m, now);
      if (volSurge(m) >= BANGKIT.idleSurge) s.bwatch[m.mint] = now;
    }
    forget(new Set(Object.keys(s.bwatch)));

    if (await allowEntry()) {
      const ranked = watched.filter((m) => s.watch[m.mint] !== undefined && !rejected(s, m.mint, "baru") && !gate(m, cfg) && !momentumGate(m, cfg, now) && !held(m.mint))
        .sort((a, b) => adjustedEntryScore(bestScore(s.brain, b), x.model, b) - adjustedEntryScore(bestScore(s.brain, a), x.model, a));
      const revived = bwatched.filter((m) => s.bwatch[m.mint] !== undefined && !rejected(s, m.mint, "bangkit") && !held(m.mint) && !s.cool[m.mint]
          && !s.signals.some((g) => g.mint === m.mint) && !gateBangkit(m, cfg.minLiq) && !marketSignal(m, now))
        .sort((a, b) => volSurge(b) - volSurge(a)).slice(0, BANGKIT.tradeTop);
      let checks = 0;
      const canBuy = ranked.length > 0 && s.open.length < cfg.maxOpen && !riskBlock(s, now);
      const audits = [...(canBuy ? ranked.slice(0, 20) : []), ...revived].map((m) => m.mint);
      if (audits.length) await prefetchAudits([...new Set(audits)], x.env, errors);

      /** Harga pada saat eksekusi: cek keamanan makan beberapa detik. */
      const requote = async (mint: string) => {
        const q = (await markets([mint], errors, x.env?.JUPITER_API_KEY, [], x.env?.COINGECKO_API_KEY)).map.get(mint);
        return q && (await entryAgrees(q, errors, x.env?.JUPITER_API_KEY)) ? q : undefined;
      };
      const passSafety = async (m: Market) => {
        if (cached(m.mint) === undefined) { checks++; s.count.checked++; }
        const v = await checkToken(m, x.env, errors, cfg.sizeUsd);
        if (!v.ok) { addDanger(s.danger, m, v.why, now, auditOf(m.mint)); s.rej[m.mint] = { until: now + v.ttlMin * 60_000, why: v.why }; s.count.filtered++; note(`Tolak ${m.symbol}: ${v.why}`, { kind: "filter", sym: m.symbol, why: v.why }); }
        return v;
      };
      const buy = (m: Market, q: Market, p: { f: number[]; score: number; primary: number; guard: number; why: string; explore: boolean; lane: Lane; src?: string; plan: string }) => {
        const size = cfg.sizeUsd, slip = slippage(q.liq, size) + slipExtra, entry = q.price * (1 + slip);
        s.cash -= size;
        s.open.push({ guard: p.guard, gres: GUARDS.map(() => null), watch: newWatch(q.price, q.liq, q.liqSrc), liqSrc: q.liqSrc, priceSrc: priceSrcOf(q), pool: q.pool, liqRef: { [q.liqSrc ?? ""]: q.liq }, why: p.why, slip, mint: m.mint, symbol: m.symbol, openedAt: now, entry, entryMid: q.price,
          // Catat MC/FDV mentah dari snapshot feed pada saat keputusan entry.
          // Jangan skala dengan harga eksekusi simulasi: slippage adalah estimasi fill, bukan feed MC baru.
          entryMcap: q.mcap > 0 ? q.mcap : 0, lastMcap: q.mcap,
          ...(q.fdv && q.fdv > 0 ? { entryFdv: q.fdv, lastFdv: q.fdv } : {}),
          entryMcapVerified: q.mcap > 0 && !!q.mcapSource, lastMcapVerified: q.mcap > 0 && !!q.mcapSource,
          ...(q.mcapSource ? { entryMcapSource: q.mcapSource, lastMcapSource: q.mcapSource } : {}),
          lastAt: now, last: q.price, liq: q.liq, peak: 0, f: p.f, p: p.score, primary: p.primary,
          res: EXITS.map(() => null), miss: 0, explore: p.explore, size, lane: p.lane, src: p.src, extra: slipExtra,
          entrySnapshot: snapshotOf(q, now), snapshots: [snapshotOf(q, now)], trough: 0 });
        changed = true;
        x.onTrades?.([{ type: "open", symbol: m.symbol, mint: m.mint, at: now, mcap: s.open[s.open.length - 1].entryMcap, size, note: p.why }]);
        note(`Beli ${m.symbol} skor ${(p.score * 100).toFixed(0)}${p.explore ? " (eksplorasi)" : ""}, rencana ${p.plan}`, { kind: "buy", sym: m.symbol, why: p.why });
      };

      // Jalur Kebangkitan dulu, paling banyak satu cek transaksi dan satu cek keamanan per siklus.
      let asked = false;
      for (const m of revived) {
        if (s.signals.length >= BANGKIT.maxSignals) break;
        const stats = auditOf(m.mint);
        if (traderSignal(stats)) continue;
        let trades = cachedTrades(m.mint);
        if (!trades) {
          if (asked || !m.pool) continue;
          asked = true;
          trades = (await checkTrades(m.mint, m.pool, errors)) ?? undefined;
        }
        if (!trades || trades.why) continue;
        const v = await passSafety(m);
        if (!v.ok) break;
        if (!(await allowEntry())) break;
        const q = await requote(m.mint);
        if (!q || q.noLiq || gateBangkit(q, cfg.minLiq) || (q.chg1h ?? 0) > BANGKIT.maxRise1h) break;
        const f = bangkitFeatures(q, stats, trades, v.risk), p = adjustedEntryScore(score(s.bbrain, f), x.bmodel, q, "bangkit"), src = s.bsrc[m.mint] ?? "tidak diketahui";
        const why = `volume ${volSurge(q).toFixed(1)}x, beli ${Math.round((q.buys / (q.buys + q.sells || 1)) * 100)}%, beli besar $${Math.round(trades.bigBuy)} vs jual $${Math.round(trades.bigSell)}`;
        const size = cfg.sizeUsd, trust = trustOf(q, stats, v.risk), ai = siteOf(q)?.ai;
        const report = `${why}, kepercayaan ${trust}/100${ai ? `, ${ai}` : ""}`;
        s.signals.push({ mint: m.mint, symbol: m.symbol, src, openedAt: now, entry: q.price * (1 + slippage(q.liq, size) + slipExtra), liq: q.liq, priceSrc: priceSrcOf(q), pool: q.pool, last: q.price, lastAt: now,
          peak: 0, miss: 0, size, extra: slipExtra, f, mcapVerified: q.mcap > 0 && !!q.mcapSource, score: p, why: report });
        s.cool[m.mint] = now + BANGKIT.cooldownMin * 60_000;
        note(`Sinyal bayangan ${m.symbol} (tanpa modal)`, { kind: "info", sym: m.symbol, why: report });
        // Modal hanya bila pengguna mengaktifkannya DAN hasil bayangan sudah terbukti.
        const proven = !(cfg.laneHype && cfg.hypeOnly) && cfg.bangkitModal === 1 && canUseCapital(s.bstat) && p >= cfg.threshold;
        if (proven && s.open.length < cfg.maxOpen && !riskBlock(s, now))
          buy(m, q, { f, score: p, primary: 0, guard: 0, why, explore: false, lane: "bangkit", src, plan: EXIT_NAME });
        break;
      }

      const skip = (m: Market, why: string) => {
        if (skipDue(`${m.mint}:${why}`, now)) note(`Belum beli ${m.symbol}: ${why}`, { kind: "info", sym: m.symbol, why });
      };
      const blocked = riskBlock(s, now);
      if (cfg.laneBaru && !(cfg.laneHype && cfg.hypeOnly) && ranked[0] && blocked) skip(ranked[0], blocked);
      for (const m of cfg.laneBaru && !(cfg.laneHype && cfg.hypeOnly) ? ranked : []) {
        if (s.open.length >= cfg.maxOpen || riskBlock(s, now) || checks >= 3) break;
        if (held(m.mint) || rejected(s, m.mint, "baru")) continue;
        if (adjustedEntryScore(bestScore(s.brain, m), x.model, m) < cfg.threshold && !lucky(m.mint)) { skip(m, "skor di bawah ambang"); continue; }
        const v = await passSafety(m);
        if (!v.ok) continue;
        if (!(await allowEntry())) break;
        const flow = cfg.confirmSec ? flowGate(auditOf(m.mint)) : null;
        const trust = trustOf(m, auditOf(m.mint), v.risk);
        if (flow) { skip(m, flow); continue; }
        if (cfg.minTrust && auditOf(m.mint) && trust < cfg.minTrust) { skip(m, `kepercayaan ${trust} di bawah minimum ${cfg.minTrust}`); continue; }
        const q = await requote(m.mint);
        const late = !q ? "harga tidak terkonfirmasi oleh sumber kedua" : q.noLiq ? "likuiditas hilang" : gate(q, cfg) ?? momentumGate(q, cfg, now);
        if (!q || late) { skip(m, late ?? "harga tidak tersedia"); continue; }
        if (!(await allowEntry())) continue;
        const f = features(q, v.risk), brainScore = score(s.brain, f);
        const p = adjustedEntryScore(brainScore, x.model, q);
        // Model tidak lagi memiliki veto mandiri; ia hanya menggeser skor sedikit.
        const weak = p < cfg.threshold;
        if (weak && !lucky(m.mint)) { skip(m, "skor di bawah ambang"); continue; }
        const primary = pickExit(s.brain);
        const why = `skor ${(p * 100).toFixed(0)}, beli ${Math.round((q.buys / (q.buys + q.sells || 1)) * 100)}%, likuiditas $${Math.round(q.liq / 1000)}rb, kepercayaan ${trust}/100`;
        buy(m, q, { f, score: p, primary, guard: pickGuard(cfg.guard, s.brain.guards), why, explore: weak, lane: "baru", src: s.src[m.mint], plan: EXITS[primary].name });
        s.seen.unshift(m.mint); s.seen.length = Math.min(s.seen.length, 500);
        delete s.watch[m.mint];
      }
    }

    // Tab Danger: satu permintaan Jupiter gabungan tiap 30 detik, terpisah dari saringan beli.
    refreshDanger(s.danger, map, now);
    if (now - s.danger.auditAt >= DANGER.auditEveryMs) {
      const listed = new Set(s.danger.items.map((i) => i.mint));
      const hot = [...map.values()].filter((m) => !listed.has(m.mint) && busy(m, cfg.minLiq, cfg.minMcap))
        .sort((a, b) => b.vol5 - a.vol5).slice(0, DANGER.auditBatch);
      if (hot.length) {
        s.danger.auditAt = now;
        await prefetchAudits(hot.map((m) => m.mint), x.env, errors);
        for (const m of hot) {
          const t = auditOf(m.mint), flags = auditFlags(t);
          if (flags.length) addDanger(s.danger, m, flags.join("; "), now, t);
        }
      }
    }

    // Daftar pemindai dan corong penolakan: apa yang dilihat bot dan mengapa belum dibeli.
    const funnel = { at: now, baru: { n: 0, r: {} } as Funnel, bangkit: { n: 0, r: {} } as Funnel };
    for (const mint of Object.keys(s.watch)) {
      const m = map.get(mint), why = rejected(s, mint, "baru")?.why ?? (m ? gate(m, cfg) ?? momentumGate(m, cfg, now) ?? (bestScore(s.brain, m) < cfg.threshold ? "skor di bawah ambang" : "lolos saringan") : null);
      if (why) count(funnel.baru, why);
    }
    const bstatus = (m: Market) => {
      const t = auditOf(m.mint);
      return rejected(s, m.mint, "bangkit")?.why ?? (held(m.mint) ? "dipegang" : null) ?? (s.signals.some((g) => g.mint === m.mint) ? "sinyal aktif" : null)
        ?? gateBangkit(m, cfg.minLiq) ?? marketSignal(m, now) ?? (t ? traderSignal(t) : "menunggu data trader") ?? cachedTrades(m.mint)?.why
        ?? (cachedTrades(m.mint) ? "lolos aturan" : "menunggu cek transaksi");
    };
    for (const m of bwatched) if (s.bwatch[m.mint] !== undefined) count(funnel.bangkit, bstatus(m));
    s.funnel = funnel;
    if (bwatched.length) s.bscan = bwatched.filter((m) => s.bwatch[m.mint] !== undefined).sort((a, b) => volSurge(b) - volSurge(a)).slice(0, 20)
      .map((m) => ({ mint: m.mint, symbol: m.symbol, price: m.price, mcap: m.mcap, mcapVerified: m.mcap > 0 && !!m.mcapSource, liq: m.liq, chg1h: m.chg1h ?? null, surge: volSurge(m), buy: m.buys / (m.buys + m.sells || 1), ageMin: m.ageMin, status: bstatus(m) }));
    if (watched.length) {
      s.scanAt = now;
      s.scan = watched.map((m): Candidate => {
        const best = adjustedEntryScore(bestScore(s.brain, m), x.model, m), risk = cached(m.mint), shown = risk === undefined ? best : adjustedEntryScore(score(s.brain, features(m, risk)), x.model, m);
        const blocked = rejected(s, m.mint, "baru")?.why ?? gate(m, cfg);
        const status = blocked ?? (held(m.mint) ? "dibeli" : momentumGate(m, cfg, now) ?? shown < cfg.threshold ? "skor di bawah ambang" : (flowGate(auditOf(m.mint)) ?? "kandidat"));
        return { mint: m.mint, symbol: m.symbol, price: m.price, mcap: m.mcap, mcapVerified: m.mcap > 0 && !!m.mcapSource, liq: m.liq, chg5: m.chg5, buys: m.buys, sells: m.sells, vol5: m.vol5, ageMin: m.ageMin,
          score: shown, status, pass: !blocked };
      }).sort((a, b) => Number(s.src[b.mint] === "manual") - Number(s.src[a.mint] === "manual") || Number(b.pass) - Number(a.pass) || b.score - a.score || b.vol5 - a.vol5).slice(0, 40);
    }

    // reviewV: ulasan lama yang hanya berbahasa Indonesia dibuat ulang satu kali.
    if (s.brain.trades >= (s.reviewedAt ?? 0) + 10 || (!!s.review && s.reviewV !== 2)) {
      s.reviewedAt = s.brain.trades; s.reviewV = 2; changed = true;
      const rows = s.closed.filter((t) => t.lane !== "bangkit").slice(0, 20).map((t) => {
        const pm = t.postmortem;
        const causes = pm?.causes?.map((c: any) => `${c.title} [${c.confidence}]: ${c.evidence}`).join("; ") ?? "post-mortem belum tersedia";
        return `hasil ${pctText(t.ret)}, MFE ${pctText(t.mfe ?? t.peak ?? 0)}, MAE ${pctText(t.mae ?? 0)}, keluar: ${t.reason}, profil ${EXITS[t.exit].name}; temuan: ${causes}`;
      }).join("\n");
      const failed: string[] = [];
      const job = review(x.env, `Analisis riwayat paper trade Solana berikut. Pisahkan: (1) pola entry yang didukung bukti, (2) indikasi tekanan jual/likuiditas saat loss, (3) apakah masalah lebih dekat ke entry atau exit, (4) satu eksperimen strategi yang aman untuk diuji. Jangan mengklaim sebab tanpa bukti dan sebutkan data yang belum tersedia. Jangan sarankan mengendurkan pemeriksaan keamanan. Rekomendasi hanya kandidat shadow/backtest, bukan perubahan otomatis. Jawab singkat (maksimal 80 kata per bahasa); tulis jawaban yang sama dalam empat bahasa, masing-masing diawali satu baris penanda persis: ###id (Indonesia), ###en (English), ###zh (简体中文), ###es (Español).\n${rows}`, failed)
        .then((text) => { if (text) s.review = text; if (failed.length) addErrors(s, failed, Date.now()); });
      if (x.background) x.background(job); else await job;
    }
  }
  addErrors(s, errors, now);
  markEquity(s, now, changed);
  s.lastTick = now;
  return changed;
}
