import { chmodSync, writeFileSync } from 'node:fs';

const values = {
  DASHBOARD_PASSWORD: process.env.PUMPBOT_DASHBOARD_PASSWORD,
  SOLANA_RPC_URL: process.env.PUMPBOT_SOLANA_RPC_URL,
};
const errors = [];
if (typeof values.DASHBOARD_PASSWORD !== 'string' || values.DASHBOARD_PASSWORD.length < 20 || /replace|changeme|password123/i.test(values.DASHBOARD_PASSWORD)) errors.push('PUMPBOT_DASHBOARD_PASSWORD must be a non-placeholder restore password of at least 20 characters');
try {
  const url = new URL(values.SOLANA_RPC_URL ?? '');
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || /\.(example|invalid|test)$/i.test(url.hostname)) errors.push('PUMPBOT_SOLANA_RPC_URL must be a real HTTPS endpoint without embedded username/password or fragment');
} catch { errors.push('PUMPBOT_SOLANA_RPC_URL must be a valid HTTPS URL'); }
if (errors.length) {
  for (const message of errors) console.error(`ERROR: ${message}`);
  process.exit(1);
}
writeFileSync('.secrets.production', `${JSON.stringify(values, null, 2)}\n`, { mode: 0o600 });
chmodSync('.secrets.production', 0o600);
console.log('Created .secrets.production (file mode 0600). Secret values were not printed.');
console.log('This file is gitignored. Keep it private and delete it after deployment when no longer needed.');
