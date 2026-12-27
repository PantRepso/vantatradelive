// Durable Object: dua jalur terpisah (paper dan live) dengan aturan yang sama.
import { diniTick, newDini, DINI, type Dini } from "./dini";
import { Launches, type Birth } from "./chain";
import { walletAddress } from "./wallet";

type Mode = "paper" | "live";
const MODES: Mode[] = ["paper", "live"];
interface State { on: Record<Mode, boolean>; close: Partial<Record<Mode, boolean>>; paperStart: number; log: { t: number; text: string }[]; errors: string[] }

export class TraderBot {
  private feed = new Launches();
  private mem?: { s: State; d: Record<Mode, Dini> };
  private ticking = false;
  constructor(private ctx: any, private env: any = {}) {}

  private async load(): Promise<{ s: State; d: Record<Mode, Dini> }> {
    if (this.mem) return this.mem;
    const st = this.ctx.storage, old: Dini | undefined = await st.get("dini");
    // Posisi live dari versi lama tetap dipantau.
    const carry = old?.pos?.live || old?.pending ? old : undefined;
    return (this.mem = {
      s: (await st.get("v3")) ?? { on: { paper: false, live: false }, close: {}, paperStart: 100, log: [], errors: [] },
      d: { paper: (await st.get("paper")) ?? newDini(), live: (await st.get("live")) ?? carry ?? newDini() },
    });
  }
  private async save() { const m = await this.load(); await this.ctx.storage.put({ v3: m.s, paper: m.d.paper, live: m.d.live }); }

  private liveLock(): string {
    if (this.env.LIVE_TRADING !== "true") return "Set variabel LIVE_TRADING=true di Cloudflare";
    try { walletAddress(this.env); return ""; } catch { return "Secret SOLANA_PRIVATE_KEY belum diisi atau salah"; }
  }
  private paperBalance(d: Record<Mode, Dini>, start: number) {
    return MODES.reduce((n, m) => n + (d[m].stat?.paper?.pnl ?? 0) - (d[m].pos && !d[m].pos!.live ? DINI.usd : 0), start);
  }
  private busy(m: { s: State; d: Record<Mode, Dini> }) {
    return MODES.some((k) => m.s.on[k] || m.d[k].pos || m.d[k].pending);
  }

  private async view() {
    const { s, d } = await this.load(), lock = this.liveLock();
    let wallet = "";
    try { wallet = walletAddress(this.env); } catch { /* belum diisi */ }
    return { on: s.on, lock, wallet, feed: this.feed.connected, balance: this.paperBalance(d, s.paperStart), start: s.paperStart, slots: d, log: s.log, errors: s.errors };
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url), m = await this.load(), mode = url.searchParams.get("mode") as Mode;
    const bad = (error: string, status = 400) => Response.json({ error }, { status });
    if (url.pathname === "/toggle") {
      const on = url.searchParams.get("on") === "1";
      if (!MODES.includes(mode)) return bad("mode tidak dikenal");
      if (on && mode === "live" && this.liveLock()) return bad(this.liveLock(), 409);
      m.s.on[mode] = on;
      await this.save();
    }
    if (url.pathname === "/close") {
      if (!MODES.includes(mode) || !m.d[mode].pos) return bad("posisi tidak ditemukan", 404);
      m.s.close[mode] = true;
      await this.save();
    }
    if (url.pathname === "/reset-paper") {
      if (this.ticking || MODES.some((k) => m.d[k].pos && !m.d[k].pos!.live)) return bad("tutup posisi paper dulu", 409);
      for (const k of MODES) { delete m.d[k].stat?.paper; m.d[k].done = m.d[k].done.filter((t) => t.live); }
      await this.save();
    }
    if (url.pathname !== "/status" && this.busy(m)) await this.ctx.storage.setAlarm(Date.now() + 200);
    if (url.pathname === "/ensure" && this.busy(m) && !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 500);
    return Response.json(await this.view());
  }

  async alarm(): Promise<void> {
    const m = await this.load(), { s, d } = m;
    this.ticking = true;
    const before = JSON.stringify(m), errors: string[] = [];
    try {
      let births: Birth[] = [];
      if (MODES.some((k) => s.on[k])) {
        try { await this.feed.connect(); } catch (e) { errors.push(String(e)); }
        births = this.feed.take();
      }
      for (const k of MODES) {
        if (!s.on[k] && !d[k].pos && !d[k].pending) continue;
        const live = k === "live", lock = live ? this.liveLock() : "";
        if (lock && s.on.live) errors.push(lock);
        await diniTick(d[k], births, {
          env: this.env, errors, live, fallback: !s.on.paper, paperOk: this.paperBalance(d, s.paperStart) >= DINI.usd,
          canOpen: s.on[k] && !lock, panic: !!s.close[k], save: () => this.save(),
          log: (text) => { s.log.unshift({ t: Date.now(), text: `[${k}] ${text}` }); s.log.length = Math.min(s.log.length, 60); },
        }).catch((e) => errors.push(`${k}: ${String(e).slice(0, 160)}`));
        if (!d[k].pos && !d[k].pending) delete s.close[k];
      }
      if (errors.length) s.errors = [...new Set([...errors, ...s.errors])].slice(0, 8);
      if (JSON.stringify(m) !== before) await this.save();
    } finally {
      this.ticking = false;
      if (this.busy(m)) await this.ctx.storage.setAlarm(Date.now() + 3000);
      else this.feed.close();
    }
  }
}
