// Baut die Kaufversion, startet den Supabase-Nachbau und einen Browser. Gemeinsamer Anfang der Browser-Tests.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { emulator } from './emulator.mjs';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
export async function start(P, fns = true) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..'), tmp = mkdtempSync(join(tmpdir(), 'kontor-'));
  writeFileSync(join(tmp, 'c.json'), JSON.stringify({ supabaseUrl: `http://127.0.0.1:${P}`, supabaseKey: 'test-anon', appUrl: `http://127.0.0.1:${P + 1}`, legalVersion: 'test', login: ['apple', 'google'], pollMs: 900, firma: {} }));
  execFileSync('node', [join(root, 'web/build.mjs'), '--config', join(tmp, 'c.json'), '--out', join(tmp, 'dist'), ...(process.env.APP ? ['--app', process.env.APP] : [])], { stdio: 'inherit' });
  const E = await emulator({ port: P, app: P + 1, dist: join(tmp, 'dist'), fns });
  const ok = (n, c, x) => { if (!c) T.bad++; console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); };
  const b = await chromium.launch(), errs = [], pages = [];
  const dev = async (o = {}) => { const c = await b.newContext({ viewport: { width: 390, height: 800 }, ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && /Content Security|Refused/.test(m.text())) errs.push(m.text().slice(0, 200)); }); p.on('request', q => { if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(q.url())) errs.push('extern: ' + q.url()); }); pages.push(p); return p; };
  const ready = async p => { await p.waitForSelector('.kg', { state: 'detached' }); await p.waitForFunction(() => { try { return loaded } catch (e) { return false } }); };
  // Anmelden und Registrieren: E-Mail, dann der Code aus der Mail
  const mail = async (p, m) => { await p.fill('#kg-m', m); await p.click('.kg [type=submit]'); await p.waitForSelector('#kg-c'); };
  const login = async (p, m, wait = true) => { if (!p.url().startsWith('http')) await p.goto(T.URL0); await p.waitForSelector('#kg-m'); await mail(p, m); await p.fill('#kg-c', E.codes[m]); if (wait) await ready(p); };
  const saved = p => p.waitForFunction(() => CLOUD.st === 'ok' && !CLOUD.busy && BASE && BASE.ts === ROOT.ts);
  const SHOT = process.env.SHOTS;
  const T = { bad: 0, E, dist: join(tmp, 'dist'), URL0: `http://127.0.0.1:${P + 1}/`, ok, dev, login, mail, ready, saved, shot: async (p, n) => { if (SHOT) await p.screenshot({ path: join(SHOT, n + '.png') }); },
    run: async f => {
      try { await f(); } catch (e) { T.bad++; console.log('FAIL', e.stack.slice(0, 700)); for (const [i, p] of pages.entries()) await p.screenshot({ path: join(tmp, 'fail' + i + '.png') }).catch(() => {}); console.log(tmp); }
      ok('keine Fehler, nichts von fremden Servern geladen', !errs.length, [...new Set(errs)].slice(0, 8));
      await b.close(); E.close(); console.log(T.bad ? T.bad + ' FEHLER' : 'ALLES OK'); process.exit(T.bad ? 1 : 0);
    } };
  return T;
}
