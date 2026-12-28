// Pilihan bahasa per perangkat (localStorage). Bahasa Indonesia adalah teks asli; bahasa lain diterjemahkan
// di browser. Dipakai juga oleh service worker untuk notifikasi.
// Format tiap baris: Indonesia | English | 中文 | Español. {1}, {2} = bagian yang berubah-ubah.
"use strict";
(() => {
const LANGS = { id: "id-ID", en: "en-US", zh: "zh-CN", es: "es-ES" };
const page = typeof document !== "undefined";
let lang = "id";
try { lang = (page ? localStorage.getItem("lang") : new URL(self.location.href).searchParams.get("lang")) || "id"; } catch { /* diblokir */ }
if (!LANGS[lang]) lang = "id";
self.LANG = lang;
self.LOCALE = LANGS[lang];

const TABLE = `
atau|or|或|o
Masuk sebagai tamu|Continue as guest|以访客身份进入|Entrar como invitado
Tanpa kata sandi. Hanya bisa melihat dan mengaktifkan notifikasi.|No password. View only, plus notifications.|无需密码。仅可查看和启用通知。|Sin contraseña. Solo ver y activar notificaciones.
Anda masuk sebagai tamu. Yang bisa diatur hanya notifikasi di perangkat ini.|You are a guest. Only this device's notifications can be changed.|您是访客，只能设置本设备的通知。|Eres invitado. Solo puedes cambiar las notificaciones de este dispositivo.
Belum ada posisi.|No positions yet.|暂无持仓。|Aún no hay posiciones.
mode tamu hanya bisa melihat|guest mode is view only|访客模式仅可查看|el modo invitado es solo lectura
Dokumen|Docs|文档|Docs
Tema|Theme|主题|Tema
Keluar|Log out|退出|Salir
Bahasa|Language|语言|Idioma
VantaTrade · simulasi · log dulu|VantaTrade · simulation · log first|VantaTrade · 模拟 · 先记录|VantaTrade · simulación · primero el registro
Bot ini hanya memakai uang simulasi. Masukkan kata sandi yang Anda set di Cloudflare.|This bot uses simulated money only. Enter the password you set in Cloudflare.|本机器人仅使用模拟资金。请输入您在 Cloudflare 设置的密码。|Este bot solo usa dinero simulado. Ingresa la contraseña que configuraste en Cloudflare.
Kata sandi dashboard|Dashboard password|控制台密码|Contraseña del panel
Masuk|Sign in|登录|Entrar
Mulai bot|Start bot|启动机器人|Iniciar bot
Jeda pembelian|Pause buying|暂停买入|Pausar compras
setiap trade punya alasan|every trade has a reason|每笔交易都有理由|cada operación tiene un motivo
menunggu data|waiting for data|等待数据|esperando datos
saldo|balance|余额|saldo
trade|trades|交易|operaciones
menang|wins|盈利|ganadas
kalah|losses|亏损|perdidas
Brain|Brain|大脑|Cerebro
Pemindai|Scanner|扫描器|Escáner
Riwayat|History|历史|Historial
Analitik|Analytics|分析|Analítica
Atur|Settings|设置|Ajustes
Jual semua|Sell all|全部卖出|Vender todo
Ketuk lagi: jual semua|Tap again: sell all|再点一次：全部卖出|Toca otra vez: vender todo
Alur langsung · pindai → cek → ukur → eksekusi → log|Live flow · scan → check → size → execute → log|实时流程 · 扫描 → 检查 → 定量 → 执行 → 记录|Flujo en vivo · escanear → revisar → dimensionar → ejecutar → registrar
Alur cek keamanan, ukuran, dan eksekusi|Safety check, sizing and execution flow|安全检查、仓位与执行流程|Flujo de seguridad, tamaño y ejecución
CEK RUG|RUG CHECK|跑路检查|ANTI-RUG
EKSEKUSI|EXECUTE|执行|EJECUTAR
lolos → ukur → beli|pass → size → buy|通过 → 定量 → 买入|pasa → dimensiona → compra
Tersaring|Filtered|已过滤|Filtrados
token berbahaya|risky tokens|风险代币|tokens peligrosos
Sizer|Sizer|仓位器|Dimensionador
Logger|Logger|记录器|Registrador
ada alasannya|with reasons|附带理由|con motivo
Equity|Equity|权益|Capital
penutupan terakhir|last close|最近平仓|último cierre
menunggu|waiting|等待中|esperando
Posisi terbuka|Open positions|持仓|Posiciones abiertas
Token|Token|代币|Token
Untung/rugi|Profit/loss|盈亏|Ganancia/pérdida
Harga|Price|价格|Precio
Penjaga|Guard|守护|Guardián
Arah turun|Downside signal|下跌信号|Señal bajista
Stop / target|Stop / target|止损 / 目标|Stop / objetivo
Lama|Held|持有时长|Duración
Belum ada posisi. Tekan tombol bulat di atas untuk menjalankan bot.|No positions yet. Press the round button above to run the bot.|暂无持仓。点击上方圆形按钮启动机器人。|Aún no hay posiciones. Pulsa el botón redondo de arriba para iniciar el bot.
Agen|Agents|代理|Agentes
8 aktif|8 active|8 个运行中|8 activos
Trade · masuk vs keluar|Trade · entry vs exit|交易 · 买入与卖出|Operación · entrada y salida
terbuka|open|持仓中|abierta
ditutup|closed|已平仓|cerrada
kosong|empty|空|vacío
Belum ada trade.|No trades yet.|暂无交易。|Aún no hay operaciones.
masuk|entry|买入|entrada
masuk {1}|entry {1}|买入 {1}|entrada {1}
kini|now|现价|actual
keluar|exit|卖出|salida
slip|slip|滑点|deslizamiento
ukuran|size|仓位|tamaño
alasan:|reason:|理由：|motivo:
alasan: {1}|reason: {1}|理由：{1}|motivo: {1}
keluar:|exit:|卖出：|salida:
rencana {1}, penjaga {2}|plan {1}, guard {2}|计划 {1}，守护 {2}|plan {1}, guardián {2}
Hasil · awal vs sekarang|Result · start vs now|结果 · 起始与当前|Resultado · inicio y ahora
AWAL|START|起始|INICIO
KINI|NOW|当前|AHORA
hari ini {1}|today {1}|今日 {1}|hoy {1}
{1} menang / {2} kalah|{1} wins / {2} losses|{1} 胜 / {2} 负|{1} ganadas / {2} perdidas
Kurva ekuitas simulasi|Simulated equity curve|模拟权益曲线|Curva de capital simulado
Data terakhir:|Last data:|最新数据：|Últimos datos:
· token dipantau:|· tokens watched:|· 监控代币：|· tokens vigilados:
Modal awal {1}|Starting capital {1}|初始资金 {1}|Capital inicial {1}
Sejak {1}. Geser di atas grafik untuk melihat nilai.|Since {1}. Hover over the chart to see values.|自 {1} 起。在图表上滑动查看数值。|Desde {1}. Desliza sobre el gráfico para ver valores.
Grafik terisi seiring bot berjalan (titik baru tiap 10 menit dan tiap trade selesai).|The chart fills as the bot runs (a new point every 10 minutes and on each closed trade).|图表随机器人运行逐步填充（每 10 分钟及每笔交易完成时新增一点）。|El gráfico se llena mientras el bot funciona (un punto cada 10 minutos y en cada operación cerrada).
Log|Log|日志|Registro
→ baca alasannya|→ read the reasons|→ 查看理由|→ lee los motivos
Belum ada catatan.|No entries yet.|暂无记录。|Aún no hay entradas.
BELI|BUY|买入|COMPRA
KELUAR|EXIT|卖出|SALIDA
TOLAK|REJECT|拒绝|RECHAZO
INFO|INFO|信息|INFO
tidak dibeli|not bought|未买入|no comprado
berjalan|running|运行中|en marcha
dijeda|paused|已暂停|en pausa
Langsung|Live|实时|En vivo
Menyambung ulang|Reconnecting|重新连接中|Reconectando
Dijeda. Posisi terbuka tetap dijaga sampai keluar.|Paused. Open positions are still guarded until they exit.|已暂停。现有持仓仍会守护直至卖出。|En pausa. Las posiciones abiertas se siguen protegiendo hasta cerrar.
Dijeda. Bot tidak membeli apa pun.|Paused. The bot is not buying anything.|已暂停。机器人不买入任何代币。|En pausa. El bot no está comprando nada.
Berjalan. Mencari token yang lolos saringan.|Running. Looking for tokens that pass the filters.|运行中。正在寻找通过筛选的代币。|En marcha. Buscando tokens que pasen los filtros.
Berjalan, tetapi tidak membeli: {1} ({2} lagi).|Running, but not buying: {1} ({2} left).|运行中，但不买入：{1}（剩余 {2}）。|En marcha, pero sin comprar: {1} (quedan {2}).
Berjalan, tetapi tidak membeli: {1}.|Running, but not buying: {1}.|运行中，但不买入：{1}。|En marcha, pero sin comprar: {1}.
batas rugi harian tercapai|daily loss limit reached|已达每日亏损上限|límite de pérdida diaria alcanzado
jeda setelah rugi beruntun|cooling off after a losing streak|连亏后冷却中|pausa tras pérdidas consecutivas
kas tidak cukup|not enough cash|现金不足|efectivo insuficiente
{1} dtk|{1} s|{1} 秒|{1} s
{1} mnt|{1} min|{1} 分钟|{1} min
{1} jam|{1} h|{1} 小时|{1} h
{1} lalu|{1} ago|{1}前|hace {1}
dicek {1}|checked {1}|已检查 {1}|revisados {1}
beli {1}%|buy {1}%|买入 {1}%|compra {1}%
beli {1}|buy {1}|买入 {1}|compra {1}
vol {1}|vol {1}|成交量 {1}|vol {1}
TERSARING {1}|FILTERED {1}|已过滤 {1}|FILTRADO {1}
{1} per posisi|{1} per position|每仓 {1}|{1} por posición
line #{1}|line #{1}|第 {1} 行|línea #{1}
SCANNER|SCANNER|扫描器|ESCÁNER
PINDAI|SCANNING|扫描中|ESCANEANDO
DIAM|IDLE|空闲|INACTIVO
token baru + lonjakan volume|new tokens + volume spikes|新代币 + 成交量激增|tokens nuevos + picos de volumen
hanya menandai, tidak membeli|only flags, never buys|仅标记，不买入|solo marca, no compra
{1} token dipantau|{1} tokens watched|监控 {1} 个代币|{1} tokens vigilados
BLOKIR|BLOCKING|拦截|BLOQUEANDO
SIAGA|STANDBY|待命|EN ESPERA
menyaring token mencurigakan|filters suspicious tokens|过滤可疑代币|filtra tokens sospechosos
tidak ada beli sebelum lolos|no buy before passing|未通过不买入|no se compra sin aprobar
terakhir tolak {1}|last rejected {1}|最近拒绝 {1}|último rechazo {1}
belum ada penolakan|no rejections yet|暂无拒绝|sin rechazos aún
SIZER|SIZER|仓位器|DIMENSIONADOR
SIAP|READY|就绪|LISTO
PENUH|FULL|已满|LLENO
ukuran posisi dan batas risiko|position size and risk limits|仓位大小与风险限制|tamaño de posición y límites de riesgo
berhenti di batas rugi harian|stops at the daily loss limit|达到每日亏损上限即停止|se detiene en el límite diario de pérdida
{1} = {2} dari saldo|{1} = {2} of balance|{1} = 余额的 {2}|{1} = {2} del saldo
EXECUTOR|EXECUTOR|执行器|EJECUTOR
AKTIF|ACTIVE|活跃|ACTIVO
KOSONG|EMPTY|空仓|VACÍO
membuka dan menutup posisi|opens and closes positions|开仓和平仓|abre y cierra posiciones
slippage + biaya dihitung|slippage + fees included|计入滑点和费用|incluye deslizamiento y comisiones
terakhir beli {1}|last bought {1}|最近买入 {1}|última compra {1}
belum membeli|nothing bought yet|尚未买入|aún sin compras
PENJAGA|GUARD|守护者|GUARDIÁN
WASPADA|ALERT|警戒|ALERTA
JAGA|GUARDING|守护中|VIGILANDO
membaca arah: volume + beli/jual|reads direction: volume + buys/sells|判断方向：成交量 + 买卖|lee la dirección: volumen + compras/ventas
untung dikunci sebelum jadi rugi|locks profit before it turns to loss|在转亏前锁定利润|asegura la ganancia antes de que sea pérdida
otomatis → {1}|auto → {1}|自动 → {1}|auto → {1}
mode {1}|mode {1}|模式 {1}|modo {1}
{1} posisi terkunci|{1} locked positions|{1} 个已锁定持仓|{1} posiciones aseguradas
LOGGER|LOGGER|记录器|REGISTRADOR
TULIS|WRITING|记录中|ESCRIBIENDO
mencatat setiap keputusan|records every decision|记录每个决定|registra cada decisión
tidak ada trade tanpa alasan|no trade without a reason|无理由不交易|ninguna operación sin motivo
{1} baris|{1} lines|{1} 行|{1} líneas
EQUITY|EQUITY|权益|CAPITAL
NAIK|UP|上涨|SUBE
TURUN|DOWN|下跌|BAJA
saldo dan kurva|balance and curve|余额与曲线|saldo y curva
diperbarui tiap penutupan|updated on every close|每次平仓更新|se actualiza en cada cierre
ANDA|YOU|您|TÚ
MEMBACA|READING|阅读中|LEYENDO
membaca log dan memutuskan|reads the log and decides|阅读日志并决策|lee el registro y decide
uang di sini masih simulasi|money here is still simulated|此处资金仍为模拟|aquí el dinero es simulado
syarat minimum terpenuhi|minimum criteria met|已满足最低条件|requisitos mínimos cumplidos
belum layak uang asli|not ready for real money|尚不适合真实资金|aún no apto para dinero real
kunci {1}|lock {1}|锁定 {1}|bloqueo {1}
mati|off|关闭|apagado
belum aktif|not armed|未启动|sin activar
puncak {1}|peak {1}|峰值 {1}|máximo {1}
data beli sepi|little buy data|买盘数据稀少|pocos datos de compra
trailing aktif|trailing active|移动止损已启动|trailing activo
target {1}|target {1}|目标 {1}|objetivo {1}
Menjual…|Selling…|卖出中…|Vendiendo…
Yakin jual|Confirm sell|确认卖出|Confirmar venta
Jual|Sell|卖出|Vender
kebangkitan|revival|复苏|resurgimiento
eksplorasi|exploration|探索|exploración
{1} (eksplorasi)|{1} (exploration)|{1}（探索）|{1} (exploración)
data {1}|data {1}|数据 {1}|datos {1}
Jenis pemindaian|Scan type|扫描类型|Tipo de escaneo
Koin Baru|New Coins|新币|Monedas nuevas
Website|Website|网站|Sitio web
Kebangkitan|Revival|复苏|Resurgimiento
Danger|Danger|危险|Peligro
Koin baru|New coins|新币|Monedas nuevas
Hanya yang lolos saringan|Only tokens that pass|仅显示通过筛选的|Solo los que pasan
Dipindai pukul {1}.|Scanned at {1}.|扫描时间 {1}。|Escaneado a las {1}.
{1} dari {2} token teratas lolos saringan.|{1} of the top {2} tokens pass the filters.|前 {2} 个代币中有 {1} 个通过筛选。|{1} de los {2} primeros tokens pasan los filtros.
Ambang skor {1}.|Score threshold {1}.|评分门槛 {1}。|Umbral de puntuación {1}.
5 menit|5 min|5 分钟|5 min
Marketcap|Market cap|市值|Capitalización
Likuiditas|Liquidity|流动性|Liquidez
Volume 5 mnt|Volume 5 min|5 分钟成交量|Volumen 5 min
Beli / jual|Buys / sells|买 / 卖|Compras / ventas
Umur|Age|存在时间|Edad
Skor|Score|评分|Puntuación
Status|Status|状态|Estado
Belum ada data pindai. Pemindai berjalan saat bot aktif.|No scan data yet. The scanner runs while the bot is active.|暂无扫描数据。机器人启动后扫描器运行。|Aún no hay datos. El escáner funciona con el bot activo.
Proyek: punya website dan akun X|Projects: with website and X account|项目：拥有网站和 X 账号|Proyectos: con sitio web y cuenta X
Isi website dinilai otomatis dari teksnya, bukan dicoba. Buka dan periksa sendiri sebelum percaya.|Websites are judged automatically from their text, not tested. Open and check them yourself before trusting.|网站内容仅按文字自动评估，未实际试用。请自行打开核查后再相信。|Los sitios se evalúan automáticamente por su texto, sin probarlos. Ábrelos y compruébalos antes de confiar.
X|X|X|X
Isi website|Website content|网站内容|Contenido del sitio
Belum ada token dengan website dan akun X.|No tokens with a website and X account yet.|暂无同时拥有网站和 X 账号的代币。|Aún no hay tokens con sitio web y cuenta X.
Kebangkitan (umur 1 jam sampai 30 hari)|Revival (1 hour to 30 days old)|复苏（1 小时至 30 天）|Resurgimiento (de 1 hora a 30 días)
Lonjakan vol|Vol spike|量能激增|Pico de vol.
Beli|Buys|买入|Compras
1 jam|1 h|1 小时|1 h
Belum ada token yang dipantau jalur Kebangkitan.|No tokens watched by the Revival lane yet.|复苏通道暂无监控代币。|El carril Resurgimiento aún no vigila tokens.
Danger: ramai tetapi gagal cek keamanan|Danger: busy but failed safety checks|危险：热度高但未通过安全检查|Peligro: con actividad pero sin pasar la seguridad
Risiko rug sangat tinggi. Bot tidak membeli koin di daftar ini.|Very high rug risk. The bot does not buy coins on this list.|跑路风险极高。机器人不会买入此列表中的币。|Riesgo de rug muy alto. El bot no compra monedas de esta lista.
Dari {1} koin di daftar (24 jam terakhir): {2} sempat naik 2x sejak ditandai, {3} kini turun 80% atau lebih.|Of {1} coins listed (last 24 h): {2} reached 2x since flagged, {3} are now down 80% or more.|列表中 {1} 个币（近 24 小时）：{2} 个自标记后曾涨至 2 倍，{3} 个现已下跌 80% 以上。|De {1} monedas en la lista (últimas 24 h): {2} llegaron a 2x desde que se marcaron, {3} han caído 80% o más.
Sejak ditandai|Since flagged|标记以来|Desde marcado
MC kini|MC now|当前市值|MC actual
MC saat ditandai|MC when flagged|标记时市值|MC al marcar
Dev / 10 teratas|Dev / top 10|开发者 / 前 10|Dev / top 10
Ditandai|Flagged|标记时间|Marcado
Alasan|Reason|原因|Motivo
Belum ada koin yang ditandai.|No coins flagged yet.|暂无被标记的币。|Aún no hay monedas marcadas.
Riwayat trade|Trade history|交易历史|Historial de operaciones
Unduh CSV|Download CSV|下载 CSV|Descargar CSV
Ketuk baris untuk melihat detail. Menampilkan hingga 300 trade terakhir.|Tap a row for details. Shows up to the last 300 trades.|点击行查看详情。最多显示最近 300 笔交易。|Toca una fila para ver detalles. Muestra hasta las últimas 300 operaciones.
Hasil|Result|结果|Resultado
PnL|PnL|盈亏|PnL
Marketcap masuk|Entry market cap|买入市值|MC de entrada
Marketcap keluar|Exit market cap|卖出市值|MC de salida
Alasan keluar|Exit reason|卖出原因|Motivo de salida
Waktu|Time|时间|Hora
Belum ada trade selesai.|No closed trades yet.|暂无已完成交易。|Aún no hay operaciones cerradas.
Performa|Performance|表现|Rendimiento
Total PnL terealisasi|Total realized PnL|已实现总盈亏|PnL realizado total
Jumlah trade|Number of trades|交易笔数|Número de operaciones
Persentase menang|Win rate|胜率|Tasa de acierto
Rata-rata per trade|Average per trade|每笔平均|Media por operación
Profit factor|Profit factor|盈利因子|Factor de beneficio
Penurunan terburuk|Max drawdown|最大回撤|Máxima caída
Trade terbaik|Best trade|最佳交易|Mejor operación
Trade terburuk|Worst trade|最差交易|Peor operación
Rata-rata lama pegang|Average holding time|平均持有时长|Tiempo medio de tenencia
Kebangkitan: sinyal bayangan|Revival: shadow signals|复苏：影子信号|Resurgimiento: señales en sombra
{1} dari {2} sinyal selesai, menang {3}, rata-rata bersih {4}.|{1} of {2} signals finished, won {3}, average net {4}.|{2} 个信号中完成 {1} 个，胜率 {3}，平均净收益 {4}。|{1} de {2} señales terminadas, ganadas {3}, media neta {4}.
{1} dari {2} sinyal selesai.|{1} of {2} signals finished.|{2} 个信号中完成 {1} 个。|{1} de {2} señales terminadas.
{1} sedang diukur, {2} token dipantau.|{1} being measured, {2} tokens watched.|{1} 个测量中，监控 {2} 个代币。|{1} en medición, {2} tokens vigilados.
Modal Kebangkitan aktif.|Revival capital is on.|复苏通道资金已启用。|Capital de Resurgimiento activado.
Syarat terpenuhi: modal bisa diaktifkan di tab Atur.|Criteria met: capital can be enabled in Settings.|条件已满足：可在设置中启用资金。|Requisitos cumplidos: puedes activar el capital en Ajustes.
Mode bayangan: saldo tidak tersentuh.|Shadow mode: balance is untouched.|影子模式：不动用余额。|Modo sombra: no se toca el saldo.
Keluar: {1}.|Exit: {1}.|退出规则：{1}。|Salida: {1}.
Model kedua belajar dari {1} sampel.|The second model has learned from {1} samples.|第二模型已从 {1} 个样本学习。|El segundo modelo aprendió de {1} muestras.
Hasil bersih|Net result|净收益|Resultado neto
Keterangan|Notes|说明|Detalle
Belum ada sinyal.|No signals yet.|暂无信号。|Aún no hay señales.
Unduh sinyal bayangan|Download shadow signals|下载影子信号|Descargar señales en sombra
Proyek: sinyal bayangan|Projects: shadow signals|项目：影子信号|Proyectos: señales en sombra
Separuh dijual di 2x, sisanya keluar bila turun 35% dari puncak; stop loss −35% sebelum 2x.|Half is sold at 2x, the rest exits on a 35% drop from peak; stop loss −35% before 2x.|2 倍时卖出一半，其余从峰值回落 35% 时卖出；达 2 倍前止损 −35%。|La mitad se vende en 2x, el resto sale al caer 35% del máximo; stop loss −35% antes de 2x.
Selesai {1} dari {2} sinyal yang dibutuhkan untuk menilai; menang {3}, rata-rata bersih {4}.|{1} of {2} signals needed for a verdict finished; won {3}, average net {4}.|评估所需 {2} 个信号已完成 {1} 个；胜率 {3}，平均净收益 {4}。|{1} de {2} señales necesarias terminadas; ganadas {3}, media neta {4}.
Selesai {1} dari {2} sinyal yang dibutuhkan untuk menilai.|{1} of {2} signals needed for a verdict finished.|评估所需 {2} 个信号已完成 {1} 个。|{1} de {2} señales necesarias terminadas.
Dipantau: {1} token.|Watching: {1} tokens.|监控中：{1} 个代币。|Vigilando: {1} tokens.
Puncak|Peak|峰值|Máximo
Belum ada sinyal proyek.|No project signals yet.|暂无项目信号。|Aún no hay señales de proyectos.
berjalan, separuh sudah dijual|running, half already sold|运行中，已卖出一半|en marcha, mitad vendida
Win rate per jalur dan sumber temuan|Win rate by lane and source|按通道和来源统计胜率|Acierto por carril y fuente
Jalur · sumber|Lane · source|通道 · 来源|Carril · fuente
Sampel|Samples|样本|Muestras
Menang|Wins|胜|Ganadas
Rata-rata bersih|Average net|平均净收益|Media neta
Belum ada trade atau sinyal selesai.|No finished trades or signals yet.|暂无已完成的交易或信号。|Aún no hay operaciones ni señales terminadas.
baru|new|新币|nuevas
bangkit|revival|复苏|resurgimiento
bangkit (bayangan)|revival (shadow)|复苏（影子）|resurgimiento (sombra)
proyek (bayangan)|projects (shadow)|项目（影子）|proyectos (sombra)
website + X|website + X|网站 + X|web + X
tidak diketahui|unknown|未知|desconocido
bekas koin baru|former new coin|原新币|antes moneda nueva
jupiter organik|jupiter organic|jupiter 自然热度|jupiter orgánico
jupiter baru|jupiter new|jupiter 新币|jupiter nuevos
dexscreener profil|dexscreener profile|dexscreener 资料|dexscreener perfil
gecko baru|gecko new|gecko 新池|gecko nuevos
Corong penolakan|Rejection funnel|淘汰漏斗|Embudo de rechazo
Jumlah token gugur per saringan pada pindaian terakhir.|Tokens dropped by each filter in the last scan.|最近一次扫描中各筛选淘汰的代币数。|Tokens descartados por cada filtro en el último escaneo.
Saringan|Filter|筛选条件|Filtro
Belum ada pindaian.|No scans yet.|尚未扫描。|Aún no hay escaneos.
Status sumber data|Data source status|数据源状态|Estado de las fuentes
Sumber|Source|来源|Fuente
Sukses terakhir|Last success|最近成功|Último éxito
normal|OK|正常|normal
Belum ada permintaan sejak server terakhir aktif.|No requests since the server last woke.|服务器上次启动以来暂无请求。|Sin solicitudes desde que el servidor se activó.
Penjaga profit: mana yang paling berguna|Profit guard: which works best|利润守护：哪种最有效|Guardián de ganancias: cuál rinde más
Setiap posisi disimulasikan dengan semua mode sekaligus, dan baru dihitung setelah semuanya selesai, jadi sampelnya sama. Baris "Mati" adalah perilaku tanpa penjaga.|Every position is simulated under all modes at once and counted only after all finish, so samples match. The "Off" row is behaviour without a guard.|每个持仓同时按所有模式模拟，全部结束后才计入，因此样本一致。“关闭”一行表示无守护。|Cada posición se simula con todos los modos a la vez y solo cuenta al terminar todos, así las muestras son iguales. La fila "Apagado" es sin guardián.
Mode|Mode|模式|Modo
Mati|Off|关闭|Apagado
Longgar|Loose|宽松|Flexible
Seimbang|Balanced|均衡|Equilibrado
Ketat|Strict|严格|Estricto
Otomatis (AI memilih)|Auto (AI chooses)|自动（AI 选择）|Automático (elige la IA)
Radar pelemahan (AI)|Weakness radar (AI)|走弱雷达（AI）|Radar de debilidad (IA)
Sudah belajar dari {1} kejadian, tebakannya benar {2}.|Learned from {1} events, guesses right {2}.|已从 {1} 个事件学习，判断正确率 {2}。|Aprendió de {1} eventos, acierta {2}.
Sudah belajar dari {1} kejadian.|Learned from {1} events.|已从 {1} 个事件学习。|Aprendió de {1} eventos.
Batang lebih panjang = sinyal itu lebih dipercaya sebagai tanda harga akan turun.|A longer bar = that signal is trusted more as a sign the price will fall.|条越长 = 该信号越被视为价格下跌的征兆。|Barra más larga = más confianza en esa señal como aviso de caída.
Mode otomatis mulai memilih sendiri setelah tiap mode punya 30 sampel.|Auto mode starts choosing once every mode has 30 samples.|每种模式积累 30 个样本后，自动模式开始自行选择。|El modo automático elige cuando cada modo tiene 30 muestras.
dominasi jual|sell dominance|卖盘主导|dominio vendedor
pembeli kabur|buyers leaving|买家流失|compradores huyendo
volume surut|volume fading|成交量萎缩|volumen en caída
turun dari puncak|drop from peak|从峰值回落|caída desde máximo
arah harga|price direction|价格走向|dirección del precio
likuiditas turun|liquidity falling|流动性下降|liquidez a la baja
momentum|momentum|动量|impulso
arus beli|buy flow|买入流|flujo de compra
keramaian|activity|热度|actividad
likuiditas|liquidity|流动性|liquidez
volume|volume|成交量|volumen
keamanan|safety|安全性|seguridad
kesegaran|freshness|新鲜度|novedad
Kesiapan sebelum uang asli|Readiness before real money|动用真实资金前的准备度|Preparación antes de usar dinero real
Memenuhi syarat minimum|Meets the minimum criteria|满足最低条件|Cumple los requisitos mínimos
Belum layak|Not ready|尚未达标|Aún no apto
Minimal 100 trade|At least 100 trades|至少 100 笔交易|Mínimo 100 operaciones
Rata-rata per trade positif setelah biaya|Positive average per trade after fees|扣费后每笔平均为正|Media por operación positiva tras comisiones
Profit factor di atas 1,3|Profit factor above 1.3|盈利因子高于 1.3|Factor de beneficio mayor que 1,3
Penurunan terburuk di bawah 10% modal|Max drawdown below 10% of capital|最大回撤低于本金 10%|Máxima caída menor al 10% del capital
Ini hanya syarat minimum dari hasil simulasi, bukan jaminan untung.|These are only minimum criteria from simulation, not a profit guarantee.|这只是模拟结果的最低条件，不保证盈利。|Son solo requisitos mínimos de la simulación, no garantizan ganancias.
Balapan profil TP/SL|TP/SL profile race|止盈/止损方案对比|Carrera de perfiles TP/SL
Profil|Profile|方案|Perfil
Trailing +40, ikut 18%|Trailing +40, trail 18%|移动止盈 +40，回撤 18%|Trailing +40, sigue 18%
Bobot agen penilai|Scoring agent weights|评分代理权重|Pesos de los agentes
Berubah sendiri dari hasil trade. Batang ke kanan mendukung beli, ke kiri menahan.|Adjusts itself from trade results. Bars to the right favour buying, to the left hold back.|根据交易结果自动调整。向右支持买入，向左抑制。|Se ajusta según los resultados. A la derecha apoya comprar, a la izquierda frena.
Model dan data latih|Model and training data|模型与训练数据|Modelo y datos de entrenamiento
{1} sampel selesai.|{1} samples finished.|已完成 {1} 个样本。|{1} muestras terminadas.
Model {1} parameter sudah belajar dari {2} sampel.|The {1}-parameter model has learned from {2} samples.|{1} 参数模型已从 {2} 个样本学习。|El modelo de {1} parámetros aprendió de {2} muestras.
Rata-rata hasil bersih perkiraan: semua {1}, pilihan model {2}.|Estimated average net result: all {1}, model picks {2}.|预估平均净收益：全部 {1}，模型精选 {2}。|Resultado neto medio estimado: todos {1}, elegidos por el modelo {2}.
Model ikut menyaring entry.|The model helps filter entries.|模型参与筛选买入。|El modelo ayuda a filtrar entradas.
Model belum terbukti, belum ikut memutuskan.|The model is unproven and does not decide yet.|模型尚未验证，暂不参与决策。|El modelo aún no está probado y no decide.
Aliran PumpPortal tersambung.|PumpPortal stream connected.|PumpPortal 数据流已连接。|Flujo de PumpPortal conectado.
Aliran PumpPortal terputus.|PumpPortal stream disconnected.|PumpPortal 数据流已断开。|Flujo de PumpPortal desconectado.
Ulasan AI|AI review|AI 点评|Reseña de IA
Muncul setelah 10 trade selesai. Butuh Workers AI, Groq, atau Gemini.|Appears after 10 closed trades. Needs Workers AI, Groq or Gemini.|完成 10 笔交易后显示。需要 Workers AI、Groq 或 Gemini。|Aparece tras 10 operaciones cerradas. Requiere Workers AI, Groq o Gemini.
Notifikasi open dan close|Open and close notifications|开仓与平仓通知|Notificaciones de apertura y cierre
Memeriksa dukungan browser…|Checking browser support…|正在检查浏览器支持…|Comprobando compatibilidad…
Aktifkan notifikasi|Enable notifications|启用通知|Activar notificaciones
Kirim tes|Send test|发送测试|Enviar prueba
Matikan|Disable|停用|Desactivar
Aktif di perangkat ini. Notifikasi tetap masuk walau tab ditutup.|Enabled on this device. Notifications arrive even with the tab closed.|本设备已启用。关闭标签页也能收到通知。|Activadas en este dispositivo. Llegan aunque cierres la pestaña.
Belum aktif di perangkat ini.|Not enabled on this device yet.|本设备尚未启用。|Aún no activadas en este dispositivo.
Di iPhone/iPad: tambahkan dashboard ke Layar Utama (menu Bagikan), lalu buka dari ikon itu.|On iPhone/iPad: add the dashboard to the Home Screen (Share menu), then open it from that icon.|iPhone/iPad：通过分享菜单将控制台添加到主屏幕，再从图标打开。|En iPhone/iPad: añade el panel a la pantalla de inicio (menú Compartir) y ábrelo desde ese icono.
Browser ini tidak mendukung notifikasi push.|This browser does not support push notifications.|此浏览器不支持推送通知。|Este navegador no admite notificaciones push.
Notifikasi diblokir. Izinkan lewat ikon gembok di bilah alamat, lalu muat ulang.|Notifications are blocked. Allow them via the lock icon in the address bar, then reload.|通知已被阻止。请点击地址栏锁形图标允许后刷新。|Notificaciones bloqueadas. Permítelas con el candado de la barra de direcciones y recarga.
Gagal memeriksa notifikasi: {1}|Could not check notifications: {1}|检查通知失败：{1}|No se pudieron comprobar las notificaciones: {1}
Izin notifikasi belum diberikan.|Notification permission not granted.|尚未授予通知权限。|Permiso de notificaciones no concedido.
Mendaftarkan perangkat…|Registering device…|正在注册设备…|Registrando dispositivo…
Gagal mengaktifkan: {1}|Could not enable: {1}|启用失败：{1}|No se pudo activar: {1}
Gagal mematikan: {1}|Could not disable: {1}|停用失败：{1}|No se pudo desactivar: {1}
Tes terkirim. Notifikasi harus muncul dalam beberapa detik.|Test sent. A notification should appear within seconds.|测试已发送。通知应在几秒内出现。|Prueba enviada. La notificación debería aparecer en unos segundos.
Tes gagal: {1}|Test failed: {1}|测试失败：{1}|La prueba falló: {1}
Risiko, penjaga, dan saringan|Risk, guard and filters|风险、守护与筛选|Riesgo, guardián y filtros
Perubahan berlaku untuk entry berikutnya. Posisi yang sudah terbuka tetap memakai ukuran dan penjaga lamanya.|Changes apply to new entries. Open positions keep their old size and guard.|更改仅对新买入生效。现有持仓保留原仓位与守护。|Los cambios aplican a nuevas entradas. Las posiciones abiertas conservan tamaño y guardián.
Penjaga profit|Profit guard|利润守护|Guardián de ganancias
Mengunci untung dan keluar saat arah melemah|Locks profit and exits when momentum weakens|锁定利润，走弱时卖出|Asegura ganancias y sale si se debilita
Ukuran per trade ($)|Size per trade ($)|单笔仓位（$）|Tamaño por operación ($)
Uang simulasi untuk satu posisi|Simulated money per position|每个持仓的模拟资金|Dinero simulado por posición
Posisi maksimum|Maximum positions|最大持仓数|Máximo de posiciones
Jumlah posisi bersamaan|Positions held at once|同时持仓数量|Posiciones simultáneas
Batas rugi harian ($)|Daily loss limit ($)|每日亏损上限（$）|Límite de pérdida diaria ($)
Entry berhenti sampai hari berikutnya (UTC)|Entries stop until the next day (UTC)|停止买入至次日（UTC）|Se detienen las entradas hasta el día siguiente (UTC)
Rugi beruntun sebelum jeda|Losing streak before pause|暂停前连亏次数|Pérdidas seguidas antes de pausar
0 untuk mematikan|0 to disable|0 表示关闭|0 para desactivar
Lama jeda (menit)|Pause length (minutes)|暂停时长（分钟）|Duración de la pausa (min)
Setelah rugi beruntun|After a losing streak|连亏之后|Tras pérdidas seguidas
Lama pegang maksimum (menit)|Maximum holding time (minutes)|最长持有时间（分钟）|Tiempo máximo de tenencia (min)
Posisi dijual setelah batas ini|Position is sold after this limit|超过后卖出|La posición se vende al llegar a este límite
Ambang skor beli|Buy score threshold|买入评分门槛|Umbral de compra
0,3 sampai 0,9. Makin tinggi makin pilih-pilih|0.3 to 0.9. Higher is pickier|0.3 至 0.9，越高越挑剔|0,3 a 0,9. Más alto, más selectivo
Porsi eksplorasi|Exploration share|探索比例|Proporción de exploración
Bagian token di bawah ambang yang tetap dicoba untuk belajar|Share of below-threshold tokens still tried for learning|低于门槛仍尝试买入以供学习的比例|Parte de tokens bajo el umbral que se prueban para aprender
Likuiditas minimum ($)|Minimum liquidity ($)|最低流动性（$）|Liquidez mínima ($)
Pool lebih kecil diabaikan|Smaller pools are ignored|忽略更小的资金池|Se ignoran pools menores
Marketcap minimum ($)|Minimum market cap ($)|最低市值（$）|Capitalización mínima ($)
Marketcap maksimum ($)|Maximum market cap ($)|最高市值（$）|Capitalización máxima ($)
Untuk jalur Koin Baru|For the New Coins lane|用于新币通道|Para el carril Monedas nuevas
Jalur Koin Baru|New Coins lane|新币通道|Carril Monedas nuevas
Token di bawah 24 jam|Tokens under 24 hours old|24 小时以内的代币|Tokens con menos de 24 h
Jalur Kebangkitan|Revival lane|复苏通道|Carril Resurgimiento
Umur 1 jam sampai 30 hari, mode bayangan|1 hour to 30 days old, shadow mode|1 小时至 30 天，影子模式|De 1 h a 30 días, modo sombra
Modal untuk Kebangkitan|Capital for Revival|复苏通道资金|Capital para Resurgimiento
Terkunci sampai 100 sinyal dengan rata-rata bersih positif|Locked until 100 signals with positive average net|累计 100 个信号且平均净收益为正前锁定|Bloqueado hasta 100 señales con media neta positiva
Tidak (bayangan)|No (shadow)|否（影子）|No (sombra)
Ya, pakai saldo|Yes, use balance|是，使用余额|Sí, usar saldo
Jalur Proyek (website + X)|Projects lane (website + X)|项目通道（网站 + X）|Carril Proyectos (web + X)
Cek isi website, sinyal bayangan tanpa modal, notifikasi|Checks website content, shadow signals without capital, notifications|检查网站内容、无资金影子信号、通知|Revisa el sitio, señales sin capital, notificaciones
Hidup|On|开启|Encendido
Mode pesimis: slippage tambahan (%)|Pessimistic mode: extra slippage (%)|悲观模式：额外滑点（%）|Modo pesimista: deslizamiento extra (%)
0 = mati. Coba 1 sampai 3. Dikenakan saat beli dan jual|0 = off. Try 1 to 3. Applied on buys and sells|0 = 关闭。可试 1 至 3。买卖时均计入|0 = apagado. Prueba de 1 a 3. Se aplica al comprar y vender
Simpan pengaturan|Save settings|保存设置|Guardar ajustes
Pengaturan tersimpan|Settings saved|设置已保存|Ajustes guardados
Data dan cadangan|Data and backup|数据与备份|Datos y copia de seguridad
Unduh data latih|Download training data|下载训练数据|Descargar datos de entrenamiento
Unduh cadangan|Download backup|下载备份|Descargar copia
Pulihkan cadangan|Restore backup|恢复备份|Restaurar copia
Jeda bot dan tutup semua posisi sebelum memulihkan cadangan.|Pause the bot and close all positions before restoring.|恢复备份前请暂停机器人并平掉所有持仓。|Pausa el bot y cierra las posiciones antes de restaurar.
Reset data|Reset data|重置数据|Restablecer datos
Reset semua data?|Reset all data?|重置所有数据？|¿Restablecer todos los datos?
Modal kembali ke $1.000. Posisi terbuka, riwayat trade, equity, sinyal bayangan, sampel, dan seluruh hasil belajar AI kedua jalur dihapus permanen. Bot akan dijeda. Pengaturan dan notifikasi tetap ada.|Capital returns to $1,000. Open positions, trade history, equity, shadow signals, samples and all AI learning for both lanes are permanently deleted. The bot will pause. Settings and notifications are kept.|资金恢复为 $1,000。持仓、交易历史、权益、影子信号、样本及两个通道的全部 AI 学习结果将永久删除。机器人将暂停。设置与通知保留。|El capital vuelve a $1.000. Se borran para siempre posiciones, historial, capital, señales, muestras y todo el aprendizaje de la IA. El bot se pausará. Se conservan ajustes y notificaciones.
Unduh cadangan dulu bila masih ingin menyimpan data lama.|Download a backup first if you want to keep old data.|如需保留旧数据，请先下载备份。|Descarga una copia antes si quieres conservar los datos.
Batal|Cancel|取消|Cancelar
Ya, reset|Yes, reset|确认重置|Sí, restablecer
Tutup|Close|关闭|Cerrar
Salin alamat|Copy address|复制地址|Copiar dirección
Tersalin|Copied|已复制|Copiado
Salin manual dari teks di atas|Copy manually from the text above|请手动复制上方文字|Copia manualmente el texto de arriba
Harga masuk|Entry price|买入价|Precio de entrada
Harga keluar|Exit price|卖出价|Precio de salida
Ukuran|Size|仓位|Tamaño
Puncak kenaikan|Peak gain|最高涨幅|Máxima subida
Dibeli|Bought|买入时间|Comprado
Dijual|Sold|卖出时间|Vendido
Lama pegang|Holding time|持有时长|Tiempo de tenencia
Skor saat beli|Score at buy|买入时评分|Puntuación al comprar
Jalur|Lane|通道|Carril
Sumber temuan|Found via|发现来源|Fuente
Alasan beli|Buy reason|买入理由|Motivo de compra
Belum ada trade untuk diunduh.|No trades to download yet.|暂无可下载的交易。|Aún no hay operaciones para descargar.
Belum ada sampel selesai. Sampel pertama butuh 60 menit.|No finished samples yet. The first takes 60 minutes.|暂无完成的样本。首个样本需 60 分钟。|Aún no hay muestras. La primera tarda 60 minutos.
Belum ada sinyal bayangan yang selesai.|No finished shadow signals yet.|暂无已完成的影子信号。|Aún no hay señales en sombra terminadas.
Data direset. Tekan tombol mulai untuk menjalankan bot.|Data reset. Press start to run the bot.|数据已重置。点击开始按钮运行机器人。|Datos restablecidos. Pulsa iniciar para arrancar el bot.
Cadangan dipulihkan|Backup restored|备份已恢复|Copia restaurada
Gangguan sumber data ({1}). Bot memakai sumber cadangan bila ada.|Data source issues ({1}). The bot uses backup sources when available.|数据源故障（{1}）。机器人会使用备用来源。|Problemas en fuentes de datos ({1}). El bot usa fuentes de respaldo.
Tidak bisa mengambil data: {1} Periksa /api/health?deep=1 untuk diagnosis backend.|Could not fetch data: {1} Check /api/health?deep=1 to diagnose the backend.|无法获取数据：{1} 请访问 /api/health?deep=1 诊断后端。|No se pudieron obtener datos: {1} Revisa /api/health?deep=1.
koin Mayhem Mode pump.fun (diblokir)|pump.fun Mayhem Mode coin (blocked)|pump.fun Mayhem 模式代币（已屏蔽）|moneda Mayhem Mode de pump.fun (bloqueada)
status Mayhem belum bisa dipastikan|Mayhem status could not be verified yet|暂时无法确认 Mayhem 状态|todavía no se pudo verificar el estado Mayhem
Server menjawab tanpa data status.|The server replied without status data.|服务器返回的内容没有状态数据。|El servidor respondió sin datos de estado.
Server menjawab HTTP {1}|Server replied HTTP {1}|服务器返回 HTTP {1}|El servidor respondió HTTP {1}
kata sandi salah|wrong password|密码错误|contraseña incorrecta
Kuota gratis harian Cloudflare (Durable Object) habis.|Cloudflare's free daily quota (Durable Object) is used up.|Cloudflare 每日免费额度（Durable Object）已用完。|Se agotó la cuota diaria gratuita de Cloudflare (Durable Object).
Data Anda tetap tersimpan dan bisa dibaca lagi setelah kuota direset pukul 07.00 WIB (00.00 UTC).|Your data is safe and readable again after the reset at 00:00 UTC (07:00 WIB).|数据仍然保存，额度于 00:00 UTC（雅加达 07:00）重置后可读。|Tus datos están a salvo y se podrán leer tras el reinicio a las 00:00 UTC.
stop loss|stop loss|止损|stop loss
take profit|take profit|止盈|toma de ganancias
trailing stop|trailing stop|移动止损|trailing stop
batas waktu|time limit|超时|límite de tiempo
kunci profit|profit lock|锁定利润|bloqueo de ganancia
tekanan jual, potong awal|sell pressure, early cut|抛压，提前止损|presión vendedora, corte temprano
momentum melemah|momentum weakening|动能减弱|impulso debilitado
ditutup manual|closed manually|手动平仓|cerrado manualmente
data hilang (dianggap rug)|data lost (treated as rug)|数据丢失（视为跑路）|datos perdidos (se trata como rug)
likuiditas ditarik|liquidity pulled|流动性被撤走|liquidez retirada
separuh di 2x, sisa trailing|half at 2x, rest trailing|2 倍卖半，余下移动止盈|mitad en 2x, resto en trailing
data lama|old data|旧数据|datos antiguos
catatan lama|old entry|旧记录|registro antiguo
Jual {1} ({2})|Sold {1} ({2})|卖出 {1}（{2}）|Venta {1} ({2})
Entry dijeda {1} menit setelah {2} kali rugi beruntun|Entries paused {1} minutes after {2} losses in a row|连亏 {2} 次，暂停买入 {1} 分钟|Entradas en pausa {1} min tras {2} pérdidas seguidas
Beli {1} skor {2}, rencana {3}|Bought {1} score {2}, plan {3}|买入 {1} 评分 {2}，计划 {3}|Compra {1} puntuación {2}, plan {3}
Bayangan {1} selesai {2} ({3})|Shadow {1} finished {2} ({3})|影子 {1} 结束 {2}（{3}）|Sombra {1} terminada {2} ({3})
Proyek {1} selesai {2} ({3})|Project {1} finished {2} ({3})|项目 {1} 结束 {2}（{3}）|Proyecto {1} terminado {2} ({3})
Sinyal proyek {1} (tanpa modal)|Project signal {1} (no capital)|项目信号 {1}（无资金）|Señal de proyecto {1} (sin capital)
Sinyal bayangan {1} (tanpa modal)|Shadow signal {1} (no capital)|影子信号 {1}（无资金）|Señal en sombra {1} (sin capital)
Tolak {1}: {2}|Rejected {1}: {2}|拒绝 {1}：{2}|Rechazado {1}: {2}
website berisi: {1}|website has: {1}|网站包含：{1}|el sitio tiene: {1}
skor {1}, beli {2}, likuiditas {3}rb|score {1}, buys {2}, liquidity {3}k|评分 {1}，买入 {2}，流动性 {3}k|puntuación {1}, compras {2}, liquidez {3}k
volume {1}x, beli {2}, beli besar {3} vs jual {4}|volume {1}x, buys {2}, big buys {3} vs sells {4}|成交量 {1} 倍，买入 {2}，大额买 {3} 对 卖 {4}|volumen {1}x, compras {2}, compras grandes {3} vs ventas {4}
{1} BELI {2}|{1} BUY {2}|{1} 买入 {2}|{1} COMPRA {2}
{1} KELUAR {2}|{1} EXIT {2}|{1} 卖出 {2}|{1} SALIDA {2}
{1} TOLAK {2}|{1} REJECT {2}|{1} 拒绝 {2}|{1} RECHAZO {2}
{1} INFO {2}|{1} INFO {2}|{1} 信息 {2}|{1} INFO {2}
skor {1}|score {1}|评分 {1}|puntuación {1}
beli besar {1} vs jual {2}|big buys {1} vs sells {2}|大额买 {1} 对 卖 {2}|compras grandes {1} vs ventas {2}
likuiditas {1}rb|liquidity {1}k|流动性 {1}k|liquidez {1}k
volume {1}x|volume {1}x|成交量 {1} 倍|volumen {1}x
Kebangkitan {1}|Revival {1}|复苏 {1}|Resurgimiento {1}
ditolak sebelumnya|rejected earlier|此前已拒绝|rechazado antes
lama tidak ramai|quiet for too long|长期冷清|demasiado tiempo sin actividad
terlalu tua|too old|过旧|demasiado antiguo
terlalu baru|too new|过新|demasiado nuevo
terlalu muda|too young|过新|demasiado joven
likuiditas tetap kecil|liquidity stays low|流动性持续偏低|la liquidez sigue baja
sinyal aktif|signal active|信号进行中|señal activa
sudah pernah disinyal, jeda 24 jam|already signalled, 24 h cooldown|已发过信号，冷却 24 小时|ya señalado, pausa de 24 h
menunggu cek website|waiting for website check|等待网站检查|esperando revisar el sitio
cek website sendiri|check the website yourself|请自行查看网站|revisa el sitio tú mismo
menunggu harga|waiting for price|等待价格|esperando precio
lolos, menunggu cek keamanan|passed, waiting for safety check|已通过，等待安全检查|aprobado, esperando seguridad
menunggu data trader|waiting for trader data|等待交易者数据|esperando datos de traders
lolos aturan|passes rules|符合规则|cumple las reglas
menunggu cek transaksi|waiting for transaction check|等待交易检查|esperando revisar transacciones
skor di bawah ambang|score below threshold|评分低于门槛|puntuación bajo el umbral
lolos saringan|passes filters|通过筛选|pasa los filtros
dipegang|held|持有中|en cartera
dibeli|bought|已买入|comprado
kandidat|candidate|候选|candidato
aplikasi|app|应用|aplicación
promosi|promotion|宣传页|promoción
tidak bisa dinilai|cannot judge|无法评估|no evaluable
belum diperiksa|not checked|未检查|sin revisar
connect wallet|connect wallet|连接钱包|conectar wallet
buka aplikasi|open app|打开应用|abrir app
swap/bridge/stake|swap/bridge/stake|兑换/跨链/质押|swap/bridge/stake
dashboard|dashboard|仪表盘|panel
form masukan|input form|输入表单|formulario
dokumentasi|documentation|文档|documentación
GitHub|GitHub|GitHub|GitHub
panduan beli/hype|buying guide/hype|买币指南/炒作|guía de compra/hype
tanpa harga|no price|无价格|sin precio
likuiditas kurang|liquidity too low|流动性不足|liquidez insuficiente
marketcap di luar rentang|market cap out of range|市值超出范围|capitalización fuera de rango
transaksi sepi|few transactions|交易稀少|pocas transacciones
belum ada penjual (risiko honeypot)|no sellers yet (honeypot risk)|尚无卖家（蜜罐风险）|sin vendedores (riesgo honeypot)
volume kecil|low volume|成交量小|poco volumen
harga sedang anjlok|price is crashing|价格暴跌中|precio desplomándose
lonjakan terlalu ekstrem|spike too extreme|涨幅过于极端|subida demasiado extrema
sedang sepi, tetap dipantau|quiet, still watching|冷清，继续监控|poca actividad, se sigue vigilando
volume kecil, tetap dipantau|low volume, still watching|成交量小，继续监控|poco volumen, se sigue vigilando
volume belum melonjak|volume has not spiked|成交量未激增|el volumen no ha subido
porsi beli kurang|buy share too low|买入占比不足|pocas compras
kenaikan 1 jam terlalu tinggi atau tidak diketahui|1 h rise too high or unknown|1 小时涨幅过高或未知|subida de 1 h demasiado alta o desconocida
riwayat harga belum cukup|not enough price history|价格历史不足|historial de precios insuficiente
belum menembus puncak 1 jam|has not broken the 1 h high|未突破 1 小时高点|no superó el máximo de 1 h
likuiditas berkurang|liquidity decreasing|流动性减少|liquidez disminuyendo
data trader belum tersedia|trader data not available yet|交易者数据暂无|datos de traders no disponibles
trader unik belum naik|unique traders not rising|独立交易者未增加|sin más traders únicos
beli besar tidak lebih besar dari jual besar|big buys do not exceed big sells|大额买入未超过大额卖出|las compras grandes no superan las ventas
wallet pembeli terlalu sedikit|too few buyer wallets|买家钱包过少|muy pocas wallets compradoras
data transaksi tidak tersedia|transaction data unavailable|交易数据不可用|datos de transacciones no disponibles
token bisa dipindah paksa|tokens can be forcibly moved|代币可被强制转移|los tokens se pueden mover a la fuerza
transfer dikendalikan program lain|transfers controlled by another program|转账受其他程序控制|transferencias controladas por otro programa
ada pajak transfer|has a transfer tax|存在转账税|tiene impuesto de transferencia
tidak bisa dipindahkan|non-transferable|不可转账|no transferible
akun bisa dibekukan|accounts can be frozen|账户可被冻结|las cuentas se pueden congelar
mint authority masih aktif|mint authority still active|增发权限仍有效|la autoridad de emisión sigue activa
freeze authority masih aktif|freeze authority still active|冻结权限仍有效|la autoridad de congelación sigue activa
keamanan tidak bisa diperiksa|safety could not be checked|无法检查安全性|no se pudo verificar la seguridad
RugCheck mati, LP tidak bisa diverifikasi|RugCheck down, LP cannot be verified|RugCheck 不可用，无法验证 LP|RugCheck caído, no se puede verificar el LP
laporan RugCheck belum lengkap|RugCheck report incomplete|RugCheck 报告不完整|informe de RugCheck incompleto
skor risiko RugCheck tinggi|high RugCheck risk score|RugCheck 风险分高|puntuación de riesgo RugCheck alta
likuiditas pool belum dikunci|pool liquidity not locked|资金池流动性未锁定|liquidez del pool sin bloquear
data pemegang belum tersedia|holder data not available yet|持有人数据暂无|datos de holders no disponibles
ditandai mencurigakan oleh Jupiter|flagged suspicious by Jupiter|被 Jupiter 标记为可疑|marcado como sospechoso por Jupiter
10 pemegang teratas menguasai {1}|top 10 holders own {1}|前 10 持有人占 {1}|los 10 mayores tienen {1}
dev masih memegang {1}|dev still holds {1}|开发者仍持有 {1}|el dev aún tiene {1}
pembuat sudah meluncurkan ratusan token|creator has launched hundreds of tokens|创建者已发行数百个代币|el creador ha lanzado cientos de tokens
pemegang kurang dari 50|fewer than 50 holders|持有人少于 50|menos de 50 holders
price impact jual terlalu besar|sell price impact too large|卖出价格冲击过大|impacto de precio al vender demasiado alto
tidak ada rute jual|no sell route|没有卖出路径|sin ruta de venta
{1} posisi ditutup|{1} positions closed|{1} 个持仓已平仓|{1} posiciones cerradas
{1} posisi open/close|{1} positions opened/closed|{1} 个开仓/平仓|{1} posiciones abiertas/cerradas
{1} sinyal proyek MC {2}|{1} project signal MC {2}|{1} 项目信号 市值 {2}|{1} señal de proyecto MC {2}
{1} open posisi MC {2}|{1} position opened MC {2}|{1} 开仓 市值 {2}|{1} posición abierta MC {2}
{1} close posisi MC {2}|{1} position closed MC {2}|{1} 平仓 市值 {2}|{1} posición cerrada MC {2}
Simulasi, tanpa modal|Simulation, no capital|模拟，无资金|Simulación, sin capital
Modal {1}|Capital {1}|本金 {1}|Capital {1}
Untung {1}|Profit {1}|盈利 {1}|Ganancia {1}
Rugi {1}|Loss {1}|亏损 {1}|Pérdida {1}
Notifikasi VantaTrade sudah aktif di perangkat ini.|VantaTrade notifications are active on this device.|本设备已启用 VantaTrade 通知。|Las notificaciones de VantaTrade están activas en este dispositivo.
Ada aktivitas posisi.|There is position activity.|持仓有新动态。|Hay actividad en las posiciones.
MC masuk / kini|Entry / current MC|买入 / 当前市值|MC entrada / actual
Centang X|X badges|X 认证|Insignias X
Pantau|Watch|关注|Vigilar
Akun X per jenis centang|X accounts by badge type|按认证类型划分的 X 账号|Cuentas X por tipo de insignia
Centang bisa dibeli, dan koin palsu bisa menautkan akun terkenal milik orang lain.|Badges can be bought, and fake coins can link someone else's famous account.|认证可以购买，假币可能链接他人的知名账号。|Las insignias se pueden comprar, y las monedas falsas pueden enlazar la cuenta famosa de otra persona.
Cek apakah akun itu benar menyebut alamat koinnya.|Check that the account really mentions the coin address.|请确认该账号确实提到了代币地址。|Comprueba que la cuenta mencione de verdad la dirección de la moneda.
Akun X|X account|X 账号|Cuenta X
Harga {1} berbeda antar sumber, dicek dulu sebelum menjual|{1} price differs between sources, checking before selling|{1} 价格在各来源间不一致，卖出前先核对|El precio de {1} difiere entre fuentes, se verifica antes de vender
Tanpa centang|No badge|无认证|Sin insignia
Emas / abu-abu|Gold / grey|金色 / 灰色|Oro / gris
Biru|Blue|蓝色|Azul
Semua|All|全部|Todo
Aplikasi|App|应用|Aplicación
Belum diperiksa|Not checked yet|尚未检查|Sin revisar
Tidak bisa dinilai|Cannot be rated|无法评估|No evaluable
Promosi|Promo|推广|Promoción
10 pemegang teratas|Top 10 holders|前 10 持有人|10 mayores tenedores
Dev masih memegang|Dev still holding|开发者仍持有|El dev aún tiene
Pembuat banyak koin|Serial creator|批量发币者|Creador en serie
Likuiditas belum dikunci|Liquidity unlocked|流动性未锁定|Liquidez sin bloquear
Sulit dijual|Hard to sell|难以卖出|Difícil de vender
Kontrol token|Token controls|代币控制权|Control del token
Dicurigai Jupiter|Flagged by Jupiter|Jupiter 标记可疑|Marcado por Jupiter
Lainnya|Other|其他|Otros
Belum ada akun di kelompok ini.|No accounts in this group yet.|该分组暂无账号。|Aún no hay cuentas en este grupo.
Belum ada token di kelompok ini.|No tokens in this group yet.|该分组暂无代币。|Aún no hay tokens en este grupo.
Belum ada koin di kelompok ini.|No coins in this group yet.|该分组暂无代币。|Aún no hay monedas en este grupo.
Ketuk baris untuk melihat detail.|Tap a row to see details.|点击行查看详情。|Toca una fila para ver los detalles.
Menampilkan hingga 300 trade terakhir.|Shows up to the last 300 trades.|最多显示最近 300 笔交易。|Muestra hasta las últimas 300 operaciones.
Riwayat sebelum 2.6.1 ditandai tidak terverifikasi karena sumber lama dapat mencampur Market Cap dan FDV.|History before 2.6.1 is marked unverified because older sources could mix Market Cap and FDV.|2.6.1 之前的记录标记为未验证，因为旧数据源可能混淆市值与 FDV。|El historial anterior a 2.6.1 figura como no verificado porque las fuentes antiguas podían mezclar Market Cap y FDV.
MC masuk (USD)|Entry MC (USD)|买入市值 (USD)|MC de entrada (USD)
MC keluar (USD)|Exit MC (USD)|卖出市值 (USD)|MC de salida (USD)
Analisis trade akan muncul setelah posisi baru ditutup.|Trade analysis appears after a new position is closed.|新持仓平仓后会显示交易分析。|El análisis aparece cuando se cierra una posición nueva.
Pola yang terdeteksi|Detected patterns|检测到的模式|Patrones detectados
Rata-rata hasil|Average result|平均结果|Resultado medio
Belum ada pola yang dapat diringkas.|No pattern to summarize yet.|暂无可总结的模式。|Aún no hay patrones que resumir.
Riwayat lama tetap tersimpan, tetapi analisis detail berlaku untuk trade yang ditutup setelah pembaruan.|Old history is kept, but detailed analysis applies to trades closed after the update.|旧记录会保留，但详细分析仅适用于更新后平仓的交易。|El historial antiguo se conserva, pero el análisis detallado se aplica a operaciones cerradas tras la actualización.
Masuk Awal: sinyal bayangan|Early Entry: shadow signals|早期买入：影子信号|Entrada temprana: señales en sombra
Cara|Method|方式|Método
Keluar karena|Exit reason|卖出原因|Motivo de salida
lahir|birth|新生|nacimiento
konfirmasi|confirmation|确认|confirmación
Tempel alamat koin (CA)|Paste coin address (CA)|粘贴代币地址 (CA)|Pega la dirección de la moneda (CA)
Alamat koin|Coin address|代币地址|Dirección de la moneda
dipakai {1} koin|used by {1} coins|{1} 个代币使用|usada por {1} monedas
Tidak terverifikasi|Unverified|未验证|No verificado
kini {1} · FDV masuk {2}|now {1} · entry FDV {2}|现在 {1} · 买入 FDV {2}|ahora {1} · FDV entrada {2}
{1} trade memiliki post-mortem.|{1} trades have a post-mortem.|{1} 笔交易有复盘。|{1} operaciones tienen análisis post-mortem.
Pola di bawah adalah indikasi berbasis snapshot, bukan bukti sebab-akibat.|The patterns below are snapshot-based hints, not proof of cause.|以下模式是基于快照的迹象，并非因果证明。|Los patrones de abajo son indicios basados en capturas, no prueba de causa.
Flow volume beli/jual hanya tersedia bila penyedia data mengirimkannya.|Buy/sell volume flow is only available when the data provider sends it.|仅当数据源提供时才有买卖量流向。|El flujo de volumen de compra/venta solo está disponible si el proveedor lo envía.
Belum ada post-mortem.|No post-mortem yet.|暂无复盘。|Aún no hay análisis post-mortem.
Trade yang ditutup setelah pembaruan akan dianalisis; riwayat lama tetap dipertahankan.|Trades closed after the update will be analysed; old history is kept.|更新后平仓的交易会被分析；旧记录保留。|Se analizarán las operaciones cerradas tras la actualización; el historial antiguo se conserva.
Sedang|Medium|中|Media
sedang|medium|中|media
Rendah|Low|低|Baja
rendah|low|低|baja
Model hanya menggeser skor secara terbatas (maksimum ±3 poin); tidak dapat menolak kandidat sendirian.|The model only nudges the score (at most ±3 points); it cannot reject a candidate by itself.|模型只小幅调整评分（最多 ±3 分），不能单独否决候选。|El modelo solo ajusta la puntuación (máximo ±3 puntos); no puede rechazar un candidato por sí solo.
Model masih dalam shadow evaluation dan belum memengaruhi keputusan entry.|The model is still in shadow evaluation and does not affect entries yet.|模型仍在影子评估阶段，尚未影响买入决定。|El modelo sigue en evaluación en sombra y aún no afecta las entradas.
Konfirmasi momentum (detik)|Momentum confirmation (seconds)|动量确认（秒）|Confirmación de impulso (segundos)
Porsi transaksi beli minimum (%)|Minimum share of buy transactions (%)|最低买入交易占比 (%)|Proporción mínima de compras (%)
Dari transaksi 5 menit terakhir|From the last 5 minutes of transactions|基于最近 5 分钟的交易|De las transacciones de los últimos 5 minutos
Membatasi stop semua profil Koin Baru|Caps the stop of every New Coins profile|限制所有新币策略的止损|Limita el stop de todos los perfiles de Monedas nuevas
Skor kepercayaan minimum|Minimum trust score|最低信任分|Puntuación mínima de confianza
Jalur Masuk Awal|Early Entry lane|早期买入通道|Carril de entrada temprana
Koin yang baru lahir, mode bayangan tanpa saldo|Newborn coins, shadow mode without balance|新生代币，影子模式不动用余额|Monedas recién nacidas, modo sombra sin saldo
Market Cap masuk|Entry Market Cap|买入市值|Market Cap de entrada
Market Cap keluar|Exit Market Cap|卖出市值|Market Cap de salida
FDV masuk (terpisah dari MC)|Entry FDV (separate from MC)|买入 FDV（与市值分开）|FDV de entrada (aparte del MC)
FDV keluar (terpisah dari MC)|Exit FDV (separate from MC)|卖出 FDV（与市值分开）|FDV de salida (aparte del MC)
Sumber MC masuk|Entry MC source|买入市值来源|Fuente del MC de entrada
Sumber MC keluar|Exit MC source|卖出市值来源|Fuente del MC de salida
Sumber likuiditas masuk|Entry liquidity source|买入流动性来源|Fuente de liquidez de entrada
Sumber likuiditas keluar|Exit liquidity source|卖出流动性来源|Fuente de liquidez de salida
Tidak tercatat|Not recorded|未记录|No registrado
Profit yang diamankan dari MFE|Profit captured from MFE|从 MFE 中锁定的利润|Beneficio asegurado del MFE
Tidak ada profit bersih|No net profit|无净利润|Sin beneficio neto
Trade ini berasal dari riwayat sebelum fitur Post-Mortem tersedia.|This trade predates the post-mortem feature.|此交易早于复盘功能。|Esta operación es anterior al análisis post-mortem.
Belum ada temuan terstruktur.|No structured findings yet.|暂无结构化发现。|Aún no hay hallazgos estructurados.
Data snapshot belum tersedia atau tidak cukup untuk menyimpulkan pola.|Snapshot data is missing or too thin to conclude a pattern.|快照数据缺失或不足，无法得出模式。|Faltan capturas o no bastan para concluir un patrón.
{1} — {2} (keyakinan {3})|{1} — {2} (confidence {3})|{1} — {2}（置信度 {3}）|{1} — {2} (confianza {3})
marketcap tidak terverifikasi|market cap unverified|市值未验证|market cap no verificado
minMcap harus lebih kecil dari maxMcap|minMcap must be smaller than maxMcap|minMcap 必须小于 maxMcap|minMcap debe ser menor que maxMcap
mengamati momentum|watching momentum|观察动量中|observando el impulso
penjual masih dominan|sellers still dominate|卖方仍占优|aún dominan los vendedores
harga belum naik|price not rising yet|价格尚未上涨|el precio aún no sube
naik terlalu tajam, tunggu koreksi|rose too sharply, wait for a pullback|涨幅过急，等待回调|subió demasiado rápido, esperar corrección
sedang turun dari puncak|falling from the peak|正从高点回落|cayendo desde el máximo
30 detik terakhir melemah|weaker in the last 30 seconds|最近 30 秒走弱|más débil en los últimos 30 segundos
menunggu data likuiditas|waiting for liquidity data|等待流动性数据|esperando datos de liquidez
tren 5 menit turun|5-minute trend is down|5 分钟趋势向下|tendencia de 5 minutos a la baja
sudah naik terlalu jauh|already risen too far|涨幅已过大|ya subió demasiado
volume meredup|volume fading|成交量减弱|el volumen se apaga
volume jual lebih besar|sell volume is larger|卖出量更大|mayor volumen de venta
lebih banyak penjual bersih|more net sellers|净卖家更多|más vendedores netos
pemegang berkurang|holders decreasing|持有人减少|bajan los tenedores
likuiditas ditarik bertahap|liquidity being pulled gradually|流动性被逐步撤出|retiran la liquidez poco a poco
likuiditas turun tajam|liquidity dropped sharply|流动性急剧下降|la liquidez cayó con fuerza
potong dini: tekanan jual|early cut: sell pressure|提前止损：抛压|corte temprano: presión de venta
pembeli naik|buyers rising|买家增加|suben los compradores
riwayat likuiditas belum cukup|not enough liquidity history|流动性历史不足|historial de liquidez insuficiente
kepercayaan {1}|trust {1}|信任度 {1}|confianza {1}
likuiditas {1}|liquidity {1}|流动性 {1}|liquidez {1}
utilitas nyata: {1}|real utility: {1}|真实用途：{1}|utilidad real: {1}
utilitas belum jelas: {1}|utility unclear: {1}|用途不明：{1}|utilidad poco clara: {1}
Jupiter: data pemegang tidak bisa diambil, pembelian ditunda|Jupiter: holder data unavailable, purchase postponed|Jupiter：无法获取持有人数据，暂缓买入|Jupiter: sin datos de tenedores, compra aplazada
data perangkat tidak valid atau browser tidak didukung|invalid device data or unsupported browser|设备数据无效或浏览器不支持|datos del dispositivo no válidos o navegador no compatible
perangkat ini belum terdaftar|this device is not registered|此设备尚未注册|este dispositivo no está registrado
bot sedang memproses, coba lagi beberapa detik|the bot is busy, try again in a few seconds|机器人处理中，请几秒后重试|el bot está ocupado, inténtalo en unos segundos
jeda bot dan tutup semua posisi dulu|pause the bot and close all positions first|请先暂停机器人并平掉所有持仓|pausa el bot y cierra todas las posiciones primero
file backup tidak valid|invalid backup file|备份文件无效|archivo de copia no válido
posisi tidak ditemukan|position not found|未找到持仓|posición no encontrada
alamat koin (CA) tidak valid|invalid coin address (CA)|代币地址 (CA) 无效|dirección de moneda (CA) no válida
pengaturan tidak valid|invalid settings|设置无效|ajustes no válidos
Dominasi pembeli lemah saat entry|Weak buyer dominance at entry|买入时买方优势弱|Poco dominio comprador al entrar
Partisipasi pembeli melemah|Buyer participation weakened|买方参与减弱|Se debilitó la participación compradora
Tekanan volume jual meningkat|Sell-volume pressure increased|卖量压力增大|Aumentó la presión vendedora
Likuiditas turun selama posisi|Liquidity fell while holding|持仓期间流动性下降|La liquidez bajó durante la posición
Entry saat kenaikan jangka pendek sudah cepat|Entered after a fast short-term rise|在短线快速上涨后买入|Entrada tras una subida rápida a corto plazo
Sebagian besar potensi profit tidak terkunci|Most of the potential profit was not locked|大部分潜在利润未锁定|No se aseguró la mayor parte del beneficio potencial
Posisi sempat naik lalu berbalik menjadi rugi|Position rose, then turned into a loss|持仓曾上涨后转为亏损|La posición subió y luego acabó en pérdida
Posisi hampir tidak pernah bergerak menguntungkan|Position barely ever moved in profit|持仓几乎从未盈利|La posición casi nunca estuvo en ganancia
Belum ada penyebab spesifik yang terverifikasi|No specific cause verified yet|暂无经核实的具体原因|Aún no hay causa específica verificada
Rasio transaksi beli saat entry {1}; penjual lebih aktif.|Buy transaction ratio at entry {1}; sellers were more active.|买入时的买单占比 {1}；卖方更活跃。|Proporción de compras al entrar {1}; los vendedores eran más activos.
Likuiditas terendah yang terekam turun sekitar {1} dari {2}.|Lowest recorded liquidity fell about {1} from {2}.|记录到的最低流动性较{2}下降约 {1}。|La liquidez mínima registrada cayó cerca de {1} desde {2}.
saat entry|entry|买入时|la entrada
awal pemantauan|the start of monitoring|监控开始时|el inicio del seguimiento
MFE hanya {1} sebelum posisi ditutup rugi.|MFE was only {1} before the position closed at a loss.|亏损平仓前 MFE 仅 {1}。|El MFE fue solo {1} antes de cerrar con pérdida.
MAE mencapai {1} dari harga entry.|MAE reached {1} from the entry price.|MAE 相对买入价达到 {1}。|El MAE llegó a {1} desde el precio de entrada.
kini {1}|now {1}|现在 {1}|ahora {1}
FDV masuk {1}|entry FDV {1}|买入 FDV {1}|FDV entrada {1}
skor {1}, beli {2}%, likuiditas \${3}rb, kepercayaan {4}/100|score {1}, buys {2}%, liquidity \${3}k, trust {4}/100|评分 {1}，买入 {2}%，流动性 \${3}k，信任度 {4}/100|puntuación {1}, compras {2}%, liquidez \${3}k, confianza {4}/100
Porsi volume beli {1} {2}% menjadi {3}%.|Buy-volume share went from {2}% ({1}) to {3}%.|买量占比从 {2}%（{1}）变为 {3}%。|La cuota de volumen comprador pasó de {2}% ({1}) a {3}%.
Perubahan harga 5 menit saat entry +{1}%; ini bisa menandakan entry mengejar momentum, tetapi tidak cukup untuk membuktikan puncak lokal.|5-minute price change at entry was +{1}%; the entry may have chased momentum, but this does not prove a local top.|买入时 5 分钟涨幅为 +{1}%；可能是追涨，但不足以证明是局部高点。|El cambio de precio en 5 minutos al entrar fue +{1}%; pudo ser perseguir el impulso, pero no prueba un máximo local.
MFE {1}, hasil akhir {2}; sekitar {3} dari puncak yang terekam berhasil diamankan.|MFE {1}, final result {2}; about {3} of the recorded peak was captured.|MFE {1}，最终结果 {2}；锁定了记录峰值的约 {3}。|MFE {1}, resultado final {2}; se aseguró cerca de {3} del máximo registrado.
MFE sempat {1}, tetapi hasil akhir {2}; ini lebih mengarah ke evaluasi exit/penjaga profit daripada menyalahkan entry saja.|MFE reached {1} but the final result was {2}; review the exit/profit guard rather than only the entry.|MFE 曾达 {1}，但最终为 {2}；应检查退出/利润保护，而不只是买入点。|El MFE llegó a {1} pero el resultado fue {2}; conviene revisar la salida/protección más que solo la entrada.
Tersedia {1} snapshot; data flow beli/jual atau perubahan likuiditas mungkin tidak tersedia dari sumber harga.|{1} snapshots available; buy/sell flow or liquidity changes may be missing from the price source.|共有 {1} 个快照；价格来源可能缺少买卖流向或流动性变化数据。|Hay {1} capturas; la fuente de precios puede no dar el flujo de compra/venta ni cambios de liquidez.
Trade dianalisis|Trades analysed|已分析交易|Operaciones analizadas
Profit / rugi|Profit / loss|盈利 / 亏损|Ganancia / pérdida
Rata-rata MFE|Average MFE|平均 MFE|MFE medio
Rata-rata MAE|Average MAE|平均 MAE|MAE medio
Saat lahir: {1} selesai, menang {2}%, rata-rata {3}|At birth: {1} finished, {2}% wins, average {3}|新生时：完成 {1}，胜率 {2}%，平均 {3}|Al nacer: {1} terminadas, {2}% ganadas, media {3}
Konfirmasi: {1} selesai, menang {2}%, rata-rata {3}|Confirmation: {1} finished, {2}% wins, average {3}|确认后：完成 {1}，胜率 {2}%，平均 {3}|Confirmación: {1} terminadas, {2}% ganadas, media {3}
terbuka {1}|open {1}|持仓中 {1}|abiertas {1}
Hype|Hype|热度|Hype
Intel|Intel|情报|Intel
Borongan|Buy sweeps|扫货|Barridos
Borongan beli (sinyal bayangan)|Buy sweeps (shadow signals)|集中买入（影子信号）|Barridos de compra (señales sombra)
Pemicu|Trigger|触发条件|Disparador
Hype Komunitas|Community hype|社区热度|Hype de comunidad
Komunitas: CA di website + akun X, beli di bawah 7K, tolak bila pernah 10K. Centang emas: akun menyebut CA, beli di bawah 30K, tolak bila pernah 32K. Batas bisa diubah di Atur.|Community: CA on the website + an X account, buy below 7K, reject if it ever hit 10K. Gold check: the account states the CA, buy below 30K, reject if it ever hit 32K. Limits can be changed in Settings.|社区：网站上有 CA 且有 X 账号，低于 7K 买入，曾达 10K 则拒绝。金标：账号提及 CA，低于 30K 买入，曾达 32K 则拒绝。限值可在设置中修改。|Comunidad: CA en el sitio web + cuenta de X, compra bajo 7K, rechaza si alguna vez llegó a 10K. Check dorado: la cuenta menciona el CA, compra bajo 30K, rechaza si llegó a 32K. Los límites se cambian en Ajustes.
Website / X|Website / X|网站 / X|Sitio web / X
Intelijen tautan|Link intelligence|链接情报|Inteligencia de enlaces
Sosial lain|Other socials|其他社交|Otras redes
Emas / abu-abu (organisasi, pemerintah)|Gold / grey (organizations, government)|金色 / 灰色（机构、政府）|Dorado / gris (organizaciones, gobierno)
Pengikut|Followers|粉丝|Seguidores
Biru (individu)|Blue (individuals)|蓝色（个人）|Azul (individuos)
Kelompok isi website|Website content groups|网站内容分组|Grupos de contenido web
Jenis centang|Checkmark type|认证类型|Tipo de verificación
Kelompok bahaya|Risk groups|风险分组|Grupos de riesgo
konflik antar tautan|conflicting links|链接冲突|enlaces en conflicto
website saja, X belum diketahui|website only, X unknown|仅有网站，X 未知|solo sitio web, X desconocido
X saja, website belum diketahui|X only, website unknown|仅有 X，网站未知|solo X, sitio web desconocido
sosial lain saja|other socials only|仅其他社交|solo otras redes
belum diketahui|unknown|未知|desconocido
Selesai {1} dari {2} sinyal untuk dinilai.|{1} of {2} signals finished for evaluation.|评估信号已完成 {1}/{2}。|{1} de {2} señales terminadas para evaluar.
Selesai {1} dari {2} sinyal untuk dinilai; menang {3}, rata-rata bersih {4}.|{1} of {2} signals finished for evaluation; wins {3}, net average {4}.|评估信号已完成 {1}/{2}；胜率 {3}，平均净收益 {4}。|{1} de {2} señales terminadas; ganadas {3}, media neta {4}.
Tanpa modal; tidak membeli otomatis.|No capital; never buys automatically.|不动用资金；不会自动买入。|Sin capital; no compra automáticamente.
{1} token dicatat: {2} punya website, {3} punya X, {4} punya keduanya.|{1} tokens logged: {2} have a website, {3} have X, {4} have both.|已记录 {1} 个代币：{2} 个有网站，{3} 个有 X，{4} 个两者都有。|{1} tokens registrados: {2} con sitio web, {3} con X, {4} con ambos.
Hanya pengamatan, tidak memengaruhi beli/jual.|Observation only; does not affect buying or selling.|仅作观察，不影响买卖。|Solo observación; no afecta compras ni ventas.
Tautan belum diverifikasi sebagai resmi.|Links are not verified as official.|链接尚未核实为官方。|Los enlaces no están verificados como oficiales.
{1} wallet membeli ≥\${2} dalam {3} detik|{1} wallets bought ≥\${2} within {3} seconds|{3} 秒内 {1} 个钱包买入 ≥\${2}|{1} billeteras compraron ≥\${2} en {3} segundos
data harga hilang|price data lost|价格数据丢失|datos de precio perdidos
target +50%|target +50%|目标 +50%|objetivo +50%
waktu habis|time expired|时间到|tiempo agotado
CA ada di profil @{1} (centang emas)|CA is in @{1}'s profile (gold check)|CA 在 @{1} 的简介中（金标）|CA en el perfil de @{1} (check dorado)
@{1} (centang emas) menulis CA|@{1} (gold check) posted the CA|@{1}（金标）发布了 CA|@{1} (check dorado) publicó el CA
CA ada di website resmi @{1} (centang emas)|CA is on @{1}'s official website (gold check)|CA 在 @{1} 的官网上（金标）|CA en el sitio oficial de @{1} (check dorado)
CA di website, tema {1}, X @{2}|CA on website, theme {1}, X @{2}|网站含 CA，主题 {1}，X @{2}|CA en el sitio, tema {1}, X @{2}
MC {1}, menunggu di bawah {2}|MC {1}, waiting for below {2}|市值 {1}，等待低于 {2}|MC {1}, esperando menos de {2}
sudah pernah tembus {1} (puncak {2})|already reached {1} (peak {2})|曾突破 {1}（最高 {2}）|ya alcanzó {1} (máximo {2})
sudah pernah tembus batas (puncak {1})|already passed the limit (peak {1})|曾突破限值（最高 {1}）|ya superó el límite (máximo {1})
bukan koin baru lagi|no longer a new coin|已不是新币|ya no es una moneda nueva
kurva sudah lulus (MC jauh di atas batas)|curve graduated (MC far above the limit)|曲线已毕业（市值远超限值）|curva graduada (MC muy por encima del límite)
kurva bukan pasangan SOL|curve is not a SOL pair|曲线非 SOL 交易对|la curva no es un par SOL
DIBELI (komunitas)|BOUGHT (community)|已买入（社区）|COMPRADO (comunidad)
DIBELI (emas)|BOUGHT (gold)|已买入（金标）|COMPRADO (dorado)
akun X tidak bisa dicek|X account could not be checked|无法检查 X 账号|no se pudo revisar la cuenta de X
@{1} membantah koin ini|@{1} denies this coin|@{1} 否认该币|@{1} desmiente esta moneda
@{1} centang emas tetapi tidak menyebut CA|@{1} has a gold check but does not mention the CA|@{1} 有金标但未提及 CA|@{1} tiene check dorado pero no menciona el CA
belum ada website|no website yet|暂无网站|aún sin sitio web
website tidak bisa dibuka|website could not be opened|网站无法打开|no se pudo abrir el sitio
CA tidak ada di website|CA is not on the website|网站上没有 CA|el CA no está en el sitio
website bukan tema komunitas|website is not community-themed|网站不是社区主题|el sitio no es de temática comunitaria
akun X belum ditemukan|X account not found yet|尚未找到 X 账号|cuenta de X aún no encontrada
riwayat MC tidak bisa diverifikasi|MC history could not be verified|无法验证市值历史|no se pudo verificar el historial de MC
hype komunitas|community hype|社区热度|hype de comunidad
hype centang emas|gold-check hype|金标热度|hype de check dorado
Hype komunitas|Community hype|社区热度|Hype de comunidad
Hype emas|Gold hype|金标热度|Hype dorado
Beli {1} [{2}], target {3} / stop {4}|Bought {1} [{2}], target {3} / stop {4}|买入 {1} [{2}]，目标 {3} / 止损 {4}|Compra {1} [{2}], objetivo {3} / stop {4}
Jalur Hype Komunitas|Community hype lane|社区热度通道|Vía de hype comunitario
Website/X + verifikasi CA|Website/X + CA verification|网站/X + CA 验证|Sitio/X + verificación de CA
Saldo hanya untuk jalur Hype|Balance for Hype lane only|余额仅用于热度通道|Saldo solo para la vía Hype
Jalur lain tetap memindai tetapi tidak membeli|Other lanes keep scanning but do not buy|其他通道继续扫描但不买入|Las otras vías escanean pero no compran
Komunitas: beli di bawah MC ($)|Community: buy below MC ($)|社区：低于此市值买入（$）|Comunidad: comprar bajo MC ($)
Komunitas: tolak bila pernah MC ($)|Community: reject if MC ever hit ($)|社区：市值曾达则拒绝（$）|Comunidad: rechazar si llegó a MC ($)
Centang emas: beli di bawah MC ($)|Gold check: buy below MC ($)|金标：低于此市值买入（$）|Check dorado: comprar bajo MC ($)
Centang emas: tolak bila pernah MC ($)|Gold check: reject if MC ever hit ($)|金标：市值曾达则拒绝（$）|Check dorado: rechazar si llegó a MC ($)
Bawaan {1}|Default {1}|默认 {1}|Por defecto {1}
`;

const COL = { en: 1, zh: 2, es: 3 }[lang];
const exact = new Map(), patterns = [];
if (COL) for (const line of TABLE.trim().split("\n")) {
  const cols = line.split("|"), from = cols[0].trim(), to = cols[COL];
  if (!from.includes("{")) { exact.set(from, to); continue; }
  const order = [];
  const re = from.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\d)\}/g, (_, n) => { order.push(n); return "(.+?)"; });
  patterns.push({ re: new RegExp("^" + re + "$"), to, order, weight: from.replace(/\{\d\}/g, "").length });
}
patterns.sort((a, b) => b.weight - a.weight); // pola paling spesifik didahulukan

/** Terjemahan satu potong teks, atau null bila tidak dikenal. */
function find(s, depth) {
  const hit = exact.get(s);
  if (hit !== undefined) return hit;
  if (depth > 5 || s.length > 600) return null;
  const match = (dotted) => {
    for (const p of patterns) {
      if (p.re.source.includes("·") !== dotted) continue;
      const m = p.re.exec(s);
      if (!m) continue;
      const values = {};
      p.order.forEach((n, i) => { values[n] = find(m[i + 1], depth + 1) ?? m[i + 1]; });
      return p.to.replace(/\{(\d)\}/g, (_, n) => values[n]);
    }
    return null;
  };
  // Gabungan beberapa kalimat atau beberapa bagian diterjemahkan satu per satu.
  const split = (sep, joiner, all) => {
    const parts = s.split(sep);
    if (parts.length < 2) return null;
    const out = parts.map((p) => find(p, depth + 1));
    if (all ? out.includes(null) : out.every((o) => o === null)) return null;
    return out.map((o, i) => o ?? parts[i]).join(joiner);
  };
  return split(/(?<=[.)]) (?=[A-Z0-9])/, lang === "zh" ? "" : " ", true)
    ?? split(" · ", " · ") ?? match(false) ?? split("; ", "; ") ?? split(", ", ", ", true)
    ?? split(/(?<=\.) (?=[A-Z0-9])/, lang === "zh" ? "" : " ");
}
function translate(text) {
  if (!COL || !text) return text;
  const core = text.trim().replace(/\s+/g, " ");
  const out = core && find(core, 0);
  return out == null || out === core ? text : text.match(/^\s*/)[0] + out + text.match(/\s*$/)[0];
}
self.translateText = translate;
if (!page) return;

const select = document.getElementById("lang");
select.value = lang;
select.onchange = () => {
  try { localStorage.setItem("lang", select.value); } catch { /* diblokir */ }
  location.reload(); // kata sandi ada di sessionStorage, jadi tetap masuk
};
document.documentElement.lang = lang;
if (!COL) return;

const ATTRS = ["aria-label", "data-label", "placeholder", "title"];
const done = new WeakMap(); // teks hasil terjemahan terakhir, supaya tidak diterjemahkan dua kali
function textNode(node) {
  if (done.get(node) === node.nodeValue) return;
  const parent = node.parentElement;
  // Ulasan AI, alamat, dan nama token tidak diterjemahkan.
  if (!parent || parent.closest("script,style,[translate=no],#review,#d-ca,#d-title")) return;
  if (parent.closest('td[data-label="Token"]') && !parent.closest(".sub")) return;
  const out = translate(node.nodeValue);
  done.set(node, out);
  if (out !== node.nodeValue) node.nodeValue = out;
}
function attribute(el, name) {
  if (el.closest("[translate=no]") && name !== "aria-label") return;
  const value = el.getAttribute(name), out = value && translate(value);
  if (out && out !== value) el.setAttribute(name, out);
}
function walk(node) {
  if (node.nodeType === 3) return textNode(node);
  if (node.nodeType !== 1) return;
  for (const name of ATTRS) if (node.hasAttribute(name)) attribute(node, name);
  for (const child of node.childNodes) walk(child);
}
walk(document.body);
new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === "characterData") textNode(m.target);
    else if (m.type === "attributes") attribute(m.target, m.attributeName);
    else m.addedNodes.forEach(walk);
  }
}).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
})();
