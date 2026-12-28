import { BURST, newBurst } from "./burst";
import { intelView } from "./intel";
// Durable Object: menyimpan state, menjalankan siklus lewat alarm, dan mendorong data langsung ke dashboard.
import { AGENTS, EXITS, RULES, LIMITS, mergeSettings } from "./brain";
import { State, Pos, tick, fresh, upgrade, posReturn, equityOf, riskBlock, addErrors } from "./engine";
import { xList, resetX } from "./xcheck";
import { resetHype, HYPE } from "./hype";
import { earlyTick, resetEarly } from "./early";
import { diniTick, newDini, DINI, type Dini } from "./dini";
import { walletAddress } from "./wallet";
import { resetMomentum } from "./momentum";
import { PumpStream, sourceStatus, isMint } from "./feeds";
import { BANGKIT, EXIT_NAME, B_AGENTS, canUseCapital, resetLanes } from "./lanes";
import { PROYEK } from "./project";
import { initRecorder, exportPage, getRecorderMetrics } from "./recorder";
import { PARAMS, Model, newModel, upgradeModel, ready } from "./model";
import { summarizePostmortems } from "./postmortem";
import { statsFrom, readiness } from "./stats";
import { isQuotaError, quotaResetAt, quotaResponse } from "./quota";
import { GUARDS, SIGNALS, AUTO, lockFloor, pickGuard } from "./guard";
import { Device, Vapid, Message, TradeEvent, MAX_DEVICES, MAX_GUEST_DEVICES, parseDevice, newVapid, send, messagesFor } from "./push";

const PRICE_TICK_MS = 3_000; // saat ada posisi terbuka
const SCAN_TICK_MS = 6_000;  // pemindaian penuh
const SAVE_EVERY_MS = 30_000; // hemat kuota tulis; trade dan kontrol selalu langsung disimpan
const RETRY_ERROR_MS = 30_000;
const RETRY_QUOTA_MS = 5 * 60_000;
const TRACK_TICK_MS = 30_000; // dijeda, hanya sinyal bayangan yang masih diukur
const SCAN_STALE_MS = 3 * 60_000; // lebih lama dari ini tanpa pindaian = health gagal
const HEALTH_CACHE_MS = 30_000; // endpoint publik: jangan biarkan refresh berulang menguras kuota

// Kurva dikirim setiap siklus; diringkas supaya hemat data di HP. Titik terakhir selalu ikut.
const thin = <T>(a: T[], max = 240) => a.length <= max ? a : Array.from({ length: max }, (_, i) => a[Math.round((i * (a.length - 1)) / (max - 1))]);

const finite = (x: unknown) => typeof x === "number" && Number.isFinite(x);
const validPos = (p: any) => typeof p?.mint === "string" && typeof p.symbol === "string" && finite(p.entry) && p.entry > 0 && finite(p.last) && finite(p.liq) && finite(p.openedAt)
  && Array.isArray(p.f) && p.f.length === AGENTS.length && Array.isArray(p.res) && p.res.length === EXITS.length && Number.isInteger(p.primary) && p.primary >= 0 && p.primary < EXITS.length;
function validBackup(d: any): boolean {
  const s = d?.s, m = d?.m;
  return !!s && !!m && Array.isArray(s.brain?.w) && s.brain.w.length === AGENTS.length && s.brain.w.every(finite) && finite(s.brain.bias) && finite(s.brain.trades)
    && Array.isArray(s.brain.exits) && s.brain.exits.length === EXITS.length && finite(s.cash)
    && Array.isArray(s.open) && s.open.every(validPos) && Array.isArray(s.shadow ?? []) && (s.shadow ?? []).every(validPos)
    && Array.isArray(s.closed ?? []) && (s.closed ?? []).every((t: any) => typeof t?.symbol === "string" && finite(t.ret) && finite(t.pnl) && finite(t.exit) && !!EXITS[t.exit])
    && Array.isArray(m.w) && m.w.length === PARAMS && Array.isArray(m.g) && m.g.length === PARAMS;
}

type Mode = "paper" | "live";
const MODES: Mode[] = ["paper", "live"];
interface Sniper { on: Record<Mode, boolean>; close: Partial<Record<Mode, boolean>>; start: number; slots: Record<Mode, Dini> }
const sniperBusy = (n: Sniper) => MODES.some((k) => n.on[k] || n.slots[k].pos || n.slots[k].pending);
const balance = (n: Sniper) => MODES.reduce((v, k) => v + (n.slots[k].stat?.paper?.pnl ?? 0) - (n.slots[k].pos && !n.slots[k].pos!.live ? DINI.usd : 0), n.start);

export class TraderBot {
  private sn?: Sniper;
  private async sniper(): Promise<Sniper> {
    if (this.sn) return this.sn;
    const saved: Sniper | undefined = await this.ctx.storage.get("sniper");
    if (saved) return (this.sn = saved);
    const old: Dini | undefined = await this.ctx.storage.get("dini"), carry = old?.pos?.live || old?.pending ? old : undefined;
    return (this.sn = { on: { paper: false, live: false }, close: {}, start: 100, slots: { paper: newDini(), live: carry ?? newDini() } });
  }
  private async saveSniper() { await this.ctx.storage.put("sniper", await this.sniper()); }
  private liveLock(): string {
    if (this.env.LIVE_TRADING !== "true") return "set variabel LIVE_TRADING=true di Cloudflare";
    try { walletAddress(this.env); return ""; } catch { return "Secret SOLANA_PRIVATE_KEY belum diisi atau salah"; }
  }

  private stream = new PumpStream();
  private mem?: State; private md?: Model; private bmd?: Model;
  private savedAt = 0; private modelSavedAt = 0; private modelSavedN = 0; private ticking = false; private recorderReady = false; private recorderRetryAt = 0;
  private health?: { until: number; status: number; body: any };
  private runningLoaded = false; private runningValue = false;
  private panicLoaded = false; private panicValue = false;
  private tickets = new Map<string, number>();
  private vapidKeys?: Vapid; private deviceList?: Device[];
  private sending: Promise<unknown> = Promise.resolve(); // antrean: notifikasi "open" tidak boleh tersalip "close"

  constructor(private ctx: any, private env: any = {}) {
    const Pair = (globalThis as any).WebSocketRequestResponsePair;
    if (Pair) ctx.setWebSocketAutoResponse?.(new Pair("ping", "pong"));
  }

  private ensureRecorder(): boolean {
    if (this.recorderReady) return true;
    const sql = this.ctx?.storage?.sql;
    // Kegagalan tidak permanen: dicoba lagi setelah jeda (mis. sesudah kuota direset).
    if (!sql || Date.now() < this.recorderRetryAt) return false;
    try {
      initRecorder(sql);
      return (this.recorderReady = true);
    } catch (error) {
      this.recorderRetryAt = Date.now() + RETRY_QUOTA_MS;
      console.error("[VantaTrade] recorder initialization failed", error);
      return false;
    }
  }

  private async load(): Promise<State> { return (this.mem ??= upgrade(await this.ctx.storage.get("s"))); }
  private async model(): Promise<Model> { return (this.md ??= upgradeModel(await this.ctx.storage.get("m"))); }
  private async bmodel(): Promise<Model> { return (this.bmd ??= upgradeModel(await this.ctx.storage.get("mb"))); }
  private async saveModels() { await this.ctx.storage.put("m", await this.model()); await this.ctx.storage.put("mb", await this.bmodel()); }
  private async save(s: State) { await this.ctx.storage.put("s", s); this.savedAt = Date.now(); }
  // Cache flag kecil di memori DO. Tanpa ini setiap pemeriksaan status/alarm
  // akan membaca baris KV yang sama berulang kali dan menghabiskan kuota rows-read.
  private async running(): Promise<boolean> {
    if (!this.runningLoaded) {
      this.runningValue = (await this.ctx.storage.get("running")) === true;
      this.runningLoaded = true;
    }
    return this.runningValue;
  }
  private async setRunning(value: boolean) {
    await this.ctx.storage.put("running", value);
    this.runningValue = value;
    this.runningLoaded = true;
  }
  private async panic(): Promise<boolean> {
    if (!this.panicLoaded) {
      this.panicValue = (await this.ctx.storage.get("panic")) === true;
      this.panicLoaded = true;
    }
    return this.panicValue;
  }
  private async setPanic(value: boolean) {
    await this.ctx.storage.put("panic", value);
    this.panicValue = value;
    this.panicLoaded = true;
  }

  /* ---------- notifikasi push ---------- */
  // Disimpan terpisah dari state trading, jadi tidak ikut file cadangan.
  private async vapid(): Promise<Vapid> {
    if (!this.vapidKeys) {
      this.vapidKeys = await this.ctx.storage.get("vapid");
      if (!this.vapidKeys) await this.ctx.storage.put("vapid", (this.vapidKeys = await newVapid()));
    }
    return this.vapidKeys!;
  }
  private async devices(): Promise<Device[]> { return (this.deviceList ??= (await this.ctx.storage.get("push")) ?? []); }
  private async setDevices(list: Device[]) { this.deviceList = list; await this.ctx.storage.put("push", list); }
  /** Sidik kata sandi: setelah kata sandi diganti, perangkat lama berhenti menerima notifikasi. */
  private async owner(): Promise<string> {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`push:${this.env.DASHBOARD_PASSWORD ?? ""}`));
    return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** Kirim ke semua perangkat. Kegagalan dicatat di dashboard dan tidak pernah menghentikan trading. */
  private async deliver(messages: Message[]) {
    const owner = await this.owner(), all = await this.devices();
    // Perangkat pemilik didahulukan bila batas subrequest tercapai.
    const targets = all.filter((d) => d.owner === owner).sort((a, b) => Number(!!a.guest) - Number(!!b.guest));
    if (!targets.length) return;
    const vapid = await this.vapid(), dead = new Set<string>(), failed: string[] = [];
    for (const message of messages) {
      await Promise.all(targets.filter((d) => !dead.has(d.endpoint)).map(async (d) => {
        try {
          const status = await send(d, message, vapid);
          if (status === 404 || status === 410) dead.add(d.endpoint); // izin dicabut atau browser dihapus
          else if (status >= 300) failed.push(`notifikasi ditolak layanan push: HTTP ${status}`);
        } catch (e) { failed.push(`notifikasi gagal dikirim: ${String(e).slice(0, 100)}`); }
      }));
    }
    if (dead.size) await this.setDevices((await this.devices()).filter((d) => !dead.has(d.endpoint)));
    if (failed.length) addErrors(await this.load(), failed, Date.now());
  }

  private notify(events: TradeEvent[]) {
    this.sending = this.sending.then(() => this.deliver(messagesFor(events))).catch((e) => console.error("[VantaTrade] push gagal", e));
    this.ctx.waitUntil?.(this.sending);
  }

  private async handlePush(req: Request, url: URL): Promise<Response> {
    const owner = await this.owner();
    if (url.pathname === "/push") return Response.json({ key: (await this.vapid()).publicKey, devices: (await this.devices()).filter((d) => d.owner === owner).length });
    const body: any = await req.json().catch(() => null);
    const list = await this.devices();
    if (url.pathname === "/push-on") {
      const device = parseDevice(body);
      if (!device) return Response.json({ error: "data perangkat tidak valid atau browser tidak didukung" }, { status: 400 });
      const same = list.find((d) => d.endpoint === device.endpoint && d.owner === owner);
      // Perangkat pemilik tetap terhitung milik pemilik walau dipakai masuk sebagai tamu.
      const guest = url.searchParams.get("guest") === "1" && !(same && !same.guest);
      const next: Device = { ...device, origin: url.searchParams.get("origin") ?? "", owner, ...(guest ? { guest: true } : {}) };
      // Dashboard mendaftar ulang setiap login; tulis hanya bila ada yang berubah.
      if (!same || same.auth !== next.auth || !!same.guest !== guest) {
        // Jatah terpisah: tamu tidak pernah menggeser perangkat pemilik.
        const rest = list.filter((d) => d.endpoint !== next.endpoint && d.owner === owner);
        const mine = [...(guest ? [] : [next]), ...rest.filter((d) => !d.guest)].slice(0, MAX_DEVICES);
        const guests = [...(guest ? [next] : []), ...rest.filter((d) => d.guest)].slice(0, MAX_GUEST_DEVICES);
        await this.setDevices([...mine, ...guests]);
      }
      return Response.json({ ok: true });
    }
    const device = list.find((d) => d.endpoint === body?.endpoint && d.owner === owner);
    if (url.pathname === "/push-off") {
      if (device) await this.setDevices(list.filter((d) => d !== device));
      return Response.json({ ok: true });
    }
    if (!device) return Response.json({ error: "perangkat ini belum terdaftar" }, { status: 404 });
    const status = await send(device, { title: "TES open posisi MC $120K", body: "Notifikasi VantaTrade sudah aktif di perangkat ini.", tag: "tes", at: Date.now() }, await this.vapid());
    if (status === 404 || status === 410) await this.setDevices(list.filter((d) => d !== device));
    return status < 300 ? Response.json({ ok: true }) : Response.json({ error: `layanan push menolak (HTTP ${status}). Matikan lalu aktifkan lagi.` }, { status: 409 });
  }

  private async view() {
    const s = await this.load(), md = await this.model(), now = Date.now(), running = await this.running();
    const bm = await this.bmodel();
    const open = s.open.map((p: Pos) => {
      const bangkit = p.lane === "bangkit";
      const x = p.hype ? { name: `Hype ${p.hype}`, tp: HYPE.tp, sl: HYPE.sl, trail: 0 } : bangkit ? { name: EXIT_NAME, tp: BANGKIT.tp, sl: BANGKIT.sl, trail: 0 } : EXITS[p.primary], ret = posReturn(p), floor = lockFloor(p.guard, p.peak, p.liq, p.size, p.extra);
      return { lane: p.lane ?? "baru", mint: p.mint, symbol: p.symbol, openedAt: p.openedAt, entry: p.entry, last: p.last, lastAt: p.lastAt,
        entryMcap: p.entryMcap, lastMcap: p.lastMcap, entryFdv: p.entryFdv ?? null, lastFdv: p.lastFdv ?? null,
        entryMcapVerified: p.entryMcapVerified === true, lastMcapVerified: p.lastMcapVerified === true, entryMcapSource: p.entryMcapSource ?? null, lastMcapSource: p.lastMcapVerified === true ? p.lastMcapSource ?? null : null, liq: p.liq,
        size: p.size, score: p.p, plan: x.name, explore: p.explore, closing: !!p.closeReq, ret, pnl: ret * p.size, value: p.size * (1 + ret), change: p.last / p.entry - 1, peak: p.peak,
        guard: GUARDS[p.guard].name, weak: p.watch.wk, buy: p.watch.ratio ?? null, floor: floor === null ? null : p.entry * (1 + floor),
        why: p.why, slip: p.slip, stop: p.entry * (1 - (bangkit || p.hype ? x.sl : Math.min(x.sl, s.cfg.maxSl / 100))), target: p.entry * (1 + x.tp), trail: x.trail && p.peak >= x.tp ? p.entry * (1 + p.peak) * (1 - x.trail) : null };
    });
    const stats = statsFrom(s.tally, RULES.startUsd);
    // Koin yang sudah masuk Danger hanya tampil di tab itu.
    const flagged = new Set(s.danger.items.map((i) => i.mint)), safe = <T extends { mint: string }>(list: T[]) => list.filter((c) => !flagged.has(c.mint));
    return {
      type: "status", now, running, blocked: running ? riskBlock(s, now) : null, pauseUntil: s.pauseUntil,
      cash: s.cash, equity: equityOf(s), startUsd: RULES.startUsd, dayPnl: s.day === new Date(now).toISOString().slice(0, 10) ? s.dayPnl : 0, open, curve: thin(s.equity),
      // Riwayat lengkap diambil terpisah hanya saat berubah, supaya push tetap ringan.
      rev: `${s.brain.trades}:${s.closed[0]?.closedAt ?? 0}`,
      stats, readiness: readiness(stats), brain: s.brain, count: s.count,
      guards: GUARDS.map((g) => g.name), signals: SIGNALS, guardNow: GUARDS[pickGuard(s.cfg.guard, s.brain.guards)].name, guardAuto: s.cfg.guard === AUTO, agents: AGENTS, exits: EXITS.map((e) => e.name),
      scan: safe(s.scan), scanAt: s.scanAt, watching: Object.keys(s.watch).length, shadow: s.shadow.length,
      lanes: {
        exit: EXIT_NAME, need: BANGKIT.needSignals, unlocked: canUseCapital(s.bstat), stat: s.bstat, watching: Object.keys(s.bwatch).length, scan: safe(s.bscan),
        signals: s.signals.map((g) => ({ mint: g.mint, symbol: g.symbol, src: g.src, openedAt: g.openedAt, ret: posReturn(g as any), why: g.why })),
        done: s.signalsDone.slice(0, 15), brain: s.bbrain, agents: B_AGENTS, samples: s.bsamples ?? 0,
        model: { trained: bm.n, ready: ready(bm), all: bm.all, pick: bm.pick, policy: ready(bm) ? "soft_score_adjustment" : "shadow" },
      },
      project: {
        need: PROYEK.needSignals, stat: s.proj.stat, watching: Object.keys(s.proj.watch).length, scan: safe(s.proj.scan),
        signals: s.proj.signals.map((g) => ({ mint: g.mint, symbol: g.symbol, site: g.site, x: g.x, openedAt: g.openedAt, ret: posReturn(g as any), peak: g.peak, half: g.half !== undefined })),
        done: s.proj.done.slice(0, 15),
      },
      danger: s.danger.items,
      hype: {
        list: Object.values(s.hype.cands).filter((c) => c.site || c.x).sort((a, b) => Number(!!b.ok) - Number(!!a.ok) || b.born - a.born).slice(0, 40)
          .map((c) => ({ mint: c.mint, symbol: c.symbol, mcap: c.mcap, peak: c.peak, site: c.site, x: c.x, status: c.status })),
        log: s.hype.log,
      },
      xlist: safe(xList(s.xs)),
      burst: ((b) => ({ n: b.n, wins: b.wins, sum: b.sum, need: BURST.need, list: safe([...b.open.map((g) => ({ ...g, open: true })), ...b.done]) }))(s.burst ?? newBurst()),
      src: { ...s.bsrc, ...s.src },
      intel: ((v) => ({ ...v, rows: safe(v.rows) }))(intelView(s.intel ?? {})),
      sniper: await this.sniper().then((n) => ({ ...n, balance: balance(n), lock: this.liveLock() })),
      early: { open: s.early.open.length, stat: s.early.stat, done: s.early.done.slice(0, 15) },
      sourceStats: s.srcStats, funnel: s.funnel, sources: sourceStatus(),
      samples: s.samples ?? 0, model: { params: PARAMS, trained: md.n, ready: ready(md), all: md.all, pick: md.pick, policy: ready(md) ? "soft_score_adjustment" : "shadow" },
      learning: summarizePostmortems(s.closed),
      stream: { connected: this.stream.connected, lastMessage: this.stream.lastMessage },
      cfg: s.cfg, limits: LIMITS, review: s.review ?? "", log: s.log, lastTick: s.lastTick, errors: s.errors,
    };
  }

  /** Dorong status terbaru ke semua dashboard yang tersambung. Pesan keluar tidak dihitung kuota. */
  private async broadcast() {
    const sockets: any[] = this.ctx.getWebSockets?.() ?? [];
    if (!sockets.length) return;
    const msg = JSON.stringify(await this.view());
    for (const ws of sockets) try { ws.send(msg); } catch { /* klien sudah pergi */ }
  }

  private async openStream(req: Request, url: URL): Promise<Response> {
    const ticket = url.searchParams.get("ticket") ?? "", until = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    if (!until || until < Date.now()) return Response.json({ error: "tiket tidak berlaku" }, { status: 401 });
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Butuh WebSocket", { status: 426 });
    const first = JSON.stringify(await this.view());
    const Pair = (globalThis as any).WebSocketPair;
    const [client, server] = Object.values(new Pair()) as any[];
    this.ctx.acceptWebSocket(server);
    server.send(first);
    return new Response(null, { status: 101, webSocket: client } as any);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname === "/health") return await this.healthCheck();
      return await this.handleFetch(req);
    } catch (error) {
      console.error("[VantaTrade] Durable Object request failed", error);
      if (isQuotaError(error)) return quotaResponse();
      return Response.json({ error: "Durable Object gagal memproses permintaan." }, { status: 500 });
    }
  }

  private errorDetail(error: unknown) {
    const value = error instanceof Error ? error : new Error(String(error));
    // Detail diagnostik dibatasi panjangnya dan tidak pernah menyertakan stack atau state pengguna.
    const message = value.message.slice(0, 240).replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
    return { errorName: value.name || "Error", errorMessage: message };
  }

  private async healthCheck(): Promise<Response> {
    const reply = (h: { status: number; body: any }) => Response.json(h.body, { status: h.status, headers: { "cache-control": "no-store" } });
    if (this.health && this.health.until > Date.now()) return reply(this.health);
    let quota = false;
    const checks: Record<string, any> = {};
    let failedStep: string | undefined;
    const check = async (name: string, fn: () => Promise<unknown> | unknown) => {
      try { checks[name] = { ok: true }; return await fn(); }
      catch (error) {
        const detail = this.errorDetail(error);
        quota ||= isQuotaError(error);
        checks[name] = { ok: false, ...detail };
        failedStep ??= name;
        console.error(`[VantaTrade] health check failed at ${name}`, error);
        return undefined;
      }
    };

    const storage = await check("storage", () => {
      if (!this.ctx?.storage || typeof this.ctx.storage.get !== "function") throw new Error("Durable Object storage.get tidak tersedia");
      return this.ctx.storage;
    });
    let rawState: any = undefined;
    if (storage) rawState = await check("stateRead", () => this.ctx.storage.get("s"));
    if (checks.stateRead?.ok) {
      await check("stateUpgrade", () => upgrade(rawState));
    }
    await check("modelRead", async () => {
      if (!storage) throw new Error("storage tidak tersedia");
      await this.ctx.storage.get("mb");
      return this.ctx.storage.get("m");
    });
    // Bot yang seharusnya jalan tetapi tidak memindai beberapa menit dianggap gagal.
    if (checks.stateRead?.ok) await check("scanner", async () => {
      if (!(await this.running())) return true;
      const s = await this.load(), since = Math.max(s.lastScan ?? 0, s.startedAt ?? 0);
      // State dari versi sebelumnya belum punya keduanya: pakai waktu siklus terakhir.
      const last = since || s.lastTick;
      if (last && Date.now() - last > SCAN_STALE_MS) throw new Error(`bot berjalan tetapi tidak memindai selama ${Math.round((Date.now() - last) / 60_000)} menit`);
      return true;
    });

    let sql: any;
    await check("sqliteBinding", () => {
      sql = this.ctx?.storage?.sql;
      if (!sql || typeof sql.exec !== "function") throw new Error("SQLite API tidak tersedia pada storage Durable Object");
      return true;
    });
    let recorderReady = false;
    if (checks.sqliteBinding?.ok) recorderReady = await check("recorderSchema", () => {
      initRecorder(sql);
      return true;
    }) === true;

    // Status view menjalankan perhitungan yang sama dengan endpoint /status.
    if (checks.stateRead?.ok && checks.stateUpgrade?.ok && checks.modelRead?.ok) {
      await check("dashboardView", async () => {
        await this.view();
        return true;
      });
    }

    const ok = Object.values(checks).every((v: any) => v?.ok === true) && recorderReady;
    this.health = {
      until: Date.now() + HEALTH_CACHE_MS, status: ok ? 200 : 503,
      body: {
        ok, durableObject: true,
        sqliteAvailable: !!checks.sqliteBinding?.ok,
        recorderReady,
        recorderProblem: !recorderReady,
        recorderMetrics: getRecorderMetrics(),
        ...(quota ? { quota: { exceeded: true, resetAt: new Date(quotaResetAt()).toISOString() } } : {}),
        failedStep: failedStep ?? null,
        checks,
      },
    };
    return reply(this.health);
  }

  private async handleFetch(req: Request): Promise<Response> {
    const url = new URL(req.url), path = url.pathname;
    if (path === "/stream") return this.openStream(req, url);
    if (path === "/push" || path.startsWith("/push-")) return this.handlePush(req, url);
    if (path === "/ticket") {
      const now = Date.now();
      for (const [k, t] of this.tickets) if (t < now) this.tickets.delete(k);
      // Jangan menghapus tiket aktif milik pengguna lain saat antrean penuh.
      // Batas ini mencegah konsumsi memori tanpa membuat koneksi valid saling membatalkan.
      if (this.tickets.size >= 100) return Response.json({ error: "terlalu banyak tiket koneksi aktif; coba lagi sebentar" }, { status: 429 });
      const ticket = crypto.randomUUID();
      this.tickets.set(ticket, now + 30_000);
      return Response.json({ ticket });
    }
    if (path === "/export") {
      const recorder = this.ensureRecorder();
      if (!recorder) return Response.json({ error: "Perekam SQLite belum siap atau tidak tersedia.", code: "recorder" }, { status: 503 });
      return Response.json(exportPage(this.ctx.storage.sql, url.searchParams.get("after") ?? ""));
    }
    if (path === "/history") return Response.json((await this.load()).closed);
    if (path === "/signals") return Response.json((await this.load()).signalsDone);
    if (path === "/backup") return Response.json({ s: await this.load(), m: await this.model(), mb: await this.bmodel() });
    if (path === "/toggle") {
      const n = await this.sniper(), mode = url.searchParams.get("mode") as Mode, on = url.searchParams.get("on") === "1";
      if (!MODES.includes(mode)) return Response.json({ error: "mode tidak dikenal" }, { status: 400 });
      if (on && mode === "live" && this.liveLock()) return Response.json({ error: `Live terkunci: ${this.liveLock()}` }, { status: 409 });
      n.on[mode] = on; await this.saveSniper();
      if (on) { await this.setRunning(true); await this.setPanic(false); }
      if (sniperBusy(n)) await this.ctx.storage.setAlarm(Date.now() + 200);
    }
    if (path === "/sell") {
      const n = await this.sniper(), mode = url.searchParams.get("mode") as Mode;
      if (!MODES.includes(mode) || !n.slots[mode].pos) return Response.json({ error: "posisi tidak ditemukan" }, { status: 404 });
      n.close[mode] = true; await this.saveSniper(); await this.ctx.storage.setAlarm(Date.now() + 200);
    }
    if (path === "/reset-sim") {
      const n = await this.sniper();
      if (this.ticking || MODES.some((k) => n.slots[k].pos && !n.slots[k].pos!.live)) return Response.json({ error: "tutup posisi simulasi dulu" }, { status: 409 });
      for (const k of MODES) { delete n.slots[k].stat?.paper; n.slots[k].done = n.slots[k].done.filter((t) => t.live); }
      await this.saveSniper();
    }
    if (path === "/pause" || path === "/panic") {
      const n = await this.sniper();
      n.on = { paper: false, live: false };
      if (path === "/panic") for (const k of MODES) if (n.slots[k].pos || n.slots[k].pending) n.close[k] = true;
      await this.saveSniper();
    }
    if (path === "/ensure") {
      const s = await this.load();
      if (((await this.running()) || sniperBusy(await this.sniper()) || s.open.length + s.shadow.length + s.signals.length + s.proj.signals.length > 0) && !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 500);
      return Response.json({ ok: true });
    }
    if (path === "/reset") {
      const cur = await this.load();
      if (this.ticking) return Response.json({ error: "bot sedang memproses, coba lagi beberapa detik" }, { status: 409 });
      if (!this.ensureRecorder()) return Response.json({ error: "perekam data belum siap, reset dibatalkan" }, { status: 503 });
      // Semua pergantian dilakukan sebelum await supaya siklus lain tidak menyimpan data lama.
      const sql = this.ctx.storage.sql;
      sql.exec("DROP TABLE IF EXISTS pending"); sql.exec("DROP TABLE IF EXISTS samples"); initRecorder(sql);
      // Statistik bayangan kembali nol, jadi izin modal Kebangkitan ikut dicabut.
      const next = { ...fresh(), cfg: { ...cur.cfg, bangkitModal: 0 } };
      this.mem = next; this.md = newModel(); this.bmd = newModel(); this.modelSavedN = 0;
      resetLanes(); resetMomentum(); resetEarly(); resetX(); resetHype();
      await this.setRunning(false); await this.setPanic(false);
      await this.save(next); await this.saveModels();
    }
    if (path === "/restore") {
      const d: any = await req.json().catch(() => null), cur = await this.load();
      if ((await this.running()) || cur.open.length) return Response.json({ error: "jeda bot dan tutup semua posisi dulu" }, { status: 409 });
      if (this.ticking) return Response.json({ error: "bot sedang memproses, coba lagi beberapa detik" }, { status: 409 });
      if (!validBackup(d)) return Response.json({ error: "file backup tidak valid" }, { status: 400 });
      const next = upgrade(d.s);
      try { next.cfg = mergeSettings(next.cfg); } catch { next.cfg = fresh().cfg; }
      if (!canUseCapital(next.bstat)) next.cfg.bangkitModal = 0;
      next.counted = false; // tabel sampel tidak ikut cadangan: hitung ulang
      // Cadangan v2.2 tidak punya model Kebangkitan: mulai dari kosong.
      this.mem = next; this.md = upgradeModel(d.m); this.bmd = upgradeModel(d.mb); this.modelSavedN = 0;
      resetLanes();
      await this.save(next); await this.saveModels();
    }
    if (path === "/start") {
      const s = await this.load();
      s.startedAt = Date.now(); await this.save(s); this.health = undefined;
      await this.setRunning(true); await this.setPanic(false); await this.ctx.storage.setAlarm(Date.now() + 200);
    }
    if (path === "/pause") await this.setRunning(false);
    if (path === "/panic") { await this.setRunning(false); await this.setPanic(true); await this.ctx.storage.setAlarm(Date.now() + 200); }
    if (path === "/close") {
      const s = await this.load(), p = s.open.find((x) => x.mint === url.searchParams.get("mint"));
      if (!p) return Response.json({ error: "posisi tidak ditemukan" }, { status: 404 });
      p.closeReq = true; await this.save(s); await this.ctx.storage.setAlarm(Date.now() + 200);
    }
    if (path === "/watch") {
      const s = await this.load(), mint = url.searchParams.get("mint") ?? "";
      if (!isMint(mint)) return Response.json({ error: "alamat koin (CA) tidak valid" }, { status: 400 });
      delete s.rej[mint];
      s.seen = s.seen.filter((m) => m !== mint);
      s.watch[mint] = Date.now(); s.src[mint] = "manual";
      await this.save(s);
    }
    if (path === "/settings") {
      const s = await this.load();
      let next;
      try { next = mergeSettings(await req.json(), s.cfg); }
      catch (e) { return Response.json({ error: e instanceof Error ? e.message : "pengaturan tidak valid" }, { status: 400 }); }
      if (next.bangkitModal === 1 && s.cfg.bangkitModal !== 1 && !canUseCapital(s.bstat))
        return Response.json({ error: `modal Kebangkitan masih terkunci: butuh ${BANGKIT.needSignals} sinyal bayangan dengan hasil bersih rata-rata positif (sekarang ${s.bstat.n})` }, { status: 400 });
      s.cfg = next;
      await this.save(s);
    }
    if (path !== "/status") await this.broadcast();
    return Response.json(await this.view());
  }

  /** Alarm tidak boleh melempar: bila penyimpanan gagal, coba lagi dengan jeda agar rantai tidak putus. */
  async alarm(): Promise<void> {
    try { await this.cycle(); }
    catch (error) {
      console.error("[VantaTrade] alarm failed", error);
      try { await this.ctx.storage.setAlarm(Date.now() + (isQuotaError(error) ? RETRY_QUOTA_MS : RETRY_ERROR_MS)); }
      catch (e) { console.error("[VantaTrade] gagal menjadwalkan ulang; cron akan mencoba lagi", e); }
    }
  }

  private async cycle(): Promise<void> {
    const s = await this.load();
    const recorder = this.ensureRecorder();
    if (this.ctx?.storage?.sql && !recorder) addErrors(s, ["perekam data SQLite gagal diinisialisasi; pemindaian tetap berjalan tanpa perekaman"], Date.now());
    // Saat dijeda, posisi yang masih terbuka tetap dipantau sampai keluar.
    const snipe = await this.sniper();
    const busy = async () => sniperBusy(snipe) || (await this.running()) || s.open.length + s.shadow.length + s.signals.length + s.proj.signals.length > 0;
    // Dijeda dan tinggal sinyal bayangan: cukup ukur harganya, tanpa memindai.
    const idle = async () => !(await this.running()) && !(s.open.length + s.shadow.length);
    if (!(await busy())) { this.stream.close(); await this.setPanic(false); await this.save(s); await this.broadcast(); return; }
    this.ticking = true;
    // State lama belum punya waktu mulai: tanpa ini health tidak bisa menilai pemindaian yang macet sejak deploy.
    if (await this.running()) s.startedAt ??= Date.now();
    try {
      const failed: string[] = [];
      try { await this.stream.connect(); } catch (e) { failed.push(String(e)); }
      const model = await this.model(), bmodel = await this.bmodel(), panic = await this.panic();
      const fast = s.open.length > 0 && Date.now() - (s.lastFull ?? 0) < SCAN_TICK_MS - 500;
      const changed = await tick(s, () => this.running(), { noBuy: this.env.DINI !== "false", env: this.env, sql: recorder ? this.ctx.storage.sql : undefined, extra: fast ? [] : this.stream.drain(), model, bmodel, panic, fast, trackOnly: await idle(), nursery: () => this.stream.ripe(), births: () => this.stream.takeHype(), background: (job) => this.ctx.waitUntil?.(job), onTrades: (events) => this.notify(events) });
      const births = this.stream.takeBirths();
      if (s.cfg.laneAwal && await this.running()) await earlyTick(s.early, births, this.env, failed, Date.now());
      const before = JSON.stringify(snipe);
      for (const k of MODES) {
        const d = snipe.slots[k], live = k === "live", lock = live ? this.liveLock() : "";
        if (!snipe.on[k] && !d.pos && !d.pending) continue;
        if (lock && snipe.on.live) failed.push(`Live terkunci: ${lock}`);
        await diniTick(d, births, { env: this.env, errors: failed, live, fallback: !snipe.on.paper, paperOk: balance(snipe) >= DINI.usd,
          canOpen: snipe.on[k] && !lock, panic: !!snipe.close[k], save: () => this.saveSniper(),
          log: (text) => { s.log.unshift({ t: Date.now(), text: `[${k}] ${text}`, kind: "info" }); s.log.length = Math.min(s.log.length, 60); },
        }).catch((e) => failed.push(`${k}: ${String(e).slice(0, 160)}`));
        if (!d.pos && !d.pending) delete snipe.close[k];
      }
      if (JSON.stringify(snipe) !== before) await this.saveSniper();
      // Model cukup disimpan tiap 5 menit: hemat ribuan baris tulis per hari.
      if (model.n + bmodel.n !== this.modelSavedN && Date.now() - this.modelSavedAt >= 300_000) { await this.saveModels(); this.modelSavedAt = Date.now(); this.modelSavedN = model.n + bmodel.n; }
      if (panic && !s.open.length) await this.setPanic(false);
      if (failed.length) addErrors(s, failed, Date.now());
      if (changed || panic || Date.now() - this.savedAt >= SAVE_EVERY_MS) await this.save(s);
    } catch (e) {
      // Jangan lempar ulang: alarm berikutnya tetap dijadwalkan dan kesalahan tampil di dashboard.
      addErrors(s, [`siklus gagal: ${String(e)}`], Date.now());
    } finally {
      this.ticking = false;
      if (await busy()) await this.ctx.storage.setAlarm(Date.now() + (s.open.length || sniperBusy(snipe) ? PRICE_TICK_MS : (await idle()) ? TRACK_TICK_MS : SCAN_TICK_MS));
      else { this.stream.close(); await this.save(s); }
      await this.broadcast();
    }
  }

  async webSocketMessage() { /* "ping" dijawab otomatis; pesan lain diabaikan */ }
  async webSocketClose(ws: any) { try { ws.close(1000, "selesai"); } catch { /* sudah tertutup */ } }
  async webSocketError() { /* koneksi klien putus; tidak ada yang perlu dibersihkan */ }
}
