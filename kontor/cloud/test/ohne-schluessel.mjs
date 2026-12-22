// Frisch eingerichtet, noch keine Schlüssel für Stripe und KI: Jede Server-Funktion muss starten und ordentlich antworten.
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), F = join(root, 'supabase/functions');
const env = { ...process.env, NO_COLOR: '1', DENO_NO_UPDATE_CHECK: '1', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1', APP_URL: 'https://app.example.de', SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'x' };
for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_API_BASE', 'ANTHROPIC_API_KEY']) delete env[k];
const soll = { kora: 401, abo: 401, konto: 401, 'stripe-webhook': 500 }; let bad = 0;
await Promise.all(Object.entries(soll).map(async ([n, st], i) => {
  const P = 5970 + i, p = spawn(join(root, 'node_modules/.bin/deno'), ['run', '--no-prompt', '--allow-net', '--allow-env', '--config', join(F, 'deno.json'), join(F, n, 'index.ts')], { env: { ...env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${P}` } });
  let log = '', r = null; p.stderr.on('data', d => { log += d; }); p.stdout.on('data', d => { log += d; });
  for (let t = 0; t < 100 && !r && p.exitCode === null; t++) { r = await fetch(`http://127.0.0.1:${P}`, { method: 'POST', headers: { 'stripe-signature': 't=1,v1=00' }, body: '{}' }).catch(() => null); if (!r) await new Promise(z => setTimeout(z, 150)); }
  const ok = r && r.status === st; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + n + ' startet und antwortet', ok ? '' : (r && r.status) + ' ' + log.slice(0, 200)); p.kill('SIGKILL');
}));
console.log(bad ? bad + ' FEHLER' : 'ALLES OK'); process.exit(bad ? 1 : 0);
