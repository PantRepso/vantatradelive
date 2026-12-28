import type { Market } from "./brain";

/** Snapshot ringkas yang sengaja hanya menyimpan metrik yang tersedia dari sumber pasar. */
export interface MarketSnapshot {
  at: number;
  price: number;
  liq: number;
  liqSrc?: string;
  mcap: number;
  fdv?: number;
  mcapSource?: string;
  buys: number;
  sells: number;
  vol5: number;
  chg5: number;
  buyVol5?: number;
  sellVol5?: number;
}

export interface PostmortemCause {
  code: string;
  title: string;
  evidence: string;
  confidence: "rendah" | "sedang";
}

export interface PostmortemReport {
  version: 1;
  analyzedAt: number;
  summary: string;
  mfe: number;
  mae: number;
  capture: number | null;
  snapshots: number;
  causes: PostmortemCause[];
}

export function snapshotOf(m: Market, at: number): MarketSnapshot {
  return {
    at, price: m.price, liq: m.liq, ...(m.liqSrc ? { liqSrc: m.liqSrc } : {}), mcap: m.mcap, ...(m.fdv && m.fdv > 0 ? { fdv: m.fdv } : {}),
    ...(m.mcapSource ? { mcapSource: m.mcapSource } : {}), buys: m.buys, sells: m.sells,
    vol5: m.vol5, chg5: m.chg5,
    ...(Number.isFinite(m.buyVol5) ? { buyVol5: m.buyVol5 } : {}),
    ...(Number.isFinite(m.sellVol5) ? { sellVol5: m.sellVol5 } : {}),
  };
}

const ratio = (s: MarketSnapshot) => s.buys + s.sells > 0 ? s.buys / (s.buys + s.sells) : null;
const volumeBuyShare = (s: MarketSnapshot) => {
  const total = (s.buyVol5 ?? 0) + (s.sellVol5 ?? 0);
  return total > 0 ? (s.buyVol5 ?? 0) / total : null;
};
const pct = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;

/** Diagnosis adalah indikasi berbasis data, bukan klaim sebab-akibat yang tidak terbukti. */
export function analyzeTrade(input: {
  ret: number;
  mfe: number;
  mae: number;
  entry?: MarketSnapshot;
  snapshots?: MarketSnapshot[];
  now?: number;
}): PostmortemReport {
  const snapshots = (input.snapshots ?? []).filter((s) => Number.isFinite(s.at) && s.price > 0).sort((a, b) => a.at - b.at);
  const entry = input.entry;
  const start = entry ?? snapshots[0];
  const last = snapshots[snapshots.length - 1];
  const causes: PostmortemCause[] = [];
  const add = (code: string, title: string, evidence: string, confidence: "rendah" | "sedang" = "rendah") => {
    if (!causes.some((c) => c.code === code)) causes.push({ code, title, evidence, confidence });
  };

  if (start) {
    const startBuy = ratio(start), lastBuy = last ? ratio(last) : null;
    const startShare = volumeBuyShare(start), lastShare = last ? volumeBuyShare(last) : null;
    if (entry && startBuy !== null && startBuy < 0.45) {
      add("weak_buy_breadth", "Dominasi pembeli lemah saat entry", `Rasio transaksi beli saat entry ${(startBuy * 100).toFixed(0)}%; penjual lebih aktif.`, "sedang");
    }
    if (startBuy !== null && lastBuy !== null && snapshots.length >= 2 && startBuy - lastBuy >= 0.15) {
      add("buyer_fade", "Partisipasi pembeli melemah", `${entry ? "Rasio beli saat entry" : "Rasio beli pada awal pemantauan"} ${(startBuy * 100).toFixed(0)}% menjadi ${(lastBuy * 100).toFixed(0)}% pada snapshot terakhir.`, snapshots.length >= 3 ? "sedang" : "rendah");
    }
    if (startShare !== null && lastShare !== null && snapshots.length >= 2 && startShare - lastShare >= 0.15) {
      add("sell_volume_pressure", "Tekanan volume jual meningkat", `Porsi volume beli ${entry ? "saat entry" : "pada awal pemantauan"} ${(startShare * 100).toFixed(0)}% menjadi ${(lastShare * 100).toFixed(0)}%.`, snapshots.length >= 3 ? "sedang" : "rendah");
    }
    const minLiquidity = snapshots.filter((s) => s.liqSrc === start.liqSrc).map((s) => s.liq).filter((x) => x > 0);
    const minLiq = minLiquidity.length ? Math.min(...minLiquidity) : start.liq;
    if (start.liq > 0 && Number.isFinite(minLiq) && minLiq > 0 && minLiq / start.liq <= 0.75) {
      add("liquidity_drawdown", "Likuiditas turun selama posisi", `Likuiditas terendah yang terekam turun sekitar ${((1 - minLiq / start.liq) * 100).toFixed(0)}% dari ${entry ? "saat entry" : "awal pemantauan"}.`, "sedang");
    }
    if (entry && entry.chg5 >= 25) {
      add("fast_entry_momentum", "Entry saat kenaikan jangka pendek sudah cepat", `Perubahan harga 5 menit saat entry +${entry.chg5.toFixed(1)}%; ini bisa menandakan entry mengejar momentum, tetapi tidak cukup untuk membuktikan puncak lokal.`, "rendah");
    }
  }

  const capture = input.mfe > 0 && input.ret > 0 ? input.ret / input.mfe : null;
  if (input.ret > 0 && input.mfe >= 0.1 && capture !== null && capture < 0.5) {
    add("profit_giveback", "Sebagian besar potensi profit tidak terkunci", `MFE ${pct(input.mfe)}, hasil akhir ${pct(input.ret)}; sekitar ${(Math.max(0, capture) * 100).toFixed(0)}% dari puncak yang terekam berhasil diamankan.`, "sedang");
  }
  if (input.ret < 0 && input.mfe >= 0.1) {
    add("runup_reversed_to_loss", "Posisi sempat naik lalu berbalik menjadi rugi", `MFE sempat ${pct(input.mfe)}, tetapi hasil akhir ${pct(input.ret)}; ini lebih mengarah ke evaluasi exit/penjaga profit daripada menyalahkan entry saja.`, "sedang");
  }
  if (input.ret < 0 && input.mfe < 0.02) {
    add("no_favorable_move", "Posisi hampir tidak pernah bergerak menguntungkan", `MFE hanya ${pct(input.mfe)} sebelum posisi ditutup rugi.`, "sedang");
  }
  if (input.mae <= -0.2) {
    add("deep_adverse_move", "Tekanan berlawanan sempat sangat dalam", `MAE mencapai ${pct(input.mae)} dari harga entry.`, "sedang");
  }
  if (!causes.length) {
    add("insufficient_evidence", "Belum ada penyebab spesifik yang terverifikasi", `Tersedia ${snapshots.length} snapshot; data flow beli/jual atau perubahan likuiditas mungkin tidak tersedia dari sumber harga.`, "rendah");
  }

  const outcome = input.ret >= 0 ? "profit" : "rugi";
  return {
    version: 1, analyzedAt: input.now ?? Date.now(), mfe: input.mfe, mae: input.mae, capture,
    snapshots: snapshots.length,
    summary: `${outcome}; ${causes[0]?.title.toLowerCase() ?? "tanpa indikasi"}`,
    causes: causes.slice(0, 5),
  };
}

export function summarizePostmortems(trades: any[]) {
  const analyzed = trades.filter((t) => t?.postmortem?.version === 1);
  const avg = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const patterns = new Map<string, { code: string; title: string; n: number; losses: number; sum: number; confidence: "rendah" | "sedang" }>();
  for (const t of analyzed) for (const c of t.postmortem.causes ?? []) {
    if (c.code === "insufficient_evidence") continue;
    const p = patterns.get(c.code) ?? { code: c.code, title: c.title, n: 0, losses: 0, sum: 0, confidence: c.confidence };
    p.n++; if (t.ret < 0) p.losses++; p.sum += t.ret;
    if (c.confidence === "sedang") p.confidence = "sedang";
    patterns.set(c.code, p);
  }
  return {
    analyzed: analyzed.length,
    wins: analyzed.filter((t) => t.ret > 0).length,
    losses: analyzed.filter((t) => t.ret <= 0).length,
    avgMfe: avg(analyzed.map((t) => Number(t.postmortem.mfe)).filter(Number.isFinite)),
    avgMae: avg(analyzed.map((t) => Number(t.postmortem.mae)).filter(Number.isFinite)),
    patterns: [...patterns.values()].map((p) => ({ ...p, avgRet: p.sum / p.n })).sort((a, b) => b.n - a.n).slice(0, 8),
  };
}
