// Semua teks dari luar ditulis lewat textContent.
const $ = (id) => document.getElementById(id);
let key = sessionStorage.getItem("key") || "";
const money = (v) => `${v < 0 ? "-" : "+"}$${Math.abs(v).toFixed(2)}`, pct = (v) => `${(v * 100).toFixed(1)}%`;

async function api(path, method = "GET") {
  try {
    const res = await fetch(`/api${path}`, { method, headers: { authorization: `Bearer ${key}` } });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || res.status);
    $("msg").textContent = ""; $("login").hidden = true; $("app").hidden = false;
    render(data);
  } catch (e) { $("msg").textContent = e.message; }
}
function render(s) {
  $("paper").checked = s.on.paper; $("live").checked = s.on.live; $("live").disabled = !!s.lock && !s.on.live;
  $("info").textContent = `${s.lock ? `Live terkunci: ${s.lock}. ` : ""}${s.wallet ? `Wallet ${s.wallet}. ` : ""}Feed koin baru: ${s.feed ? "tersambung" : "tidak tersambung"}`;
  const slots = Object.entries(s.slots), total = (kind) => slots.reduce((t, [, d]) => {
    const x = d.stat?.[kind]; return x ? { n: t.n + x.n, win: t.win + x.win, pnl: t.pnl + x.pnl } : t;
  }, { n: 0, win: 0, pnl: 0 });
  const line = (name, t) => `${name}: ${t.n} transaksi, menang ${t.n ? pct(t.win / t.n) : "-"}, total ${money(t.pnl)}`;
  $("bal").textContent = `$${s.balance.toFixed(2)} (modal awal $${s.start})\n${line("Paper", total("paper"))}\n${line("Live", total("live"))}`;
  $("pos").replaceChildren(...slots.filter(([, d]) => d.pos || d.pending).map(([mode, d]) => {
    const p = d.pos || d.pending.pos, row = document.createElement("p"), button = document.createElement("button");
    row.textContent = `${p.symbol} · ${p.live ? "LIVE" : "PAPER"} · MC beli $${p.mc} · puncak ${pct(p.peak)}${d.pending ? " · menunggu konfirmasi" : ""}\n${p.mint} `;
    button.textContent = "Jual 100%"; button.onclick = () => api(`/close?mode=${mode}`, "POST");
    row.append(button); return row;
  }));
  if (!$("pos").children.length) $("pos").textContent = "Tidak ada";
  const done = slots.flatMap(([, d]) => d.done).sort((a, b) => b.at - a.at);
  $("hist").textContent = done.map((t) => `${new Date(t.at).toLocaleString("id-ID")} · ${t.symbol} · ${t.live ? "LIVE" : "PAPER"} · ${money(t.ret)} (${pct(t.ret)}) · ${t.reason}`).join("\n") || "Belum ada";
  $("log").textContent = [...s.errors.map((e) => `! ${e}`), ...s.log.map((l) => `${new Date(l.t).toLocaleTimeString("id-ID")} ${l.text}`)].join("\n");
}
for (const mode of ["paper", "live"]) $(mode).onchange = async (e) => {
  const on = e.target.checked;
  if (!(on && mode === "live") || confirm("Aktifkan LIVE? Uang asli di wallet bot akan dipakai.")) await api(`/toggle?mode=${mode}&on=${on ? 1 : 0}`, "POST");
  api("/status");
};
$("reset").onclick = () => { if (confirm("Hapus riwayat paper dan reset saldo?")) api("/reset-paper", "POST"); };
$("go").onclick = () => { key = $("pw").value; sessionStorage.setItem("key", key); api("/status"); };
if (key) api("/status");
setInterval(() => { if (!$("app").hidden && !document.hidden) api("/status"); }, 5000);
