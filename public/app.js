// Dashboard VantaTrade. Semua teks dari luar (nama token dll.) ditulis lewat textContent, tidak pernah sebagai HTML.
"use strict";
const $ = (id) => document.getElementById(id);
const SVG = "http://www.w3.org/2000/svg";
const store = {
  get: (k) => { try { return sessionStorage.getItem(k) || ""; } catch { return ""; } },
  set: (k, v) => { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch { /* diblokir */ } },
};
let pw = store.get("pw"), data = null, history = [], historyRev = "", socket = null, retry = 0, lastRecv = 0, lastSeen = 0, lastLog = null, session = 0;

/* ---------- format ---------- */
const money = (x, d = 2) => "$" + Number(x || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (x) => (x > 0.00001 ? "+" : x < -0.00001 ? "−" : "") + money(Math.abs(x));
const pct = (x, d = 1) => (x * 100).toFixed(d) + "%";
const signPct = (x, d = 1) => (x > 0 ? "+" : x < 0 ? "−" : "") + pct(Math.abs(x), d);
const tone = (x) => (x > 0.00001 ? "up" : x < -0.00001 ? "down" : "");
const price = (x) => (x > 0 ? "$" + new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4, maximumFractionDigits: 14 }).format(x) : "—");
const compact = (x) => (x > 0 ? "$" + new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(x) : "—");
const duration = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + " dtk" : s < 3600 ? Math.floor(s / 60) + " mnt" : (s / 3600).toFixed(1) + " jam"; };
const clock = (t) => (t ? new Date(t).toLocaleTimeString(window.LOCALE, { hour12: false }) : "");
const stamp = (t) => new Date(t).toLocaleString(window.LOCALE, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const pumpUrl = (m) => "https://pump.fun/coin/" + encodeURIComponent(m);
const dexUrl = (m) => "https://dexscreener.com/solana/" + encodeURIComponent(m);
// Ticker membuka situs tempat koin ditemukan. DexScreener belum tentu punya halaman untuk koin yang sangat baru.
function coinUrl(mint) {
  const src = String(data?.src?.[mint] ?? [...(data?.open || []), ...(data?.lanes?.signals || [])].find((p) => p.mint === mint)?.src ?? data?.intel?.rows.find((r) => r.mint === mint)?.src[0] ?? "");
  const id = encodeURIComponent(mint);
  if (src.startsWith("dexscreener")) return dexUrl(mint);
  if (src.startsWith("gecko")) return "https://www.geckoterminal.com/solana/tokens/" + id;
  if (src.startsWith("pump") || (!src.startsWith("jupiter") && mint.endsWith("pump"))) return "https://pump.fun/coin/" + id;
  return "https://jup.ag/tokens/" + id;
}
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const setText = (node, text, cls) => { if (node.textContent !== text) node.textContent = text; if (cls !== undefined && node.className !== cls) node.className = cls; };

// Tamu memakai penanda tetap sebagai pengganti kata sandi; server yang membatasi aksesnya.
const GUEST = "guest";
const isGuest = () => pw === GUEST;

/* ---------- server ---------- */
async function api(path, options = {}) {
  const res = await fetch("/api" + path, { ...options, headers: { ...(options.headers || {}), authorization: "Bearer " + pw } });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) { showLogin(body.error); throw new Error(body.error); }
  if (!res.ok) throw Object.assign(new Error(body.error || "Server menjawab HTTP " + res.status), { code: body.code });
  return body;
}
function problem(text) { $("msg").hidden = !text; $("msg").textContent = text || ""; }
function showLogin(error) {
  session++; pw = ""; store.set("pw", ""); data = null;
  if (socket) { socket.close(); socket = null; }
  $("app").hidden = true; $("logout").hidden = true; $("conn").hidden = true; $("login").hidden = false;
  $("login-msg").hidden = !error; $("login-msg").textContent = error || "";
}
function showApp() { document.body.classList.toggle("guest", isGuest()); $("login").hidden = true; $("app").hidden = false; $("logout").hidden = false; $("conn").hidden = false; }

// Saat server bermasalah, jeda pengambilan diperpanjang agar tidak memboroskan kuota permintaan.
let pollAfter = 0, failures = 0;
async function poll() {
  const mine = session;
  try {
    const d = await api("/status");
    if (mine !== session) return; // sudah keluar: jangan tampilkan dashboard lagi
    render(d); problem(""); failures = 0; pollAfter = 0;
  } catch (e) {
    if (mine !== session) return;
    pollAfter = Date.now() + (e.code === "quota" ? 300000 : Math.min(60000, 5000 * 2 ** failures++));
    if (pw) problem(e.code === "quota" ? e.message : "Tidak bisa mengambil data: " + e.message + " Periksa /api/health?deep=1 untuk diagnosis backend.");
  }
}

/** Aliran langsung: server mendorong data setiap selesai satu siklus. */
async function connect() {
  if (!pw || socket || document.hidden) return;
  const mine = session;
  try {
    const { ticket } = await api("/ticket", { method: "POST" });
    if (mine !== session || socket) return;
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/stream?ticket=${encodeURIComponent(ticket)}`);
    socket = ws;
    ws.onopen = () => { retry = 0; lastSeen = Date.now(); connection(); };
    ws.onmessage = (e) => { if (socket !== ws) return; lastSeen = Date.now(); if (e.data !== "pong") { try { render(JSON.parse(e.data)); problem(""); } catch (err) { console.error(err); } } };
    ws.onclose = () => { if (socket !== ws) return; socket = null; connection(); setTimeout(connect, Math.min(30000, 1000 * 2 ** retry++)); };
  } catch { if (mine === session && pw) setTimeout(connect, Math.min(30000, 1000 * 2 ** retry++)); }
}
function connection() {
  const live = socket && socket.readyState === 1;
  setText($("conn"), live ? "Langsung" : "Menyambung ulang", live ? "conn live" : "conn");
}
/** Putus tanpa memicu sambung ulang otomatis dari onclose. */
function disconnect() { const ws = socket; socket = null; if (ws) ws.close(); connection(); }
function begin() { showApp(); connection(); poll().then(connect); syncPush(); }

/* ---------- notifikasi push ---------- */
const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const currentSubscription = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;
const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sendJson = (path, value) => api(path, { method: "POST", body: JSON.stringify(value) });

function drawPush(on, text) {
  setText($("push-state"), text);
  $("push-on").hidden = !pushSupported || on; $("push-test").hidden = !on; $("push-off").hidden = !on;
}
const PUSH_ON = "Aktif di perangkat ini. Notifikasi tetap masuk walau tab ditutup.";
const PUSH_OFF = "Belum aktif di perangkat ini.";

async function subscribe() {
  // Bahasa ikut di alamat service worker supaya notifikasi memakai bahasa perangkat ini.
  await navigator.serviceWorker.register("/sw.js?lang=" + window.LANG);
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api("/push");
  let sub = await reg.pushManager.getSubscription();
  // Kunci server berubah (mis. penyimpanan direset): daftar ulang dengan kunci baru.
  if (sub && String(new Uint8Array(sub.options.applicationServerKey)) !== String(keyBytes(key))) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await sendJson("/push-on", sub);
}

/** Setelah login: perbarui pendaftaran bila perangkat ini memang sudah diaktifkan. */
async function syncPush() {
  if (!pushSupported) return drawPush(false, /iPhone|iPad/.test(navigator.userAgent)
    ? "Di iPhone/iPad: tambahkan dashboard ke Layar Utama (menu Bagikan), lalu buka dari ikon itu."
    : "Browser ini tidak mendukung notifikasi push.");
  try {
    if (Notification.permission === "denied") return drawPush(false, "Notifikasi diblokir. Izinkan lewat ikon gembok di bilah alamat, lalu muat ulang.");
    if (Notification.permission !== "granted" || !(await currentSubscription())) return drawPush(false, PUSH_OFF);
    await subscribe(); drawPush(true, PUSH_ON);
  } catch (e) { drawPush(false, "Gagal memeriksa notifikasi: " + e.message); }
}

$("push-on").onclick = async () => {
  try {
    // Izin harus diminta langsung dari ketukan pengguna.
    if ((await Notification.requestPermission()) !== "granted") return drawPush(false, "Izin notifikasi belum diberikan.");
    setText($("push-state"), "Mendaftarkan perangkat…");
    await subscribe(); drawPush(true, PUSH_ON);
  } catch (e) { drawPush(false, "Gagal mengaktifkan: " + e.message); }
};
$("push-off").onclick = async () => {
  try {
    const sub = await currentSubscription();
    if (sub) { await sendJson("/push-off", sub); await sub.unsubscribe(); }
    drawPush(false, PUSH_OFF);
  } catch (e) { drawPush(true, "Gagal mematikan: " + e.message); }
};
$("push-test").onclick = async () => {
  try {
    const sub = await currentSubscription();
    await sendJson("/push-test", sub);
    drawPush(true, "Tes terkirim. Notifikasi harus muncul dalam beberapa detik.");
  } catch (e) { drawPush(true, "Tes gagal: " + e.message); }
};

// Market cap terkecil di atas; yang belum diketahui di bawah.
const byMcap = (a, b) => (a.mcap > 0 ? a.mcap : Infinity) - (b.mcap > 0 ? b.mcap : Infinity) || 0;

/* ---------- tabel: baris dipakai ulang supaya tombol dan posisi gulir tidak meloncat ---------- */
function rows(table, items, key, cells, after) {
  const body = $(table).tBodies[0];
  const labels = [...$(table).tHead.rows[0].cells].map((c) => c.textContent);
  const old = new Map([...body.rows].map((r) => [r.dataset.key, r]));
  items.forEach((item, i) => {
    const k = key(item);
    let tr = old.get(k);
    if (!tr) { tr = body.insertRow(); tr.dataset.key = k; }
    old.delete(k);
    if (body.rows[i] !== tr) body.insertBefore(tr, body.rows[i] || null); // ikuti urutan data
    cells(item).forEach((c, j) => {
      const td = tr.cells[j] || tr.insertCell();
      td.dataset.label = labels[j];
      const sig = JSON.stringify([c.text, c.sub, c.href, c.button, c.armed]);
      const cls = c.cls || "";
      if (td.dataset.sig !== sig) {
        const before = Number(td.dataset.num), now = c.num;
        td.textContent = "";
        if (c.href) { const a = el("a", c.text); a.href = c.href; a.target = "_blank"; a.rel = "noopener noreferrer"; td.append(a); }
        else if (c.button) { const b = el("button", c.text, c.armed ? "armed" : ""); b.type = "button"; b.dataset.action = c.button; td.append(b); }
        else td.textContent = c.text;
        if (c.sub) td.append(el("span", c.sub, "sub"));
        td.dataset.sig = sig;
        td.className = cls;
        if (now !== undefined) {
          if (before && now !== before) { void td.offsetWidth; td.classList.add(now > before ? "flash-up" : "flash-down"); }
          td.dataset.num = now;
        }
      } else if (td.dataset.cls !== cls) td.className = cls;
      td.dataset.cls = cls;
    });
    if (after) after(tr, item);
    if (body.rows[i] !== tr) body.insertBefore(tr, body.rows[i] || null);
  });
  old.forEach((r) => r.remove());
  $(table).parentElement.hidden = !items.length;
  const empty = $(table.replace("t-", "e-"));
  if (empty) empty.hidden = items.length > 0;
}

/* ---------- tab kelompok di dalam Pemindai ---------- */
function chips(id, defs, items, redraw) {
  const host = $(id), saved = store.get(id), on = defs.some((f) => f[0] === saved) ? saved : defs[0][0];
  if (!host.children.length) for (const [key, label] of defs) {
    const b = el("button", ""); b.type = "button"; b.dataset.key = key;
    b.append(el("span", label), el("b", ""));
    host.append(b);
  }
  [...host.children].forEach((b, i) => {
    b.onclick = () => { store.set(id, b.dataset.key); redraw(); };
    b.setAttribute("aria-pressed", String(b.dataset.key === on));
    setText(b.querySelector("b"), String(items.filter(defs[i][2]).length));
  });
  return [on, items.filter(defs.find((f) => f[0] === on)[2])];
}
const verdictIs = (v) => (r) => r.verdict === v;
const WEB_TABS = [
  ["aplikasi", "Aplikasi", verdictIs("aplikasi")],
  ["belum", "Belum diperiksa", verdictIs("belum diperiksa")],
  ["takbisa", "Tidak bisa dinilai", verdictIs("tidak bisa dinilai")],
  ["promosi", "Promosi", verdictIs("promosi")],
  ["semua", "Semua", () => true],
];
// Satu koin bisa punya beberapa alasan, jadi bisa muncul di lebih dari satu tab.
const whyHas = (re) => (i) => re.test(i.why);
const DANGER_RULES = [
  ["top", "10 pemegang teratas", (i) => i.top > 40 || /10 pemegang teratas/.test(i.why)],
  ["dev", "Dev masih memegang", (i) => i.dev > 10 || /dev masih memegang/.test(i.why)],
  ["massal", "Pembuat banyak koin", whyHas(/ratusan token/)],
  ["rug", "RugCheck", whyHas(/RugCheck/)],
  ["lp", "Likuiditas belum dikunci", whyHas(/belum dikunci/)],
  ["jual", "Sulit dijual", whyHas(/rute jual|price impact/)],
  ["izin", "Kontrol token", whyHas(/authority|dipindah|program lain|pajak transfer|dibekukan/)],
  ["curiga", "Dicurigai Jupiter", whyHas(/mencurigakan/)],
];
const DANGER_TABS = [["semua", "Semua", () => true], ...DANGER_RULES, ["lain", "Lainnya", (i) => !DANGER_RULES.some((r) => r[2](i))]];
const X_TABS = [
  ["emas", "Emas / abu-abu", (c) => c.badge === "emas" || c.badge === "abu"],
  ["biru", "Biru", (c) => c.badge === "biru"],
  ["tanpa", "Tanpa centang", (c) => c.badge === "tanpa"],
];

/* ---------- jalur proyek ---------- */
function drawEarly(d) {
  const e = d.early;
  if (!e) return;
  const line = (name, s) => `${name}: ${s.n} selesai, menang ${s.n ? Math.round((s.wins / s.n) * 100) : 0}%, rata-rata ${s.n ? signPct(s.sum / s.n) : "-"}`;
  $("a-note").textContent = `${line("Saat lahir", e.stat.lahir)} · ${line("Konfirmasi", e.stat.konfirmasi)} · terbuka ${e.open}`;
  rows("t-early", e.done, (r) => r.v + r.mint + r.closedAt, (r) => [
    { text: r.symbol, href: coinUrl(r.mint) }, { text: r.v }, { text: signPct(r.ret), cls: "r " + tone(r.ret) }, { text: r.reason },
  ]);
}
function drawBurst(d) {
  const b = d.burst;
  if (!b) return;
  setText($("b-note"), `Selesai ${b.n} dari ${b.need} sinyal untuk dinilai` + (b.n ? `; menang ${pct(b.wins / b.n, 0)}, rata-rata bersih ${signPct(b.sum / b.n)}.` : ".") + " Tanpa modal; tidak membeli otomatis.");
  setText(document.querySelector('[data-scan="borong"] b'), String(b.list.filter((g) => g.open).length));
  rows("t-burst", b.list, (g) => g.mint + ":" + g.openedAt, (g) => {
    const ret = g.open ? g.last / g.entry - 1 : g.ret;
    return [{ text: g.symbol, href: coinUrl(g.mint), sub: stamp(g.openedAt) }, { text: g.why }, { text: signPct(ret), cls: tone(ret) }, { text: g.open ? "berjalan" : g.reason }];
  });
}
function drawIntel(d) {
  const i = d.intel;
  if (!i) return;
  setText($("i-note"), `${i.total} token dicatat: ${i.web} punya website, ${i.x} punya X, ${i.both} punya keduanya. Hanya pengamatan, tidak memengaruhi beli/jual. Tautan belum diverifikasi sebagai resmi.`);
  setText(document.querySelector('[data-scan="intel"] b'), String(i.rows.length));
  const of = (r, p) => r.links.find((l) => l.p === p);
  const cell = (l) => (l ? { text: l.url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, ""), href: l.url, sub: l.src.join(", ") } : { text: "—" });
  rows("t-intel", i.rows, (r) => r.mint, (r) => [
    { text: r.symbol || r.mint.slice(0, 6), href: coinUrl(r.mint), sub: r.mint },
    cell(of(r, "web")), cell(of(r, "x")),
    cell(r.links.find((l) => l.p !== "web" && l.p !== "x")),
    { text: r.src.join(", ") }, { text: r.status },
  ]);
}
function drawHype(d) {
  const h = d.hype;
  if (!h) return;
  setText(document.querySelector('[data-scan="hype"] b'), String(h.list.length));
  rows("t-hype", [...h.list, ...h.log], (r) => r.mint + (r.at || ""), (r) => [
    { text: r.symbol, href: coinUrl(r.mint), sub: r.mint },
    { text: compact(r.mcap), cls: "r" }, { text: compact(r.peak), cls: "r" },
    r.site ? { text: "website", href: r.site, sub: r.x ? "@" + r.x : "" } : { text: r.x ? "@" + r.x : "—" },
    { text: r.status },
  ]);
}
function drawProject(d) {
  drawHype(d);
  drawIntel(d);
  drawBurst(d);
  drawEarly(d);
  const p = d.project;
  if (!p) return;
  setText($("e-pscan"), p.scan.length ? "Belum ada token di kelompok ini." : "Belum ada token dengan website dan akun X.");
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "website"; } };
  const handle = (u) => "@" + String(u).split("/").pop();
  const [, webList] = chips("f-web", WEB_TABS, p.scan, () => drawProject(data));
  rows("t-pscan", [...webList].sort(byMcap), (r) => r.mint, (r) => [
    { text: r.symbol, href: coinUrl(r.mint) },
    { text: host(r.site), href: r.site },
    { text: handle(r.x), href: r.x },
    { text: r.verdict, sub: r.hits, cls: r.verdict === "aplikasi" ? "up" : "" },
    { text: compact(r.mcap), cls: "r" },
    { text: compact(r.liq), cls: "r" },
    { text: r.status },
  ]);
  const s = p.stat;
  setText($("p-note"), `Separuh dijual di 2x, sisanya keluar bila turun 35% dari puncak; stop loss −35% sebelum 2x. Selesai ${s.n} dari ${p.need} sinyal yang dibutuhkan untuk menilai`
    + (s.n ? `; menang ${pct(s.wins / s.n, 0)}, rata-rata bersih ${signPct(s.sum / s.n)}.` : ".") + ` Dipantau: ${p.watching} token.`);
  const list = [...p.signals.map((g) => ({ ...g, open: true })), ...p.done];
  rows("t-psignals", list, (g) => g.mint + ":" + g.openedAt, (g) => [
    { text: g.symbol, href: coinUrl(g.mint) },
    { text: signPct(g.ret), cls: "r " + tone(g.ret) },
    { text: signPct(g.peak, 0), cls: "r" },
    { text: g.open ? (g.half ? "berjalan, separuh sudah dijual" : "berjalan") : g.reason },
    { text: host(g.site), href: g.site },
    { text: stamp(g.openedAt), cls: "r" },
  ]);
}

/* ---------- sub-tab Pemindai ---------- */
function showScan(name) {
  document.querySelectorAll("[data-scan]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.scan === name)));
  document.querySelectorAll("[data-view]").forEach((v) => (v.hidden = v.dataset.view !== name));
  store.set("scan", name);
}
document.querySelectorAll("[data-scan]").forEach((b) => (b.onclick = () => {
  showScan(b.dataset.scan);
  // Bila sedang jauh di bawah, kembali ke awal daftar yang baru dipilih.
  const panel = b.closest("section");
  if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView();
}));
if (["hype", "website", "bangkit", "danger"].includes(store.get("scan"))) showScan(store.get("scan"));

function drawDanger(d) {
  const list = d.danger || [];
  const [, shown] = chips("f-danger", DANGER_TABS, list, () => drawDanger(data));
  const [xOn] = chips("f-centang", X_TABS, d.xlist || [], () => drawDanger(data));
  document.querySelectorAll("[data-x]").forEach((v) => (v.hidden = v.dataset.x !== xOn));
  const counts = { baru: d.scan.length, website: d.project?.scan.length || 0, bangkit: d.lanes.scan.length, danger: list.length, centang: d.xlist?.length || 0 };
  for (const [id, badges] of [["t-xgold", ["emas", "abu"]], ["t-xblue", ["biru"]], ["t-xnone", ["tanpa"]]]) {
    rows(id, (d.xlist || []).filter((c) => badges.includes(c.badge)).sort(byMcap), (c) => c.mint, (c) => [
      { text: c.symbol, href: coinUrl(c.mint) },
      { text: "@" + c.handle, href: "https://x.com/" + c.handle, sub: c.shared > 1 ? `dipakai ${c.shared} koin` : "" },
      { text: compact(c.followers), cls: "r" },
      { text: compact(c.mcap), cls: "r" },
    ]);
  }
  document.querySelectorAll("[data-scan]").forEach((b) => setText(b.querySelector("b"), String(counts[b.dataset.scan])));
  const gain = (i) => i.price / i.priceAt - 1;
  setText($("d-note"), list.length ? `Dari ${list.length} koin di daftar (24 jam terakhir): ${list.filter((i) => i.peak >= i.priceAt * 2).length} sempat naik 2x sejak ditandai, ${list.filter((i) => gain(i) <= -0.8).length} kini turun 80% atau lebih.` : "");
  const share = (x) => (x === null ? "—" : Math.round(x) + "%");
  setText($("e-dscan"), list.length ? "Belum ada koin di kelompok ini." : "Belum ada koin yang ditandai.");
  rows("t-dscan", shown, (i) => i.mint, (i) => [
    { text: i.symbol, href: coinUrl(i.mint), sub: d.now - i.lastAt > 120000 ? "data " + duration(d.now - i.lastAt) + " lalu" : "" },
    { text: signPct(gain(i), 0), sub: "puncak " + signPct(i.peak / i.priceAt - 1, 0), cls: "r " + tone(gain(i)) },
    { text: i.mcapVerified === true ? compact(i.mcap) : "Tidak terverifikasi", cls: "r" },
    { text: i.mcapAtVerified === true ? compact(i.mcapAt) : "Tidak terverifikasi", cls: "r" },
    { text: compact(i.liq), cls: "r" },
    { text: `${share(i.dev)} / ${share(i.top)}`, cls: "r down" },
    { text: stamp(i.at), cls: "r" },
    { text: i.why },
  ]);
}

/* ---------- tombol dua-ketuk ---------- */
const armed = new Set();
function confirmTap(id, redraw) {
  if (armed.has(id)) { armed.delete(id); redraw(); return true; }
  armed.add(id); redraw();
  setTimeout(() => { if (armed.delete(id)) redraw(); }, 4000);
  return false;
}
const panicLabel = () => { setText($("panic"), armed.has("panic") ? "Ketuk lagi: jual semua" : "Jual semua", armed.has("panic") ? "armed" : ""); };

/* ---------- gambar ---------- */
function render(d) {
  if (!d?.stats) throw new Error("Server menjawab tanpa data status.");
  data = d; lastRecv = Date.now(); showApp();
  const total = d.equity - d.startUsd, losses = d.stats.n - d.stats.wins;
  setText($("equity"), money(d.equity), "big num " + (total >= 0 ? "up" : "down"));
  setText($("trades"), String(d.stats.n));
  setText($("wins"), String(d.stats.wins));
  setText($("losses"), String(losses));
  setText($("start-usd"), money(d.startUsd));
  setText($("now-usd"), money(d.equity), "num " + tone(total));
  setText($("total-pnl"), `${signed(total)} (${signPct(total / d.startUsd, 2)}) · ${d.stats.wins} menang / ${losses} kalah`, "num " + tone(total));
  setText($("day-pnl"), "hari ini " + signed(d.dayPnl), "num " + tone(d.dayPnl));
  setText($("state"), !d.running ? (d.open.length ? "Dijeda. Posisi terbuka tetap dijaga sampai keluar." : "Dijeda. Bot tidak membeli apa pun.")
    : d.blocked ? `Berjalan, tetapi tidak membeli: ${d.blocked}${d.pauseUntil > d.now ? ` (${duration(d.pauseUntil - d.now)} lagi)` : ""}.`
    : "Berjalan. Mencari token yang lolos saringan.");
  $("power").classList.toggle("on", d.running);
  $("power").setAttribute("aria-label", d.running ? "Jeda pembelian" : "Mulai bot");
  $("run-dot").className = d.running ? "dot on" : "dot";
  $("pipe").classList.toggle("idle", !d.running && !d.open.length);
  $("panic").disabled = !d.open.length && !d.running;
  setText($("open-count"), `${d.open.length} / ${d.cfg.maxOpen}`);
  setText($("watching"), String(d.watching));
  clockTick();

  drawFlow(d); drawCrew(d); drawTrade(); drawOpen(); drawScan(); drawChart(); drawLog(d); drawErrors(d); drawAnalytics(d); drawLanes(d); drawProject(d); drawDanger(d); drawSettings(d); renderSniper(d);
  if (d.rev !== historyRev) loadHistory(d.rev);
}

function clockTick() {
  if (!data) return;
  setText($("run"), `${data.running ? "berjalan" : "dijeda"} · ${new Date().toLocaleTimeString("en-GB")}`);
}

const kindOf = (l) => l.kind || (/^Beli /.test(l.text) ? "buy" : /^Jual /.test(l.text) ? "exit" : /^Tolak /.test(l.text) ? "filter" : "info");
const KINDS = { buy: ["BELI", "blue"], exit: ["KELUAR", "teal"], filter: ["TOLAK", "red"], info: ["INFO", "amber"] };
const share = (d) => (d.equity > 0 ? d.cfg.sizeUsd / d.equity : 0);

function drawFlow(d) {
  setText($("checked"), `dicek ${d.count.checked}`);
  const top = d.scan.slice(0, 4);
  $("tokens").replaceChildren(...(top.length ? top : [null, null, null, null]).map((c) => {
    const li = el("li", undefined, !c ? "ink" : !c.pass ? "red" : c.status === "dibeli" ? "violet" : "teal");
    const b = el("b"); b.append(el("span", c ? "$" + c.symbol : "—"));
    const buy = c && c.buys + c.sells ? Math.round((c.buys / (c.buys + c.sells)) * 100) : null;
    li.append(b, el("small", c ? `beli ${buy ?? "—"}% · vol ${compact(c.vol5)}` : "menunggu"), el("small", c ? c.status : ""));
    return li;
  }));
  const rejected = d.log.find((l) => kindOf(l) === "filter");
  $("stamp").textContent = rejected ? `TERSARING $${rejected.sym || ""}` : "";
  const last = d.log.find((l) => kindOf(l) === "exit");
  setText($("c-filtered"), String(d.count.filtered));
  setText($("c-size"), `${pct(share(d), 1)} eq`);
  setText($("c-size-sub"), `${money(d.cfg.sizeUsd, 0)} per posisi`);
  setText($("c-lines"), `line #${d.count.lines}`);
  setText($("c-last"), last && last.pnl !== undefined ? signed(last.pnl) : "—", last ? tone(last.pnl) : "");
}

function drawCrew(d) {
  const lastOf = (k) => d.log.find((l) => kindOf(l) === k);
  const rej = lastOf("filter"), buy = lastOf("buy"), worst = d.open.reduce((a, p) => Math.max(a, p.weak), 0);
  const locked = d.open.filter((p) => p.floor !== null).length;
  const list = [
    ["amber", "SCANNER", d.running ? "PINDAI" : "DIAM", "token baru + lonjakan volume", "hanya menandai, tidak membeli", `${d.watching} token dipantau`],
    ["red", "CEK RUG", rej ? "BLOKIR" : "SIAGA", "menyaring token mencurigakan", "tidak ada beli sebelum lolos", rej ? `terakhir tolak $${rej.sym || ""}` : "belum ada penolakan", !!rej && d.running],
    ["violet", "SIZER", d.open.length < d.cfg.maxOpen ? "SIAP" : "PENUH", "ukuran posisi dan batas risiko", "berhenti di batas rugi harian", `${money(d.cfg.sizeUsd, 0)} = ${pct(share(d), 1)} dari saldo`],
    ["teal", "EXECUTOR", d.open.length ? "AKTIF" : "KOSONG", "membuka dan menutup posisi", "slippage + biaya dihitung", buy ? `terakhir beli $${buy.sym || ""}` : "belum membeli"],
    ["pink", "PENJAGA", worst >= 0.55 ? "WASPADA" : d.open.length ? "JAGA" : "SIAGA", "membaca arah: volume + beli/jual", "untung dikunci sebelum jadi rugi",
      `${d.guardAuto ? "otomatis → " : "mode "}${d.guardNow} · ${locked} posisi terkunci`, worst >= 0.55],
    ["orange", "LOGGER", "TULIS", "mencatat setiap keputusan", "tidak ada trade tanpa alasan", `${d.count.lines} baris`],
    ["blue", "EQUITY", d.equity >= d.startUsd ? "NAIK" : "TURUN", "saldo dan kurva", "diperbarui tiap penutupan", `${money(d.equity)} · ${d.stats.n} trade`],
    ["ink", "ANDA", "MEMBACA", "membaca log dan memutuskan", "uang di sini masih simulasi", d.readiness.ready ? "syarat minimum terpenuhi" : "belum layak uang asli"],
  ];
  $("crew").replaceChildren(...list.map(([color, name, badge, what, rule, detail, alert]) => {
    const li = el("li", undefined, `agent ${color}${alert ? " alert" : ""}`), h = el("h3");
    h.append(el("i"), el("span", name), el("span", badge, "tag " + color));
    li.append(h, el("p", what), el("p", rule, "rule"), el("p", detail, "detail-line"));
    return li;
  }));
}

/** Kartu trade: posisi terbaru yang sedang terbuka, atau penutupan terakhir. */
function drawTrade() {
  if (!data) return;
  const open = data.open[data.open.length - 1], t = open || history[0];
  setText($("tr-state"), open ? "terbuka" : t ? "ditutup" : "kosong", "tag " + (open ? "amber" : "teal"));
  if (!t) return $("trade-body").replaceChildren(el("p", "Belum ada trade.", "dim"));
  const h = el("h3"); h.append(el("span", "$" + t.symbol), el("span", open ? signed(t.pnl) : signed(t.pnl), tone(t.pnl)));
  const dl = el("dl"), add = (k, v, cls) => dl.append(el("dt", k), el("dd", v, cls));
  add("masuk", price(t.entry));
  add(open ? "kini" : "keluar", price(open ? t.last : t.exitPrice), tone(t.ret));
  add("slip", t.slip !== undefined ? "~" + pct(t.slip, 2) : "—");
  add("ukuran", t.size ? `${money(t.size)} (${pct(t.size / data.equity, 1)} eq)` : "—");
  const why = el("p", undefined, "why"); why.append(el("b", "alasan: "), el("span", t.why || "—"));
  const out = el("p", undefined, "why"); out.append(el("b", "keluar: "), el("span", open ? `rencana ${t.plan}, penjaga ${t.guard}` : t.reason));
  $("trade-body").replaceChildren(h, dl, why, out);
}

const marketCapValue = (value, verified) => verified === true ? compact(value) : "Tidak terverifikasi";
function drawOpen() {
  const d = data;
  setText($("e-open"), window.translateText(isGuest() ? "Belum ada posisi." : "Belum ada posisi. Tekan tombol bulat di atas untuk menjalankan bot."));
  rows("t-open", d.open, (p) => p.mint, (p) => [
    { text: p.symbol, href: coinUrl(p.mint), sub: `${money(p.size)}${p.lane === "bangkit" ? ", kebangkitan" : ""}${p.explore ? ", eksplorasi" : ""}` },
    { text: signPct(p.ret), sub: signed(p.pnl), cls: "r " + tone(p.ret), num: p.ret },
    { text: price(p.last), cls: "r " + tone(p.ret), num: p.last, sub: "masuk " + price(p.entry) },
    { text: marketCapValue(p.entryMcap, p.entryMcapVerified), cls: "r", sub: `kini ${marketCapValue(p.lastMcap, p.lastMcapVerified)} · FDV masuk ${compact(p.entryFdv)}` },
    { text: p.floor !== null ? "kunci " + price(p.floor) : p.guard === "Mati" ? "mati" : "belum aktif", sub: `${p.guard} · puncak ${signPct(p.peak)}`, cls: "r" },
    { text: pct(p.weak, 0), sub: p.buy === null ? "data beli sepi" : `beli ${pct(p.buy, 0)}`, cls: "r " + (p.weak >= 0.55 ? "down" : "") },
    { text: price(p.trail || p.stop), sub: p.trail ? "trailing aktif" : "target " + price(p.target), cls: "r" },
    { text: duration(d.now - p.openedAt), cls: "r", sub: d.now - p.lastAt > 20000 ? "data " + duration(d.now - p.lastAt) + " lalu" : "" },
    { text: isGuest() ? "" : p.closing ? "Menjual…" : armed.has(p.mint) ? "Yakin jual" : "Jual", button: isGuest() || p.closing ? "" : "close", armed: armed.has(p.mint), cls: "r" },
  ]);
}

function drawScan() {
  if (!data) return;
  // Koin paling muda di atas.
  const list = data.scan.filter((c) => !$("only-pass").checked || c.pass).sort((a, b) => a.ageMin - b.ageMin);
  setText($("scan-note"), data.scanAt ? `Dipindai pukul ${clock(data.scanAt)}. ${data.scan.filter((c) => c.pass).length} dari ${data.scan.length} token teratas lolos saringan. Ambang skor ${(data.cfg.threshold * 100).toFixed(0)}.` : "");
  rows("t-scan", list, (c) => c.mint, (c) => [
    { text: c.symbol, href: coinUrl(c.mint), sub: data.src?.[c.mint] },
    { text: price(c.price), num: c.price, cls: "r " + tone(c.chg5) },
    { text: signPct(c.chg5 / 100), cls: "r " + tone(c.chg5) },
    { text: c.mcapVerified === true ? compact(c.mcap) : "Tidak terverifikasi", cls: "r" },
    { text: compact(c.liq), cls: "r" },
    { text: compact(c.vol5), cls: "r" },
    { text: `${c.buys} / ${c.sells}`, cls: "r" },
    { text: c.ageMin < 1e8 ? duration(c.ageMin * 60000) : "—", cls: "r" },
    { text: (c.score * 100).toFixed(0), cls: "r" },
    { text: c.status },
  ], (tr, c) => tr.classList.toggle("off", !c.pass));
  rows("t-bscan", data.lanes.scan, (c) => c.mint, (c) => [
    { text: c.symbol, href: coinUrl(c.mint) },
    { text: c.surge.toFixed(1) + "x", cls: "r" },
    { text: pct(c.buy, 0), cls: "r" },
    { text: c.chg1h === null ? "—" : signPct(c.chg1h / 100), cls: "r " + tone(c.chg1h ?? 0) },
    { text: compact(c.liq), cls: "r" },
    { text: duration(c.ageMin * 60000), cls: "r" },
    { text: c.status },
  ]);
}

/** Sinyal bayangan, win rate per sumber, corong penolakan, dan status sumber data. */
function drawLanes(d) {
  const L = d.lanes, s = L.stat, mean = s.n ? s.sum / s.n : 0;
  setText($("b-note"), `${s.n} dari ${L.need} sinyal selesai${s.n ? `, menang ${pct(s.wins / s.n, 0)}, rata-rata bersih ${signPct(mean, 2)}` : ""}. ${L.signals.length} sedang diukur, ${L.watching} token dipantau. `
    + (L.unlocked ? (d.cfg.bangkitModal ? "Modal Kebangkitan aktif." : "Syarat terpenuhi: modal bisa diaktifkan di tab Atur.") : "Mode bayangan: saldo tidak tersentuh.")
    + ` Keluar: ${L.exit}. Model kedua belajar dari ${L.model.trained} sampel.`);
  const list = [...L.signals.map((g) => ({ ...g, note: "berjalan · " + g.why, at: g.openedAt })), ...L.done.map((g) => ({ ...g, note: g.reason + " · " + g.why, at: g.closedAt }))];
  rows("t-signals", list, (g) => g.mint + g.openedAt, (g) => [
    { text: g.symbol, href: coinUrl(g.mint), sub: g.src }, { text: signPct(g.ret), cls: "r " + tone(g.ret) }, { text: g.note }, { text: stamp(g.at), cls: "r" },
  ]);
  rows("t-sources", Object.entries(d.sourceStats).sort((a, b) => a[0].localeCompare(b[0])), (e) => e[0], ([name, t]) => [
    { text: name.replace("|", " · ") }, { text: String(t.n), cls: "r" }, { text: pct(t.wins / t.n, 0), cls: "r" },
    { text: signPct(t.sum / t.n, 2), cls: "r " + tone(t.sum / t.n) },
  ]);
  const f = d.funnel, reasons = [...new Set([...Object.keys(f.baru.r), ...Object.keys(f.bangkit.r)])]
    .sort((a, b) => (f.baru.r[b] || 0) + (f.bangkit.r[b] || 0) - (f.baru.r[a] || 0) - (f.bangkit.r[a] || 0));
  rows("t-funnel", reasons, (r) => r, (r) => [{ text: r }, { text: String(f.baru.r[r] || 0), cls: "r" }, { text: String(f.bangkit.r[r] || 0), cls: "r" }]);
  rows("t-health", d.sources, (x) => x.host, (x) => [
    { text: x.host }, { text: x.ok ? "normal" : x.error, cls: x.ok ? "up" : "down" }, { text: x.okAt ? clock(x.okAt) : "—", cls: "r" },
  ]);
}

function drawChart() {
  if (!data) return;
  const svg = $("chart"), w = svg.clientWidth, h = svg.clientHeight;
  if (!w) return;
  const points = [...data.curve, [data.now, data.equity]];
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.textContent = "";
  const values = points.map((p) => p[1]).concat(data.startUsd);
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.12, 1); lo -= pad; hi += pad;
  const t0 = points[0][0], t1 = points[points.length - 1][0];
  const x = (t) => (t1 === t0 ? w : ((t - t0) / (t1 - t0)) * w), y = (v) => h - ((v - lo) / (hi - lo)) * h;
  const add = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.append(n); return n; };
  add("line", { x1: 0, x2: w, y1: y(data.startUsd), y2: y(data.startUsd), stroke: "var(--dim)", "stroke-width": 1, "stroke-dasharray": "3 4" });
  const label = add("text", { x: w, y: y(data.startUsd) + 14, "text-anchor": "end", fill: "var(--dim)", "font-size": 11 });
  label.textContent = "Modal awal " + money(data.startUsd, 0);
  const color = data.equity >= data.startUsd ? "var(--up)" : "var(--down)";
  if (points.length > 1) add("polyline", { points: points.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" "), fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round" });
  add("circle", { cx: x(t1) - 3, cy: y(data.equity), r: 3, fill: color });
  const cursor = add("line", { y1: 0, y2: h, stroke: "var(--fg)", "stroke-width": 1, visibility: "hidden" });
  const idle = points.length > 2 ? `Sejak ${stamp(t0)}. Geser di atas grafik untuk melihat nilai.` : "Grafik terisi seiring bot berjalan (titik baru tiap 10 menit dan tiap trade selesai).";
  $("chart-note").textContent = idle;
  svg.onpointermove = (e) => {
    const at = e.clientX - svg.getBoundingClientRect().left;
    const p = points.reduce((a, b) => (Math.abs(x(b[0]) - at) < Math.abs(x(a[0]) - at) ? b : a));
    cursor.setAttribute("x1", x(p[0])); cursor.setAttribute("x2", x(p[0])); cursor.setAttribute("visibility", "visible");
    $("chart-note").textContent = `${stamp(p[0])}: ${money(p[1])} (${signed(p[1] - data.startUsd)})`;
  };
  svg.onpointerleave = () => { cursor.setAttribute("visibility", "hidden"); $("chart-note").textContent = idle; };
}

function drawLog(d) {
  const top = d.log[0] ? d.log[0].t + d.log[0].text : "";
  if (lastLog !== null && top !== lastLog && /^(Beli|Jual) /.test(d.log[0]?.text || "")) toast(d.log[0].text);
  if (top === lastLog) return;
  lastLog = top;
  setText($("ticker"), d.log[0] ? d.log[0].text : "menunggu data");
  setText($("tail-count"), `${d.count.lines} baris`);
  const hhmm = (t) => (t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "--:--");
  $("tail").replaceChildren(...d.log.slice(0, 7).reverse().map((l) => {
    const li = el("li", `${hhmm(l.t)} ${KINDS[kindOf(l)][0]} ${l.sym ? "$" + l.sym : ""}`);
    li.append(el("span", l.why || l.text));
    return li;
  }));
  $("log").replaceChildren(...(d.log.length ? d.log.map((l) => {
    const [name, color] = KINDS[kindOf(l)], li = el("li"), mid = el("div");
    mid.append(el("b", l.sym ? "$" + l.sym : l.text));
    if (l.sym) mid.append(el("small", "alasan: " + (l.why || l.text)));
    li.append(el("time", hhmm(l.t)), el("span", name, "tag " + color), mid,
      el("span", l.pnl !== undefined ? signed(l.pnl) : kindOf(l) === "filter" ? "tidak dibeli" : "", "amount " + (l.pnl !== undefined ? tone(l.pnl) : "dim")));
    return li;
  }) : [el("li", "Belum ada catatan.")]));
}
let toastTimer;
function toast(text) { $("toast").textContent = text; $("toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").hidden = true), 5000); }

function drawErrors(d) {
  $("errors").hidden = !d.errors.length;
  $("errors").querySelector("summary").textContent = `Gangguan sumber data (${d.errors.length}). Bot memakai sumber cadangan bila ada.`;
  $("errors").querySelector("ul").replaceChildren(...d.errors.map((e) => el("li", e)));
}

function bar(name, value, width, x, center) {
  const li = el("li"), svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 100 10"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true");
  const rect = (attrs) => { const r = document.createElementNS(SVG, "rect"); for (const k in attrs) r.setAttribute(k, attrs[k]); svg.append(r); };
  rect({ x, y: 1, width, height: 8, fill: "var(--violet)" });
  if (center) rect({ x: 49.8, y: 0, width: 0.4, height: 10, fill: "var(--dim)" });
  li.append(el("span", name.replace(/_/g, " ")), svg, el("b", value.toFixed(2)));
  return li;
}
function drawAnalytics(d) {
  const s = d.stats;
  const metric = (name, value, cls) => { const div = el("div"); div.append(el("dt", name), el("dd", value, "num " + (cls || ""))); return div; };
  $("metrics").replaceChildren(
    metric("Total PnL terealisasi", signed(s.pnl), tone(s.pnl)),
    metric("Jumlah trade", String(s.n)),
    metric("Persentase menang", s.n ? pct(s.winRate) : "—"),
    metric("Rata-rata per trade", s.n ? signed(s.expectancy) : "—", tone(s.expectancy)),
    metric("Profit factor", s.profitFactor === null ? "—" : s.profitFactor.toFixed(2)),
    metric("Penurunan terburuk", s.maxDrawdown ? "−" + money(s.maxDrawdown) : "—", s.maxDrawdown ? "down" : ""),
    metric("Trade terbaik", s.n ? signPct(s.best) : "—", tone(s.best)),
    metric("Trade terburuk", s.n ? signPct(s.worst) : "—", tone(s.worst)),
    metric("Rata-rata lama pegang", s.n ? duration(s.avgHoldMin * 60000) : "—"));
  const learning = d.learning || { analyzed: 0, wins: 0, losses: 0, avgMfe: null, avgMae: null, patterns: [] };
  const learningMetric = (name, value, cls) => { const div = el("div"); div.append(el("dt", name), el("dd", value, "num " + (cls || ""))); return div; };
  $("learning-metrics").replaceChildren(
    learningMetric("Trade dianalisis", String(learning.analyzed || 0)),
    learningMetric("Profit / rugi", `${learning.wins || 0} / ${learning.losses || 0}`),
    learningMetric("Rata-rata MFE", learning.avgMfe === null ? "—" : signPct(learning.avgMfe), tone(learning.avgMfe || 0)),
    learningMetric("Rata-rata MAE", learning.avgMae === null ? "—" : signPct(learning.avgMae), tone(learning.avgMae || 0)));
  setText($("learning-note"), learning.analyzed
    ? `${learning.analyzed} trade memiliki post-mortem. Pola di bawah adalah indikasi berbasis snapshot, bukan bukti sebab-akibat. Flow volume beli/jual hanya tersedia bila penyedia data mengirimkannya.`
    : "Belum ada post-mortem. Trade yang ditutup setelah pembaruan akan dianalisis; riwayat lama tetap dipertahankan.");
  rows("t-patterns", learning.patterns || [], (p) => p.code, (p) => [
    { text: p.title }, { text: String(p.n), cls: "r" }, { text: String(p.losses), cls: "r" },
    { text: signPct(p.avgRet), cls: "r " + tone(p.avgRet) }, { text: p.confidence === "sedang" ? "Sedang" : "Rendah" },
  ]);
  setText($("ready-title"), d.readiness.ready ? "Memenuhi syarat minimum" : "Belum layak");
  $("checks").replaceChildren(...d.readiness.checks.map((c) => el("li", c.label, c.ok ? "ok" : "")));
  rows("t-guards", d.brain.guards.map((g, i) => ({ ...g, name: d.guards[i] })), (g) => g.name, (g) => [
    { text: g.name }, { text: String(g.n), cls: "r" }, { text: g.n ? pct(g.wins / g.n, 0) : "—", cls: "r" },
    { text: g.n ? signPct(g.sum / g.n, 2) : "—", cls: "r " + (g.n ? tone(g.sum / g.n) : "") },
  ]);
  const radar = d.brain.radar;
  setText($("radar-note"), `Sudah belajar dari ${radar.n} kejadian${radar.n ? `, tebakannya benar ${pct(radar.hit / radar.n, 0)}` : ""}. Batang lebih panjang = sinyal itu lebih dipercaya sebagai tanda harga akan turun. Mode otomatis mulai memilih sendiri setelah tiap mode punya 30 sampel.`);
  $("radar").replaceChildren(...d.signals.map((name, i) => bar(name, radar.w[i], (Math.min(4, radar.w[i]) / 4) * 100, 0)));
  rows("t-exits", d.brain.exits.map((e, i) => ({ ...e, name: d.exits[i] })), (e) => e.name, (e) => [
    { text: e.name }, { text: String(e.n), cls: "r" }, { text: e.n ? pct(e.wins / e.n, 0) : "—", cls: "r" },
    { text: e.n ? signPct(e.sum / e.n) : "—", cls: "r " + (e.n ? tone(e.sum / e.n) : "") },
  ]);
  $("agents").replaceChildren(...d.agents.map((name, i) => {
    const w = d.brain.w[i], len = (Math.min(3, Math.abs(w)) / 3) * 50;
    return bar(name, w, len, w >= 0 ? 50 : 50 - len, true);
  }));
  const m = d.model, avg = (a) => (a[0] ? signPct(a[1] / a[0]) : "—");
  setText($("model"), `${d.samples} sampel selesai. Model ${m.params} parameter sudah belajar dari ${m.trained} sampel. Rata-rata hasil bersih perkiraan: semua ${avg(m.all)}, pilihan model ${avg(m.pick)}. `
    + (m.ready ? "Model hanya menggeser skor secara terbatas (maksimum ±3 poin); tidak dapat menolak kandidat sendirian." : "Model masih dalam shadow evaluation dan belum memengaruhi keputusan entry.")
    + ` Aliran PumpPortal ${d.stream.connected ? "tersambung" : "terputus"}.`);
  setText($("review"), d.review ? pickReview(d.review) : window.translateText("Muncul setelah 10 trade selesai. Butuh Workers AI, Groq, atau Gemini."));
}

/** Ulasan AI ditulis server dalam empat bahasa sekaligus; tampilkan bagian sesuai pilihan perangkat ini. */
function pickReview(text) {
  const head = /^\[[^\]]+\]\s*/.exec(text)?.[0] ?? "";
  const parts = text.slice(head.length).split(/^[ \t*]*###[ \t]*(id|en|zh|es)\b[ \t*:]*/im);
  const by = {};
  for (let i = 1; i < parts.length; i += 2) by[parts[i].toLowerCase()] = parts[i + 1].trim();
  const body = by[window.LANG] || by.id || by.en;
  return body ? head + body : text; // AI tidak memakai penanda: tampilkan apa adanya
}

const FIELDS = [
  ["guard", "Penjaga profit", "Mengunci untung dan keluar saat arah melemah", 1, [[4, "Otomatis (AI memilih)"], [2, "Seimbang"], [1, "Longgar"], [3, "Ketat"], [0, "Mati"]]],
  ["sizeUsd", "Ukuran per trade ($)", "Uang simulasi untuk satu posisi"],
  ["maxOpen", "Posisi maksimum", "Jumlah posisi bersamaan"],
  ["maxDailyLoss", "Batas rugi harian ($)", "Entry berhenti sampai hari berikutnya (UTC)"],
  ["lossStreak", "Rugi beruntun sebelum jeda", "0 untuk mematikan"],
  ["cooldownMin", "Lama jeda (menit)", "Setelah rugi beruntun"],
  ["maxHoldMin", "Lama pegang maksimum (menit)", "Posisi dijual setelah batas ini"],
  ["threshold", "Ambang skor beli", "0,3 sampai 0,9. Makin tinggi makin pilih-pilih", 0.01],
  ["explore", "Porsi eksplorasi", "Bagian token di bawah ambang yang tetap dicoba untuk belajar", 0.01],
  ["minLiq", "Likuiditas minimum ($)", "Pool lebih kecil diabaikan"],
  ["minMcap", "Marketcap minimum ($)", "Untuk jalur Koin Baru"],
  ["maxMcap", "Marketcap maksimum ($)", "Untuk jalur Koin Baru"],
  ["laneBaru", "Jalur Koin Baru", "Token di bawah 24 jam", 1, [[1, "Hidup"], [0, "Mati"]]],
  ["laneBangkit", "Jalur Kebangkitan", "Umur 1 jam sampai 30 hari, mode bayangan", 1, [[1, "Hidup"], [0, "Mati"]]],
  ["bangkitModal", "Modal untuk Kebangkitan", "Terkunci sampai 100 sinyal dengan rata-rata bersih positif", 1, [[0, "Tidak (bayangan)"], [1, "Ya, pakai saldo"]]],
  ["laneProyek", "Jalur Proyek (website + X)", "Cek isi website, sinyal bayangan tanpa modal, notifikasi", 1, [[1, "Hidup"], [0, "Mati"]]],
  ["confirmSec", "Konfirmasi momentum (detik)", "Harga diamati selama ini sebelum beli. 0 = mati"],
  ["minBuyShare", "Porsi transaksi beli minimum (%)", "Dari transaksi 5 menit terakhir"],
  ["maxSl", "Batas stop loss (%)", "Membatasi stop semua profil Koin Baru"],
  ["minTrust", "Skor kepercayaan minimum", "Holder, dev, aktivitas organik, website. 0 = mati"],
  ["laneAwal", "Jalur Masuk Awal", "Koin yang baru lahir, mode bayangan tanpa saldo", 1, [[1, "Hidup"], [0, "Mati"]]],
  ["laneHype", "Jalur Hype Komunitas", "Website/X + verifikasi CA", 1, [[1, "Hidup"], [0, "Mati"]]],
  ["hypeOnly", "Saldo hanya untuk jalur Hype", "Jalur lain tetap memindai tetapi tidak membeli", 1, [[1, "Ya"], [0, "Tidak"]]],
  ["hypeBuy", "Komunitas: beli di bawah MC ($)", "Bawaan 7000"],
  ["hypeDead", "Komunitas: tolak bila pernah MC ($)", "Bawaan 10000"],
  ["emasBuy", "Centang emas: beli di bawah MC ($)", "Bawaan 30000"],
  ["emasDead", "Centang emas: tolak bila pernah MC ($)", "Bawaan 32000"],
  ["extraSlip", "Mode pesimis: slippage tambahan (%)", "0 = mati. Coba 1 sampai 3. Dikenakan saat beli dan jual", 0.5],
];
let dirty = false;
function drawSettings(d) {
  const form = $("settings");
  if (!form.children.length) for (const [key, label, help, step, options] of FIELDS) {
    const wrap = el("label", label), input = el(options ? "select" : "input");
    input.name = key;
    if (options) for (const [value, text] of options) { const o = el("option", text); o.value = value; input.append(o); }
    else { input.type = "number"; input.required = true; input.step = step || 1; input.min = d.limits[key][0]; input.max = d.limits[key][1]; }
    wrap.append(input, el("small", help));
    form.append(wrap);
  }
  form.querySelector("[name=bangkitModal]").options[1].disabled = !d.lanes.unlocked && !d.cfg.bangkitModal;
  if (!dirty) for (const input of form.querySelectorAll("input,select")) input.value = d.cfg[input.name];
}

async function loadHistory(rev) {
  historyRev = rev;
  const mine = session;
  try { const list = await api("/history"); if (mine !== session) return; history = list; drawHistory(); drawTrade(); } catch { historyRev = ""; }
}
const tradeKey = (t) => t.mint + t.closedAt;
function drawHistory() {
  rows("t-closed", history, tradeKey, (t) => [
    { text: t.symbol }, { text: signPct(t.ret), cls: "r " + tone(t.ret) }, { text: signed(t.pnl), cls: "r " + tone(t.pnl) },
    { text: marketCapValue(t.entryMcap, t.entryMcapVerified), cls: "r" }, { text: marketCapValue(t.exitMcap, t.exitMcapVerified), cls: "r " + tone(t.ret) },
    { text: t.reason }, { text: stamp(t.closedAt), cls: "r" },
  ], (tr) => { tr.tabIndex = 0; });
}
function openDetail(t) {
  $("d-title").textContent = t.symbol;
  const item = (name, value, cls) => { const div = el("div"); div.append(el("dt", name), el("dd", value, cls)); return div; };
  $("d-body").replaceChildren(
    item("Hasil bersih", signPct(t.ret), tone(t.ret)), item("PnL", signed(t.pnl), tone(t.pnl)),
    item("Harga masuk", price(t.entry)), item("Harga keluar", price(t.exitPrice), tone(t.ret)),
    item("Market Cap masuk", marketCapValue(t.entryMcap, t.entryMcapVerified)),
    item("Market Cap keluar", marketCapValue(t.exitMcap, t.exitMcapVerified), tone(t.ret)),
    item("FDV masuk (terpisah dari MC)", compact(t.entryFdv)), item("FDV keluar (terpisah dari MC)", compact(t.exitFdv)),
    item("Sumber MC masuk", t.entryMcapSource || "Tidak tercatat"), item("Sumber MC keluar", t.exitMcapSource || "Tidak tercatat"),
    item("Sumber likuiditas masuk", t.entryLiqSource || "Tidak tercatat"), item("Sumber likuiditas keluar", t.exitLiqSource || "Tidak tercatat"),
    item("Ukuran", t.size ? money(t.size) : "—"), item("Puncak kenaikan", t.peak !== undefined ? signPct(t.peak) : "—"),
    item("Dibeli", stamp(t.openedAt)), item("Dijual", stamp(t.closedAt)),
    item("Lama pegang", duration(t.closedAt - t.openedAt)), item("Skor saat beli", t.score !== undefined ? (t.score * 100).toFixed(0) + (t.explore ? " (eksplorasi)" : "") : "—"),
    item("Alasan keluar", t.reason), item("Profil", (t.lane === "bangkit" ? data?.lanes.exit : data?.exits[t.exit]) || "—"),
    item("Jalur", t.lane === "bangkit" ? "Kebangkitan" : "Koin Baru"), item("Sumber temuan", t.src || "—"),
    item("Alasan beli", t.why || "—"), item("Penjaga", t.lane === "bangkit" ? "—" : data?.guards[t.guard] || "—"),
    item("MFE / MAE", `${t.mfe !== undefined ? signPct(t.mfe) : "—"} / ${t.mae !== undefined ? signPct(t.mae) : "—"}`),
    item("Profit yang diamankan dari MFE", t.capture === null || t.capture === undefined ? (t.ret > 0 ? "—" : "Tidak ada profit bersih") : pct(t.capture, 0)),
    item("Target pembelajaran entry", t.entryQuality === undefined ? "—" : signPct(t.entryQuality)));
  const pm = t.postmortem;
  setText($("d-postmortem-summary"), pm?.summary || "Trade ini berasal dari riwayat sebelum fitur Post-Mortem tersedia.");
  const findings = pm?.causes || [];
  $("d-postmortem").replaceChildren(...(findings.length ? findings.map((c) => el("li", `${c.title} — ${c.evidence} (keyakinan ${c.confidence})`)) : [el("li", "Belum ada temuan terstruktur. Data snapshot belum tersedia atau tidak cukup untuk menyimpulkan pola.")]));
  $("d-ca").textContent = t.mint;
  $("d-pump").href = pumpUrl(t.mint); $("d-dex").href = dexUrl(t.mint);
  setText($("d-copy"), "Salin alamat");
  $("detail").showModal();
}

/* ---------- unduhan ---------- */
function download(name, blob) {
  const a = el("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// Nama token dari luar bisa diawali "=" dan dijalankan sebagai rumus oleh spreadsheet.
const cell = (v) => { let s = v === undefined || v === null ? "" : String(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (name, head, list) => download(name, new Blob([[head, ...list].map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv" }));

/* ---------- peristiwa ---------- */
$("guest").onclick = () => {
  pw = GUEST; session++; store.set("pw", pw);
  $("pw").value = ""; problem("");
  begin();
};

const action = async (path, options) => {
  const mine = session;
  try {
    const d = await api(path, { method: "POST", ...options });
    if (mine !== session) return false;
    render(d); problem(""); return true;
  } catch (e) { if (mine === session) problem(e.message); return false; }
};

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault(); pw = $("pw").value; session++;
  try {
    await api("/auth", { method: "POST" });
    store.set("pw", pw); $("pw").value = "";
    showApp(); problem(""); connection();
    // Status dimuat setelah autentikasi. Error bot/database tampil di dashboard, bukan di form password.
    poll().then(connect); syncPush();
  } catch (err) {
    $("login-msg").hidden = false; $("login-msg").textContent = err.message;
  }
});
$("logout").onclick = () => {
  showLogin();
  // Keluar dengan sengaja juga menghentikan notifikasi di perangkat ini.
  if (pushSupported) currentSubscription().then((s) => s?.unsubscribe()).catch(() => {});
};
$("theme").onclick = () => {
  const dark = document.documentElement.dataset.theme === "dark";
  const next = dark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  window.paintThemeColor();
  try { localStorage.setItem("theme", next); } catch { /* diblokir */ }
};
for (const tab of document.querySelectorAll("[data-tab]")) tab.onclick = () => {
  for (const t of document.querySelectorAll("[data-tab]")) t.setAttribute("aria-selected", String(t === tab));
  for (const p of document.querySelectorAll("[data-panel]")) p.hidden = p.dataset.panel !== tab.dataset.tab;
  drawChart();
};
$("power").onclick = () => action(data?.running ? "/pause" : "/start");
$("panic").onclick = () => { if (confirmTap("panic", panicLabel)) action("/panic"); };
$("t-open").addEventListener("click", (e) => {
  if (!e.target.closest("button[data-action=close]")) return;
  const mint = e.target.closest("tr").dataset.key;
  if (confirmTap(mint, drawOpen)) action("/close?mint=" + encodeURIComponent(mint));
});
const openRow = (e) => { const tr = e.target.closest("tbody tr"); const t = tr && history.find((x) => tradeKey(x) === tr.dataset.key); if (t) openDetail(t); };
$("t-closed").addEventListener("click", openRow);
$("t-closed").addEventListener("keydown", (e) => { if (e.key === "Enter") openRow(e); });
$("d-close").onclick = () => $("detail").close();
$("detail").addEventListener("click", (e) => { if (e.target === $("detail")) $("detail").close(); }); // ketuk area gelap
$("d-copy").onclick = async () => { try { await navigator.clipboard.writeText($("d-ca").textContent); setText($("d-copy"), "Tersalin"); } catch { setText($("d-copy"), "Salin manual dari teks di atas"); } };
$("only-pass").onchange = drawScan;
$("settings").addEventListener("input", () => { dirty = true; });
$("settings").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = Object.fromEntries([...$("settings").querySelectorAll("input,select")].map((i) => [i.name, Number(i.value === "" ? NaN : i.value)]));
  dirty = false;
  if (await action("/settings", { body: JSON.stringify(body) })) toast("Pengaturan tersimpan");
  else { dirty = true; window.scrollTo({ top: 0 }); }
});
$("csv-trades").onclick = () => {
  if (!history.length) return problem("Belum ada trade untuk diunduh.");
  const keys = ["lane", "src", "symbol", "mint", "openedAt", "closedAt", "entry", "exitPrice", "size", "ret", "pnl", "reason", "why", "guard", "slip", "entryMcap", "exitMcap", "entryFdv", "exitFdv", "entryMcapVerified", "exitMcapVerified", "entryMcapSource", "exitMcapSource", "entryLiq", "exitLiq", "entryLiqSource", "exitLiqSource", "score", "peak"];
  csv("vantatrade-trade.csv", keys, history.map((t) => keys.map((k) => {
    // Jangan ekspor angka MC lama seolah-olah terverifikasi; data sebelum pemisahan MC/FDV tidak bisa direkonstruksi.
    if (k === "entryMcap" && t.entryMcapVerified !== true) return "";
    if (k === "exitMcap" && t.exitMcapVerified !== true) return "";
    return k.endsWith("At") ? new Date(t[k]).toISOString() : t[k];
  })));
};
$("csv-samples").onclick = async () => {
  try {
    let after = ""; const all = [];
    for (;;) { const page = await api("/export?after=" + encodeURIComponent(after)); if (!page.length) break; all.push(...page); after = page[page.length - 1].key; }
    if (!all.length) throw new Error("Belum ada sampel selesai. Sampel pertama butuh 60 menit.");
    const keys = ["price", "liq", "mcap", "fdv", "mcapSource", "buys", "sells", "vol5", "chg5", "ageMin"];
    // Jalur bangkit: kolom hasil_akhir diukur sampai TP/SL atau 240 menit, bukan 60 menit.
    csv("vantatrade-sampel.csv", ["feature_version", "lane", "mint", "ts", ...keys, "vol1h", "chg1h", "r5", "r15", "hasil_akhir"], all.map((x) => { const f = JSON.parse(x.f); return [x.feature_version ?? 1, x.lane, x.mint, x.ts, ...keys.map((k) => f[k]), f.vol1h, f.chg1h, x.r5, x.r15, x.r60]; }));
    problem("");
  } catch (e) { problem(e.message); }
};
$("csv-signals").onclick = async () => {
  try {
    const list = await api("/signals");
    if (!list.length) throw new Error("Belum ada sinyal bayangan yang selesai.");
    const keys = ["symbol", "mint", "src", "openedAt", "closedAt", "ret", "reason", "score", "why"];
    csv("vantatrade-bayangan.csv", keys, list.map((g) => keys.map((k) => (k.endsWith("At") ? new Date(g[k]).toISOString() : g[k]))));
    problem("");
  } catch (e) { problem(e.message); }
};
$("backup").onclick = async () => { try { download("vantatrade-backup.json", new Blob([JSON.stringify(await api("/backup"))], { type: "application/json" })); } catch (e) { problem(e.message); } };
$("reset").onclick = () => $("reset-dialog").showModal();
$("reset-no").onclick = () => $("reset-dialog").close();
$("reset-yes").onclick = async () => {
  $("reset-dialog").close();
  dirty = false; historyRev = "";
  if (await action("/reset")) toast("Data direset. Tekan tombol mulai untuk menjalankan bot.");
};
$("restore").onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  dirty = false; historyRev = "";
  if (await action("/restore", { body: await file.text() })) toast("Cadangan dipulihkan");
  window.scrollTo({ top: 0 });
};

// Penghitung umur data berjalan di browser tanpa meminta apa pun ke server.
setInterval(() => {
  if (!data) return;
  clockTick();
  const running = data.running || data.open.length;
  setText($("age"), !data.lastTick ? "—" : running ? duration(data.now - data.lastTick + (Date.now() - lastRecv)) + " lalu" : clock(data.lastTick));
}, 1000);
// Ping menjaga koneksi; bila aliran langsung putus, data diambil tiap 5 detik sebagai cadangan.
setInterval(() => {
  if (socket?.readyState !== 1) return;
  // Sambungan setengah mati (ganti jaringan) tetap berstatus terbuka: putus bila lama tanpa balasan.
  if (Date.now() - lastSeen > 60000) { disconnect(); connect(); } else socket.send("ping");
}, 25000);
setInterval(() => { if (pw && !document.hidden && socket?.readyState !== 1 && Date.now() >= pollAfter) poll(); }, 5000);
addEventListener("resize", drawChart);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) disconnect();
  else if (pw) { poll(); connect(); }
});

// Mode tamu hanya muncul ketika pemilik secara eksplisit mengaktifkannya di Worker.
const guestHint = document.querySelector(".hint-guest");
fetch("/api/health", { cache: "no-store" }).then((r) => r.json()).then((h) => {
  const enabled = h?.guestModeAvailable === true;
  $("guest").hidden = !enabled;
  if (guestHint) guestHint.hidden = !enabled;
  if (pw === GUEST && !enabled) showLogin("Mode tamu dinonaktifkan oleh pemilik dashboard.");
  else if (pw) begin();
  else showLogin();
}).catch(() => {
  $("guest").hidden = true;
  if (guestHint) guestHint.hidden = true;
  if (pw === GUEST) showLogin("Mode tamu tidak dapat diverifikasi. Masuk dengan kata sandi pemilik.");
  else if (pw) begin();
  else showLogin();
});

$("ca-add").addEventListener("click", async () => {
  const mint = $("ca").value.trim();
  if (!mint) return;
  try { await api("/watch?mint=" + encodeURIComponent(mint), { method: "POST" }); $("ca").value = ""; }
  catch (e) { problem(e.message); }
});

// Panel Early Hype Sniper. Nama token menaut ke halaman koinnya.
function renderSniper(d) {
  const n = d.sniper;
  if (!n) return;
  const slots = Object.entries(n.slots), done = slots.flatMap(([, s]) => s.done).sort((a, b) => b.at - a.at);
  const open = slots.flatMap(([mode, s]) => { const p = s.pos || s.pending?.pos; return p ? [{ mode, p, wait: !!s.pending }] : []; });
  const total = (kind) => slots.reduce((t, [, s]) => { const x = s.stat?.[kind]; return x ? { n: t.n + x.n, win: t.win + x.win, pnl: t.pnl + x.pnl } : t; }, { n: 0, win: 0, pnl: 0 });
  const sim = total("paper"), live = total("live"), today = new Date().toDateString();
  const day = done.filter((t) => !t.live && new Date(t.at).toDateString() === today).reduce((v, t) => v + t.ret, 0);
  // Kartu atas menampilkan hasil simulasi sniper.
  setText($("equity"), money(n.balance), "big num " + tone(sim.pnl));
  setText($("start-usd"), money(n.start)); setText($("now-usd"), money(n.balance), "num " + tone(sim.pnl));
  setText($("trades"), String(sim.n)); setText($("wins"), String(sim.win)); setText($("losses"), String(sim.n - sim.win));
  setText($("total-pnl"), `${signed(sim.pnl)} · ${sim.win} menang / ${sim.n - sim.win} kalah`, "num " + tone(sim.pnl));
  setText($("day-pnl"), "hari ini " + signed(day), "num " + tone(day));
  setText($("open-count"), String(open.length));
  $("sn-paper").checked = n.on.paper; $("sn-live").checked = n.on.live;
  $("sn-live").disabled = !!n.lock && !n.on.live;
  setText($("sn-info"), n.lock ? `Live terkunci: ${n.lock}.` : "Live siap.");
  setText($("sn-total"), `Simulasi: ${sim.n} transaksi, ${signed(sim.pnl)}. Live: ${live.n} transaksi, ${signed(live.pnl)}.`);
  rows("t-snpos", open, (o) => o.mode, (o) => [
    { text: o.p.symbol, href: coinUrl(o.p.mint), sub: o.p.mint }, { text: (o.p.live ? "LIVE" : "PAPER") + (o.wait ? " · menunggu" : "") },
    { text: "$" + o.p.mc, cls: "r" }, { text: signPct(o.p.peak), cls: "r " + tone(o.p.peak) }, { text: "Jual 100%", button: o.mode },
  ]);
  rows("t-sn", done, (t) => t.mint + t.at, (t) => [
    { text: t.symbol, href: coinUrl(t.mint), sub: t.riset }, { text: t.live ? "LIVE" : "PAPER" },
    { text: signPct(t.ret), cls: "r " + tone(t.ret) }, { text: signed(t.ret), cls: "r " + tone(t.ret) }, { text: t.reason }, { text: stamp(t.at), cls: "r" },
  ]);
}
const snPost = async (path) => {
  try { render(await api(path, { method: "POST" })); problem(""); } catch (e) { problem(e.message); }
};
for (const mode of ["paper", "live"]) $("sn-" + mode).addEventListener("change", (e) => {
  const on = e.target.checked;
  if (on && mode === "live" && !confirm("Aktifkan LIVE? Uang asli di wallet bot akan dipakai.")) return void (e.target.checked = false);
  snPost(`/toggle?mode=${mode}&on=${on ? 1 : 0}`);
});
$("t-snpos").addEventListener("click", (e) => { const b = e.target.closest("button[data-action]"); if (b) snPost("/sell?mode=" + b.dataset.action); });
$("sn-reset").addEventListener("click", () => { if (confirm("Hapus riwayat simulasi dan reset saldo?")) snPost("/reset-sim"); });
