// Perekam data latih: catat token yang lewat, lalu ukur hasilnya 5, 15, dan 60 menit kemudian.
// Query dibatasi dengan indeks/rentang waktu agar tidak memindai seluruh tabel setiap siklus.
import type { Market } from "./brain";
import { BANGKIT, type Lane } from "./lanes";

// Sampel jalur Kebangkitan memakai awalan "~" pada kunci: token yang sama bisa punya sampel di dua jalur,
// dan karena "~" berada di atas semua huruf base58, tiap jalur menempati rentang primary key sendiri.
const PREFIX = "~";
export const keyOf = (mint: string, lane: Lane) => (lane === "bangkit" ? PREFIX + mint : mint);
export const mintOf = (key: string) => (key.startsWith(PREFIX) ? key.slice(1) : key);
// Titik periksa jalur Kebangkitan (menit). Hanya yang menyentuh TP/SL atau titik akhir yang ditulis.
export const B_CHECKS = [5, 15, 30, 60, 90, 120, 180, BANGKIT.maxHoldMin];
const B_WINDOW = 3, B_LATE = BANGKIT.maxHoldMin + 10;

const MIN = 60_000;
export const LANE_CAP = 10_000; // jendela bergulir per jalur (total 20.000)

/** Jeda minimum antar putaran perekaman. */
export const RECORD_EVERY_MS = 30_000;

const metrics = { queries: 0, failedQueries: 0, rowsRead: 0, rowsWritten: 0 };

function recordCursor(cursor: any) {
  metrics.rowsRead += Number(cursor?.rowsRead ?? 0);
  metrics.rowsWritten += Number(cursor?.rowsWritten ?? 0);
}

function write(sql: any, query: string, ...args: any[]) {
  metrics.queries++;
  try {
    const cursor = sql.exec(query, ...args);
    recordCursor(cursor);
    return cursor;
  } catch (error) {
    metrics.failedQueries++;
    throw error;
  }
}

export function getRecorderMetrics() {
  return { ...metrics };
}

export function initRecorder(sql: any) {
  write(sql, "CREATE TABLE IF NOT EXISTS pending(mint TEXT PRIMARY KEY, ts INTEGER, price REAL, f TEXT, r5 REAL, r15 REAL, feature_version INTEGER NOT NULL DEFAULT 3) WITHOUT ROWID");
  write(sql, "CREATE TABLE IF NOT EXISTS samples(mint TEXT PRIMARY KEY, ts INTEGER, f TEXT, r5 REAL, r15 REAL, r60 REAL, feature_version INTEGER NOT NULL DEFAULT 3) WITHOUT ROWID");

  // Tabel versi lama belum punya kolom jalur: baris lama otomatis menjadi "baru".
  for (const table of ["pending", "samples"]) {
    // Lewat sql.exec langsung: penolakan "sudah ada" itu normal dan tidak boleh tercatat sebagai query gagal.
    try { sql.exec(`ALTER TABLE ${table} ADD COLUMN lane TEXT NOT NULL DEFAULT 'baru'`); }
    catch (error) { if (!/duplicate column/i.test(String(error))) throw error; }
    // Baris dari skema lama diberi versi 1; sampel baru memakai versi 3 dengan semantik MC yang benar.
    try { sql.exec(`ALTER TABLE ${table} ADD COLUMN feature_version INTEGER NOT NULL DEFAULT 1`); }
    catch (error) { if (!/duplicate column/i.test(String(error))) throw error; }
  }
  // Pending lama dibiarkan sebagai arsip sampai mint yang sama direkam ulang; semua query training mengecualikannya.

  // Index parsial membuat pencarian label 5/15 menit membaca rentang kecil,
  // bukan memindai seluruh isi tabel pending di setiap siklus.
  write(sql, "CREATE INDEX IF NOT EXISTS pending_r5_ts_idx ON pending(ts) WHERE r5 IS NULL");
  write(sql, "CREATE INDEX IF NOT EXISTS pending_r15_ts_idx ON pending(ts) WHERE r15 IS NULL");
  write(sql, "CREATE INDEX IF NOT EXISTS pending_ts_idx ON pending(ts)");
}

function readRows(sql: any, query: string, ...args: any[]): any[] {
  metrics.queries++;
  try {
    const cursor = sql.exec(query, ...args);
    const rows = cursor.toArray();
    recordCursor(cursor);
    // Fallback hanya untuk mock/test adapter yang belum menyediakan rowsRead.
    if (typeof cursor?.rowsRead !== "number") metrics.rowsRead += rows.length;
    return rows;
  } catch (error) {
    metrics.failedQueries++;
    throw error;
  }
}

/**
 * Ambil hanya baris yang memasuki jendela label. Tiga rentang waktu terpisah
 * memungkinkan SQLite menggunakan indeks pending_ts_idx / indeks parsial.
 * LIMIT 250 jauh di atas laju normal (1 sampel/30 detik) dan mencegah satu
 * batch lama membebani satu invocation.
 */
export function duePending(sql: any, now: number): any[] {
  const rows = new Map<string, any>();
  const add = (batch: any[]) => {
    for (const row of batch) rows.set(row.mint, row);
  };

  add(readRows(sql,
    "SELECT mint, ts, price, f, r5, r15, lane FROM pending WHERE feature_version=3 AND lane='baru' AND r5 IS NULL AND ts > ? AND ts <= ? ORDER BY ts LIMIT 250",
    now - 8 * MIN, now - 5 * MIN));

  add(readRows(sql,
    "SELECT mint, ts, price, f, r5, r15, lane FROM pending WHERE feature_version=3 AND lane='baru' AND r15 IS NULL AND ts > ? AND ts <= ? ORDER BY ts LIMIT 250",
    now - 20 * MIN, now - 15 * MIN));

  // Sampel final pada umur 60–70 menit.
  add(readRows(sql,
    "SELECT mint, ts, price, f, r5, r15, lane FROM pending WHERE feature_version=3 AND lane='baru' AND ts > ? AND ts <= ? ORDER BY ts LIMIT 250",
    now - 70 * MIN, now - 60 * MIN));

  // Data yang sudah lewat 70 menit dibuang bertahap; tidak perlu dibaca massal.
  add(readRows(sql,
    "SELECT mint, ts, price, f, r5, r15, lane FROM pending WHERE feature_version=3 AND lane='baru' AND ts <= ? ORDER BY ts LIMIT 250",
    now - 70 * MIN));

  for (const at of B_CHECKS) add(readRows(sql,
    "SELECT mint, ts, price, f, lane FROM pending WHERE feature_version=3 AND ts > ? AND ts <= ? AND lane='bangkit' LIMIT 100",
    now - (at + B_WINDOW) * MIN, now - at * MIN));
  add(readRows(sql, "SELECT mint, ts, price, f, lane FROM pending WHERE feature_version=3 AND ts <= ? AND lane='bangkit' LIMIT 100", now - B_LATE * MIN));

  return [...rows.values()];
}

const INSERT_SAMPLE = "INSERT OR IGNORE INTO samples(mint,ts,f,r5,r15,r60,lane,feature_version) VALUES(?,?,?,?,?,?,?,3)";

/** Mengembalikan sampel yang selesai. Data yang terlambat dibuang agar label tidak salah. */
export function labelPending(sql: any, rows: any[], map: Map<string, Market>, ok: Set<string>, now: number) {
  const done: { f: any; ret: number; lane: Lane }[] = [];
  for (const r of rows) {
    const lane: Lane = r.lane === "bangkit" ? "bangkit" : "baru";
    const age = now - r.ts, mint = mintOf(r.mint), m = map.get(mint);
    if (age > (lane === "bangkit" ? B_LATE : 70) * MIN) { write(sql, "DELETE FROM pending WHERE mint=?", r.mint); continue; }
    if (!m && !ok.has(mint)) continue;
    const ret = m && m.price > 0 ? m.price / r.price - 1 : -1;
    if (lane === "bangkit") {
      // Horizon = waktu tahan (240 menit), berhenti lebih awal bila TP/SL sudah tersentuh.
      const hit = ret >= BANGKIT.tp || ret <= -BANGKIT.sl;
      if (!hit && age < BANGKIT.maxHoldMin * MIN) continue;
      write(sql, INSERT_SAMPLE, r.mint, r.ts, r.f, null, null, ret, lane);
      write(sql, "DELETE FROM pending WHERE mint=?", r.mint);
      done.push({ f: JSON.parse(r.f), ret: Math.min(ret, BANGKIT.tp), lane });
    } else if (age >= 60 * MIN) {
      write(sql, INSERT_SAMPLE, r.mint, r.ts, r.f, r.r5, r.r15, ret, lane);
      write(sql, "DELETE FROM pending WHERE mint=?", r.mint);
      // Label mengikuti cara bot keluar: TP +30% atau SL -15% yang lebih dulu terlihat di menit 5, 15, 60.
      const hit = [r.r5, r.r15, ret].find((x) => x !== null && x !== undefined && (x >= 0.3 || x <= -0.15));
      done.push({ f: JSON.parse(r.f), ret: hit === undefined ? ret : Math.min(hit, 0.3), lane });
    } else if (age >= 15 * MIN) write(sql, "UPDATE pending SET r15=? WHERE mint=?", ret, r.mint);
    else if (age >= 5 * MIN) write(sql, "UPDATE pending SET r5=? WHERE mint=?", ret, r.mint);
  }
  return done;
}

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** Sampel acak dalam rentang kunci satu jalur (lewat primary key, tanpa memindai tabel). */
function victims(sql: any, lane: Lane, count: number): string[] {
  const low = lane === "bangkit" ? PREFIX : "", high = lane === "bangkit" ? PREFIX + PREFIX : PREFIX;
  const at = low + ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  const pick = (from: string) => readRows(sql, "SELECT mint FROM samples WHERE feature_version=3 AND mint >= ? AND mint < ? ORDER BY mint LIMIT ?", from, high, count);
  let rows = pick(at);
  if (!rows.length) rows = pick(low); // titik acak melewati kunci terakhir: kembali ke awal rentang
  return rows.map((r) => r.mint);
}

/**
 * Cek semua kandidat dengan satu query berparameter, bukan satu query per mint.
 * Mengembalikan jumlah sampel lama yang dibuang karena jalur itu penuh.
 */
export function sampleNew(sql: any, markets: Market[], total: number, now: number, lane: Lane = "baru"): number {
  const candidates = [...new Map(markets
    .filter((m) => m && m.price > 0 && m.mcap > 0 && !!m.mcapSource)
    .map((m) => [keyOf(m.mint, lane), m])).entries()];
  if (!candidates.length) return 0;

  // Durable Object SQLite membatasi 100 parameter per query, sedangkan kandidat bisa sampai 150.
  const existing = new Set<string>();
  for (let i = 0; i < candidates.length; i += 90) {
    const keys = candidates.slice(i, i + 90).map(([k]) => k);
    const marks = keys.map(() => "?").join(",");
    // Dua lookup primary key terpisah: jauh lebih sedikit baris terbaca daripada CTE + UNION.
    for (const table of ["pending", "samples"])
      for (const row of readRows(sql, `SELECT mint FROM ${table} WHERE feature_version=3 AND mint IN (${marks})`, ...keys)) existing.add(row.mint);
  }

  const next = candidates.find(([k]) => !existing.has(k));
  if (!next) return 0;
  const [key, m] = next;
  const { mint, symbol, pool, site, x, ...f } = m;
  // Penuh: buang satu sampel acak. Kelebihan dari versi lama (20.000 satu jalur) dikikis dua per putaran.
  const gone = total >= LANE_CAP ? victims(sql, lane, total > LANE_CAP ? 2 : 1) : [];
  for (const old of gone) write(sql, "DELETE FROM samples WHERE mint=?", old);
  // Ganti baris legacy untuk mint yang sama; legacy tidak pernah boleh mengunci sampel versi baru.
  write(sql, "DELETE FROM pending WHERE mint=? AND feature_version<3", key);
  write(sql, "DELETE FROM samples WHERE mint=? AND feature_version<3", key);
  write(sql, "INSERT INTO pending(mint,ts,price,f,lane,feature_version) VALUES(?,?,?,?,?,3)", key, now, m.price, JSON.stringify(f), lane);
  return gone.length;
}

/** Jumlah sampel sebenarnya per jalur. Dipanggil sekali (setelah migrasi atau pemulihan), bukan tiap siklus. */
export function countSamples(sql: any): Record<Lane, number> {
  const out: Record<Lane, number> = { baru: 0, bangkit: 0 };
  for (const r of readRows(sql, "SELECT lane, COUNT(*) AS c FROM samples WHERE feature_version=3 GROUP BY lane")) out[r.lane === "bangkit" ? "bangkit" : "baru"] += Number(r.c) || 0;
  return out;
}

/** Halaman data latih memakai primary key dan batas halaman agar ekspor tidak membaca seluruh tabel. */
export const exportPage = (sql: any, after: string) =>
  readRows(sql, "SELECT * FROM samples WHERE mint>? ORDER BY mint LIMIT 1000", after)
    .map((r) => ({ ...r, key: r.mint, mint: mintOf(r.mint) }));
