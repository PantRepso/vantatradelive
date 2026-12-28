// Tab Dokumen: teks transparansi. Bisa dibuka tanpa masuk (alamat #doc).
// Perbarui teks ini setiap kali cara kerja, data yang disimpan, atau hak akses berubah.
"use strict";
(() => {
const UPDATED = "2026-12-26";
const DOCS = {
id: { title: "Transparansi", updated: "Diperbarui", back: "Kembali", sections: [
["Apa itu VantaTrade", ["Bot simulasi (paper trading) untuk token Solana. Modal awal $1.000 adalah uang simulasi.", "Tidak ada transaksi uang asli, tidak meminta wallet, private key, atau seed phrase. Jangan pernah memberikannya kepada siapa pun yang mengaku dari VantaTrade."]],
["Cara bot memutuskan", ["Saat berjalan, bot memindai token dan menyaringnya menurut likuiditas, marketcap, aktivitas, dan skor.", "Sebelum membeli (simulasi), bot memeriksa RugCheck, sebaran pemegang dan dev, authority token, serta rute jual.", "Posisi keluar lewat take profit, stop loss, penjaga profit, batas waktu, atau dijual manual oleh pemilik."]],
["Cara hasil dihitung", ["Tiap beli dan jual dikenai biaya simulasi 1% ditambah perkiraan slippage.", "Harga dibaca berkala, bukan per transaksi. Eksekusi nyata bisa jauh berbeda."]],
["Sumber data dan layanan", ["DexScreener, GeckoTerminal, Jupiter, PumpPortal, RugCheck, dan RPC Solana (termasuk Helius bila diaktifkan). CoinGecko hanya bila diaktifkan.", "Ulasan AI dibuat oleh Workers AI, Groq, atau Gemini dari ringkasan hasil trade simulasi. Ulasan bisa keliru.", "Situs berjalan di Cloudflare Workers."]],
["Data yang disimpan", ["Di browser Anda: pilihan tema dan bahasa. Kata sandi pemilik atau penanda tamu disimpan sementara selama sesi tab.", "Di server, hanya bila notifikasi diaktifkan: alamat langganan push dan kunci enkripsinya. Tombol Matikan menghapusnya.", "Situs ini tidak memasang cookie, iklan, atau pelacak analitik. Cloudflare sebagai penyedia hosting dapat mencatat data teknis permintaan."]],
["Hak akses", ["Pemilik (dengan kata sandi): akses penuh.", "Tamu: melihat dashboard, mengunduh CSV riwayat dan sinyal bayangan, serta mengatur notifikasi perangkatnya sendiri. Tidak bisa mengendalikan bot atau mengubah pengaturan.", "Notifikasi tamu dibatasi 5 perangkat. Perangkat tamu terlama dapat digantikan yang baru."]],
["Risiko dan batasan", ["Ini bukan saran keuangan atau ajakan membeli token apa pun.", "Lolos saringan bukan berarti aman. Token meme bisa kehilangan seluruh nilainya.", "Hasil simulasi tidak menjamin hasil di masa depan. Data pihak ketiga bisa terlambat, salah, atau tidak tersedia."]] ] },
en: { title: "Transparency", updated: "Updated", back: "Back", sections: [
["What VantaTrade is", ["A paper-trading bot for Solana tokens. The $1,000 starting capital is simulated money.", "No real-money transactions, and no wallet, private key or seed phrase is ever requested. Never give these to anyone claiming to be VantaTrade."]],
["How the bot decides", ["While running, the bot scans tokens and filters them by liquidity, market cap, activity and score.", "Before a simulated buy it checks RugCheck, holder and dev distribution, token authorities and the sell route.", "Positions exit by take profit, stop loss, profit guard, time limit, or a manual sale by the owner."]],
["How results are calculated", ["Each buy and sell carries a simulated 1% fee plus estimated slippage.", "Prices are read periodically, not per transaction. Real execution can differ greatly."]],
["Data sources and services", ["DexScreener, GeckoTerminal, Jupiter, PumpPortal, RugCheck and Solana RPC (including Helius if enabled). CoinGecko only if enabled.", "The AI review is written by Workers AI, Groq or Gemini from a summary of simulated trades. It can be wrong.", "The site runs on Cloudflare Workers."]],
["Data that is stored", ["In your browser: theme and language. The owner password or guest marker is kept temporarily for the tab session.", "On the server, only if you enable notifications: the push subscription address and its encryption keys. Disable removes them.", "This site sets no cookies, ads or analytics trackers. Cloudflare, as host, may log technical request data."]],
["Access levels", ["Owner (with password): full access.", "Guest: view the dashboard, download the trade and shadow-signal CSVs, and manage notifications on their own device. Cannot control the bot or change settings.", "Guest notifications are limited to 5 devices. The oldest guest device may be replaced by a new one."]],
["Risks and limits", ["This is not financial advice or an invitation to buy any token.", "Passing the filters does not mean a token is safe. Meme tokens can lose all their value.", "Simulated results do not guarantee future results. Third-party data can be late, wrong or unavailable."]] ] },
zh: { title: "透明度说明", updated: "更新日期", back: "返回", sections: [
["VantaTrade 是什么", ["一个针对 Solana 代币的模拟交易机器人。$1,000 初始资金为模拟资金。", "不进行任何真实资金交易，也绝不索要钱包、私钥或助记词。请勿向任何自称 VantaTrade 的人提供这些信息。"]],
["机器人如何决策", ["运行时扫描代币，并按流动性、市值、活跃度和评分筛选。", "模拟买入前会检查 RugCheck、持有人与开发者分布、代币权限和卖出路径。", "持仓通过止盈、止损、利润守护、超时或所有者手动卖出而平仓。"]],
["结果如何计算", ["每次买卖计入 1% 模拟手续费和预估滑点。", "价格为定期读取，并非逐笔成交。实际成交可能差异很大。"]],
["数据来源与服务", ["DexScreener、GeckoTerminal、Jupiter、PumpPortal、RugCheck 和 Solana RPC（启用时包括 Helius）。CoinGecko 仅在启用时使用。", "AI 点评由 Workers AI、Groq 或 Gemini 根据模拟交易摘要生成，可能有误。", "本站运行于 Cloudflare Workers。"]],
["存储的数据", ["您的浏览器中：主题和语言。所有者密码或访客标记仅在标签页会话期间暂存。", "服务器上（仅当启用通知时）：推送订阅地址及其加密密钥。点击停用即删除。", "本站不设置 Cookie、广告或分析追踪器。托管方 Cloudflare 可能记录请求的技术数据。"]],
["访问权限", ["所有者（需密码）：完全访问。", "访客：查看控制台、下载交易和影子信号 CSV、管理本设备通知。不能控制机器人或修改设置。", "访客通知限 5 台设备，最早的访客设备可能被新设备替换。"]],
["风险与局限", ["本站内容不是投资建议，也不邀请您购买任何代币。", "通过筛选不代表安全。Meme 代币可能归零。", "模拟结果不保证未来表现。第三方数据可能延迟、错误或不可用。"]] ] },
es: { title: "Transparencia", updated: "Actualizado", back: "Volver", sections: [
["Qué es VantaTrade", ["Un bot de simulación (paper trading) para tokens de Solana. El capital inicial de $1.000 es dinero simulado.", "No hay transacciones con dinero real ni se pide wallet, clave privada o frase semilla. Nunca se las des a nadie que diga ser VantaTrade."]],
["Cómo decide el bot", ["Al funcionar, escanea tokens y los filtra por liquidez, capitalización, actividad y puntuación.", "Antes de una compra simulada revisa RugCheck, la distribución de holders y del dev, los permisos del token y la ruta de venta.", "Las posiciones se cierran por toma de ganancias, stop loss, guardián, límite de tiempo o venta manual del propietario."]],
["Cómo se calculan los resultados", ["Cada compra y venta incluye una comisión simulada del 1% y un deslizamiento estimado.", "Los precios se leen periódicamente, no por transacción. La ejecución real puede ser muy distinta."]],
["Fuentes de datos y servicios", ["DexScreener, GeckoTerminal, Jupiter, PumpPortal, RugCheck y RPC de Solana (incluido Helius si está activado). CoinGecko solo si está activado.", "La reseña de IA la escriben Workers AI, Groq o Gemini a partir de un resumen de operaciones simuladas. Puede equivocarse.", "El sitio funciona en Cloudflare Workers."]],
["Datos que se guardan", ["En tu navegador: tema e idioma. La contraseña del propietario o la marca de invitado se guardan solo durante la sesión de la pestaña.", "En el servidor, solo si activas notificaciones: la dirección de suscripción push y sus claves. Desactivar las borra.", "El sitio no usa cookies, anuncios ni rastreadores. Cloudflare, como proveedor, puede registrar datos técnicos de las solicitudes."]],
["Niveles de acceso", ["Propietario (con contraseña): acceso total.", "Invitado: ve el panel, descarga los CSV de operaciones y señales, y gestiona las notificaciones de su dispositivo. No puede controlar el bot ni cambiar ajustes.", "Las notificaciones de invitados se limitan a 5 dispositivos. El más antiguo puede ser reemplazado."]],
["Riesgos y límites", ["Esto no es asesoría financiera ni una invitación a comprar ningún token.", "Pasar los filtros no significa que sea seguro. Los tokens meme pueden perder todo su valor.", "Los resultados simulados no garantizan resultados futuros. Los datos de terceros pueden llegar tarde, ser erróneos o faltar."]] ] },
};

const t = DOCS[window.LANG] || DOCS.id;
const make = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e; };
const box = document.getElementById("doc"), button = document.getElementById("doc-open");
const close = () => { window.history.replaceState(null, "", location.pathname + location.search); show(); };
function show() {
  const on = location.hash === "#doc";
  document.body.classList.toggle("reading", on);
  box.hidden = !on;
  button.setAttribute("aria-pressed", String(on));
  if (on) window.scrollTo({ top: 0 });
  else dispatchEvent(new Event("resize")); // grafik digambar ulang setelah tampil lagi
}

const back = make("button", "← " + t.back);
back.type = "button"; back.onclick = close;
box.append(back, make("h2", t.title), make("p", `${t.updated}: ${UPDATED}`));
for (const [heading, lines] of t.sections) {
  const card = make("article"), list = make("ul");
  list.append(...lines.map((line) => make("li", line)));
  card.append(make("h3", heading), list);
  box.append(card);
}
button.onclick = () => { if (location.hash === "#doc") close(); else location.hash = "doc"; };
document.getElementById("logout").addEventListener("click", close);
addEventListener("hashchange", show);
if (location.hash === "#doc") show();
})();
