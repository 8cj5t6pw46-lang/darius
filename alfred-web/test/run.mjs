// End-to-end test of the web app: wrangler pages dev (real Functions + local D1) + fake Claude + a real browser.
// Run: node test/run.mjs   (needs npm install in alfred-web)
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8799, MOCK = 8798, BASE = `http://127.0.0.1:${PORT}`, PW = 'test-pass-123';
const out = join(here, 'out');
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });

let pass = 0, failN = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ok  ' + name); } else { failN++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const procs = [];
const start = (cmd, args, env = {}) => { const p = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); procs.push(p); let logTxt = ''; p.stdout.on('data', d => { logTxt += d; }); p.stderr.on('data', d => { logTxt += d; }); p.log = () => logTxt; return p; };
const stopAll = () => procs.forEach(p => { try { p.kill('SIGTERM'); } catch {} });
process.on('exit', stopAll);

async function waitFor(url, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { const r = await fetch(url); if (r.status < 500 || r.status === 503) return; } catch {} await sleep(400); }
  throw new Error('server did not start: ' + url);
}

execFileSync('node', ['build.mjs'], { cwd: root, stdio: 'inherit' });
const mock = start('node', ['test/mock.mjs'], { MOCK_PORT: String(MOCK) });
const wr = start(join(root, 'node_modules/.bin/wrangler'), ['pages', 'dev', 'public', '--d1', 'DB', '--compatibility-date=2026-12-01', '--port', String(PORT), '--ip', '127.0.0.1',
  '--persist-to', join(out, 'state'), '--binding', `ALFRED_PASSWORD=${PW}`, '--binding', 'ANTHROPIC_API_KEY=sk-test', '--binding', `ANTHROPIC_BASE_URL=http://127.0.0.1:${MOCK}`], { CI: '1', WRANGLER_SEND_METRICS: 'false' });
try {
  await waitFor(`http://127.0.0.1:${MOCK}/__log`);
  await waitFor(BASE + '/api/me', 90000);
} catch (e) { console.log(wr.log().slice(-3000)); throw e; }
const mlog = async () => (await fetch(`http://127.0.0.1:${MOCK}/__log`)).json();

console.log('API');
{
  let r = await fetch(BASE + '/api/me'); ok(r.status === 401, 'signed out → 401');
  r = await fetch(BASE + '/api/db?c=reminders'); ok(r.status === 401, 'db needs sign-in');
  r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ password: PW }) });
  ok(r.status === 403, 'cross-site login blocked');
  r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ password: 'nope' }) });
  ok(r.status === 401, 'wrong password → 401');
  r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ password: PW }) });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  ok(r.ok && /^alfred_s=\d+\./.test(cookie), 'right password → cookie');
  ok(/HttpOnly/i.test(r.headers.get('set-cookie')) && /SameSite=Lax/i.test(r.headers.get('set-cookie')), 'cookie is HttpOnly + SameSite');
  const H = { cookie, origin: BASE, 'content-type': 'application/json' };
  r = await fetch(BASE + '/api/db?c=../x', { headers: H }); ok(r.status === 400, 'bad collection name refused');
  r = await fetch(BASE + '/api/db?d=facts/a1', { method: 'PUT', headers: H, body: JSON.stringify({ data: { text: 'Likes espresso', n: 1 } }) }); ok(r.ok, 'set');
  r = await fetch(BASE + '/api/db?d=facts/a1', { method: 'PATCH', headers: H, body: JSON.stringify({ data: { n: 2 } }) }); ok(r.ok, 'update');
  r = await (await fetch(BASE + '/api/db?d=facts/a1', { headers: H })).json(); ok(r.exists && r.data.text === 'Likes espresso' && r.data.n === 2, 'update keeps other fields');
  r = await fetch(BASE + '/api/db?d=facts/missing', { method: 'PATCH', headers: H, body: JSON.stringify({ data: { n: 2 } }) }); ok(r.status === 404, 'update of a missing doc → 404');
  r = await (await fetch(BASE + '/api/db?c=facts', { method: 'POST', headers: H, body: JSON.stringify({ data: { text: 'Added' } }) })).json(); ok(typeof r.id === 'string', 'add returns id');
  r = await (await fetch(BASE + '/api/db?c=facts', { headers: H })).json(); ok(r.docs.length === 2, 'list', JSON.stringify(r));
  r = await fetch(BASE + '/api/db?d=facts/a1', { method: 'DELETE', headers: H }); ok(r.ok, 'delete');
  r = await (await fetch(BASE + '/api/db?c=facts', { headers: H })).json(); ok(r.docs.length === 1, 'deleted');
  r = await fetch(BASE + '/api/db?d=facts/x', { method: 'PUT', headers: { ...H, origin: 'https://evil.example' }, body: '{"data":{}}' }); ok(r.status === 403, 'cross-site write blocked');
  // rate limit: 8 wrong tries, then even the right password waits
  for (let i = 0; i < 8; i++) await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'cf-connecting-ip': '9.9.9.9' }, body: '{"password":"x"}' });
  r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'cf-connecting-ip': '9.9.9.9' }, body: JSON.stringify({ password: PW }) });
  ok(r.status === 429, 'too many wrong tries → 429');
  // a tampered cookie is refused
  r = await fetch(BASE + '/api/me', { headers: { cookie: cookie.replace(/.$/, c => c === 'A' ? 'B' : 'A') } }); ok(r.status === 401, 'tampered cookie refused');
  await fetch(`http://127.0.0.1:${MOCK}/__reset`);
}

console.log('Browser');
const browser = await chromium.launch();
const errors = [];
const fakeSR = () => {
  // Fake speech recognition, iOS style: each new piece repeats everything said so far.
  class SR {
    start() { setTimeout(() => { this.onstart && this.onstart(); }, 50);
      const R = (t, f) => Object.assign([{ transcript: t }], { isFinal: f });
      setTimeout(() => this.onresult && this.onresult({ resultIndex: 0, results: [R('Hello from', false)] }), 200);
      setTimeout(() => this.onresult && this.onresult({ resultIndex: 0, results: [R('Hello from', true), R('Hello from my phone', false)] }), 400); }
    stop() { setTimeout(() => { this.onend && this.onend(); }, 50); }
    abort() { this.stop(); }
  }
  window.webkitSpeechRecognition = SR; window.SpeechRecognition = SR;
};
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await ctx.addInitScript(fakeSR);
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/favicon|fonts\.g|ERR_|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
page.on('dialog', d => d.accept());

await page.goto(BASE + '/');
await page.waitForSelector('#awLogin', { timeout: 10000 });
ok(await page.isVisible('#awPw'), 'login screen shows');
await page.screenshot({ path: join(out, 'login.png') });
await page.fill('#awPw', 'wrong'); await page.click('#awGo');
await page.waitForFunction(() => document.querySelector('#awErr').textContent.length > 0);
ok(/Wrong password/.test(await page.textContent('#awErr')), 'wrong password message');
await page.fill('#awPw', PW); await page.click('#awGo');
await page.waitForLoadState('load');
await page.waitForFunction(() => !document.querySelector('#awLogin') && document.querySelector('#inp'), null, { timeout: 15000 });
ok(true, 'signed in, app shows');
await page.waitForFunction(() => document.querySelector('#dot') && document.querySelector('#dot').classList.contains('on'), null, { timeout: 10000 }).then(() => ok(true, 'Claude connected (dot on)'), () => ok(false, 'Claude connected (dot on)'));
ok(!(await page.isHidden('#attBtn')), 'photo button shows');

const sendText = async t => { await page.fill('#inp', t); await page.press('#inp', 'Enter'); };
const lastAnswer = async () => page.evaluate(() => { const a = [...document.querySelectorAll('.msg')].filter(m => !m.classList.contains('me')); return a.length ? a[a.length - 1].textContent : ''; });
const idle = () => page.waitForFunction(() => { const b = document.querySelector('#sendBtn'); return b && !document.querySelector('.bar').classList.contains('busy') && !/stop/i.test(b.getAttribute('aria-label') || b.title || ''); }, null, { timeout: 20000 }).catch(() => {});

await sendText('hello there'); await sleep(300); await idle();
await page.waitForFunction(() => document.body.textContent.includes('You said: hello there'), null, { timeout: 15000 }).then(() => ok(true, 'chat answer streams in'), async () => ok(false, 'chat answer streams in', await lastAnswer()));
let L = await mlog();
ok(L.length >= 1 && L[0].key === 'set', 'API key sent by the server', JSON.stringify(L[0] || {}));
ok(L[0] && L[0].model === 'claude-haiku-5-5' && L[0].effort === 'low' && L[0].thinking && L[0].thinking.type === 'disabled', 'small talk uses the quick model');
ok(L[0] && L[0].tools.includes('reminders') && L[0].tools.includes('rechner'), 'Alfred tools reach Claude', L[0] && L[0].tools.join(','));

await sendText('remind-test please'); await sleep(300); await idle();
await page.waitForFunction(() => document.body.textContent.includes('Done, Darius'), null, { timeout: 15000 }).then(() => ok(true, 'tool round finished'), async () => ok(false, 'tool round finished', await lastAnswer()));
L = await mlog(); const rt = L.filter(x => /remind-test/.test(x.said));
ok(rt.length >= 2 && rt[0].model === 'claude-sonnet-5-5' && rt[0].effort === 'medium', 'work request uses the default model', JSON.stringify(rt[0] || {}));
ok(rt[0] && rt[0].fallbacks === 'default' && /server-side-fallback/.test(rt[0].beta || ''), 'refusal fallback on for the default model');
let rem = await page.evaluate(() => fetch('/api/db?c=reminders').then(r => r.json()));
ok(rem.docs && rem.docs.some(d => d.data.title === 'Call Mario about the website'), 'reminder saved in D1 by the tool', JSON.stringify(rem).slice(0, 300));
await page.waitForFunction(() => document.body.textContent.includes('Call Mario about the website'), null, { timeout: 5000 }).then(() => ok(true, 'reminder shows in the app'), () => ok(false, 'reminder shows in the app'));

await sendText('calc-test'); await sleep(300); await idle();
await page.waitForFunction(() => document.body.textContent.includes('296.31'), null, { timeout: 15000 }).then(() => ok(true, 'calculator tool result 296.31'), async () => ok(false, 'calculator tool result', await lastAnswer()));

await sendText('refuse-me'); await sleep(300); await idle();
await page.waitForFunction(() => document.body.textContent.includes('declined'), null, { timeout: 15000 }).then(() => ok(true, 'refusal shown'), async () => ok(false, 'refusal shown', await lastAnswer()));
await sendText('fail-now'); await sleep(300); await idle();
await page.waitForFunction(() => /Rate limit|Limit erreicht/.test(document.body.textContent), null, { timeout: 15000 }).then(() => ok(true, 'rate limit shown'), async () => ok(false, 'rate limit shown', await lastAnswer()));

// web search
if (!(await page.isHidden('#webBtn'))) {
  await page.click('#webBtn'); await sendText('price search near me'); await sleep(300); await idle();
  await page.waitForFunction(() => document.body.textContent.includes('150 euros'), null, { timeout: 15000 }).then(() => ok(true, 'web search answer'), () => ok(false, 'web search answer'));
  L = await mlog(); const w = L.find(x => /price search/.test(x.said));
  ok(w && w.tools.length === 1 && w.tools[0] === 'web_search', 'web search tool only', w && w.tools.join(','));
  ok(await page.evaluate(() => !!document.querySelector('a[href="https://example.com/prices"]')), 'source link shown');
} else ok(false, 'web button visible');

// stop
await sendText('slow-please'); await sleep(900);
await page.click('#sendBtn').catch(() => {});
await page.waitForFunction(() => /Stopped|Gestoppt/.test(document.body.textContent), null, { timeout: 10000 }).then(() => ok(true, 'stop works'), async () => ok(false, 'stop works', await lastAnswer()));
await idle();

// photo
writeFileSync(join(out, 'p.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64'));
await page.setInputFiles('#attFile', join(out, 'p.png')); await sleep(400);
await sendText('photo-test'); await sleep(300); await idle();
await page.waitForFunction(() => document.body.textContent.includes('I can see your photo'), null, { timeout: 15000 }).then(() => ok(true, 'photo answer'), () => ok(false, 'photo answer'));
L = await mlog(); ok(L.some(x => /photo-test/.test(x.said) && x.images), 'photo sent to Claude as image');

// voice note (fake iOS-style recognition)
ok(!(await page.isHidden('#micBtn')), 'mic button shows');
await page.click('#micBtn');
await page.waitForFunction(() => document.querySelector('.bar').classList.contains('recording'), null, { timeout: 5000 }).then(() => ok(true, 'recording UI'), () => ok(false, 'recording UI'));
await sleep(700);
await page.screenshot({ path: join(out, 'recording.png') });
await page.click('#micBtn');
await page.waitForFunction(() => !document.querySelector('.bar').classList.contains('recording'), null, { timeout: 5000 }).catch(() => {});
const said = (await page.inputValue('#inp')).trim();
ok(said === 'Hello from my phone', 'voice text without repeats', JSON.stringify(said));
await page.fill('#inp', '');

// reload: data and chat survive
await page.reload(); await page.waitForSelector('#inp'); await sleep(1500);
ok(await page.evaluate(() => document.body.textContent.includes('Call Mario about the website')), 'reminder still there after reload');
ok(!(await page.$('#awLogin')), 'still signed in after reload');

// restore a backup
const backup = { app: 'Alfred', exported: '2026-12-19T10:00:00Z', facts: [{ id: 'f_restored', text: 'Restored fact' }], memory: { projects: { text: '| P | S |' } }, settings: { goal: { id: 'goal', monthly: 2000 } } };
writeFileSync(join(out, 'backup.json'), JSON.stringify(backup));
await page.setInputFiles('#restoreFile', join(out, 'backup.json'));
await page.waitForFunction(() => /ersetzt|replaced/.test((document.querySelector('#backupNote') || {}).textContent || ''), null, { timeout: 10000 });
await page.evaluate(() => document.querySelector('#restoreBtn').click());   // second tap confirms
await page.waitForFunction(() => /restored|wiederhergestellt/.test((document.querySelector('#backupNote') || {}).textContent || ''), null, { timeout: 10000 }).then(() => ok(true, 'restore finished'), () => ok(false, 'restore finished'));
const fx = await page.evaluate(() => Promise.all(['facts', 'memory', 'settings'].map(c => fetch('/api/db?c=' + c).then(r => r.json()))));
ok(fx[0].docs.some(d => d.id === 'f_restored') && fx[1].docs.some(d => d.id === 'projects') && fx[2].docs.some(d => d.id === 'goal' && d.data.monthly === 2000), 'backup items written', JSON.stringify(fx).slice(0, 300));

// a second device sees the same data after signing in
const ctx2 = await browser.newContext({ viewport: { width: 1100, height: 800 } });
const p2 = await ctx2.newPage();
p2.on('pageerror', e => errors.push('pageerror(2): ' + e.message));
await p2.goto(BASE + '/'); await p2.waitForSelector('#awPw'); await p2.fill('#awPw', PW); await p2.click('#awGo');
await p2.waitForFunction(() => !document.querySelector('#awLogin') && document.querySelector('#inp'), null, { timeout: 15000 });
await p2.waitForFunction(() => document.body.textContent.includes('Call Mario about the website'), null, { timeout: 8000 }).then(() => ok(true, 'second device sees the reminder'), () => ok(false, 'second device sees the reminder'));
await p2.screenshot({ path: join(out, 'desktop.png') });

await page.screenshot({ path: join(out, 'phone.png') });
ok(!errors.length, 'no page errors', errors.slice(0, 5).join(' | '));
await browser.close();
stopAll();
console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
