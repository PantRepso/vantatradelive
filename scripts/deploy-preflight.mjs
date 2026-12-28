import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const root = process.cwd();
const failures = [];
const warnings = [];
const ok = (message) => console.log(`  OK   ${message}`);
const fail = (message) => failures.push(message);
const warn = (message) => warnings.push(message);
const read = (name) => readFileSync(resolve(root, name), 'utf8');

console.log('VantaTrade deployment preflight\n');

let pkg, lock;
try { pkg = JSON.parse(read('package.json')); } catch { fail('package.json tidak dapat dibaca'); }
try { lock = JSON.parse(read('package-lock.json')); } catch { fail('package-lock.json tidak dapat dibaca'); }

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 19)) fail(`Node.js >=22.19.0 diperlukan; terdeteksi ${process.versions.node}`);
else ok(`Node.js ${process.versions.node}`);

if (pkg && lock) {
  if (pkg.name !== 'vantatrade' || lock.name !== pkg.name) fail('nama package dan lockfile tidak cocok');
  else ok('nama package konsisten');
  if (pkg.version !== lock.version || pkg.version !== lock.packages?.['']?.version) fail('versi package.json dan package-lock.json tidak cocok');
  else ok(`versi package ${pkg.version} konsisten`);
  if (pkg.engines?.node !== '>=22.19.0') fail('package.json harus mensyaratkan Node >=22.19.0');
  else ok('minimum Node.js dideklarasikan');
  for (const name of ['build', 'test', 'typecheck', 'deploy']) {
    if (typeof pkg.scripts?.[name] !== 'string') fail(`npm script ${name} tidak tersedia`);
    else ok(`npm script ${name} tersedia`);
  }
}

let wrangler = '';
try { wrangler = read('wrangler.toml'); } catch { fail('wrangler.toml tidak ditemukan'); }
if (wrangler) {
  if (!/^main\s*=\s*"src\/index\.ts"/m.test(wrangler)) fail('Worker main harus src/index.ts');
  else ok('Worker entry point src/index.ts');
  if (!/^directory\s*=\s*"\.\/public"/m.test(wrangler)) fail('assets directory harus ./public');
  else ok('dashboard assets ./public');
  if (!/name\s*=\s*"BOT"[\s\S]*?class_name\s*=\s*"TraderBot"/.test(wrangler)) fail('Durable Object BOT/TraderBot binding tidak ditemukan');
  else ok('Durable Object BOT / TraderBot binding');
  if (!/^crons\s*=\s*\["\*\/5 \* \* \* \*"\]/m.test(wrangler)) warn('cron watchdog lima menit tidak terdeteksi');
  else ok('cron watchdog aktif');
  if (/^\[\[d1_databases\]\]|^\[\[r2_buckets\]\]/m.test(wrangler)) fail('runtime VantaTrade aktif tidak memakai D1 atau R2');
  else ok('tidak ada binding D1/R2 legacy');
  if (!/^\[\[migrations\]\]/m.test(wrangler)) fail('riwayat migrasi Durable Object tidak ditemukan');
  else ok('riwayat migrasi Durable Object ada');
}

for (const path of ['src/index.ts', 'src/bot.ts', 'src/engine.ts', 'src/safety.ts', 'src/lanes.ts', 'src/early.ts', 'public/index.html', 'public/app.js']) {
  if (!existsSync(resolve(root, path))) fail(`file runtime hilang: ${path}`);
  else ok(`file runtime ${path}`);
}

if (!existsSync(resolve(root, '.gitignore'))) warn('.gitignore tidak ditemukan; pastikan .dev.vars dan kredensial tidak di-commit');
else {
  const ignore = read('.gitignore');
  if (!/^\.dev\.vars$/m.test(ignore)) fail('.gitignore harus mengabaikan .dev.vars');
  else ok('.dev.vars diabaikan oleh Git');
}

if (process.argv.includes('--deploy')) {
  if (!process.env.CLOUDFLARE_API_TOKEN) fail('CLOUDFLARE_API_TOKEN belum tersedia');
  else ok('CLOUDFLARE_API_TOKEN tersedia (nilai tidak dibaca)');
}

if (process.env.ALLOW_GUEST_MODE && process.env.ALLOW_GUEST_MODE !== 'true') warn('ALLOW_GUEST_MODE bukan "true"; mode tamu akan tetap nonaktif');
warn('Mode tamu default nonaktif. Aktifkan hanya dengan variable teks ALLOW_GUEST_MODE=true bila dashboard boleh dibaca publik.');
warn('Rilis ini paper-trading; jangan menambahkan private key atau seed phrase.');

console.log('');
for (const message of warnings) console.warn(`  WARN ${message}`);
for (const message of failures) console.error(`  FAIL ${message}`);
if (failures.length) {
  console.error(`\nPreflight gagal: ${failures.length} temuan, ${warnings.length} peringatan.`);
  process.exitCode = 1;
} else console.log(`Preflight lulus dengan ${warnings.length} peringatan.`);
