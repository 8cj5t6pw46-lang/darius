// Anmeldung gegen die ECHTEN Supabase-Teile: Postgres, supabase/auth (Anmeldeserver), PostgREST, echter Mailversand an ein Test-Postfach.
// Nicht Teil von npm test, weil die Programme erst besorgt werden müssen:
//   GOTRUE=/pfad/zu/auth-programm GOTRUE_DIR=/pfad/zum/quelltext POSTGREST=/pfad/zu/postgrest PGBIN=/usr/lib/postgresql/16/bin node test/real.mjs
import http from 'node:http';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync, chownSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const { GOTRUE, GOTRUE_DIR, POSTGREST, PGBIN, APP, SHOTS } = process.env;
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), tmp = mkdtempSync(join(tmpdir(), 'kontor-echt-')), P = 7100, SECRET = 'ein-test-geheimnis-mit-mindestens-32-zeichen';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = role => { const p = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role, iss: 'supabase', exp: 4102444800 }); return p + '.' + createHmac('sha256', SECRET).update(p).digest('base64url'); };
const ANON = jwt('anon'), SERVICE = jwt('service_role'), procs = [], logs = {}, wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); };
const run = (n, c, a, o = {}) => { const p = spawn(c, a, { stdio: ['ignore', 'pipe', 'pipe'], ...o }); logs[n] = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { logs[n] += d; }); procs.push(p); return p; };
const until = async (n, f, ms = 25000) => { const t = Date.now(); while (!(await f().catch(() => false))) { if (Date.now() - t > ms) throw Error('startet nicht: ' + n + '\n' + (logs[n] || '').slice(-900)); await wait(150); } };
process.on('exit', () => { procs.reverse().forEach(p => p.kill('SIGKILL')); rmSync(tmp, { recursive: true, force: true }); });

// ---------- Postgres ----------
const pg = join(tmp, 'pg'), uid = +execFileSync('id', ['-u', 'postgres']), gid = +execFileSync('id', ['-g', 'postgres']); chmodSync(tmp, 0o755);
execFileSync('mkdir', [pg]); chownSync(pg, uid, gid);
execFileSync(join(PGBIN, 'initdb'), ['-D', pg, '-A', 'trust', '-U', 'supabase_admin', '-E', 'UTF8', '--locale=C.UTF-8'], { uid, gid, cwd: '/' });
run('postgres', join(PGBIN, 'postgres'), ['-D', pg, '-p', String(P + 5), '-k', pg, '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'], { uid, gid, cwd: '/' });
const psql = (sql, user = 'supabase_admin') => execFileSync(join(PGBIN, 'psql'), ['-h', '127.0.0.1', '-p', String(P + 5), '-U', user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', '-f', '-'], { input: sql }).toString().trim();
await until('postgres', async () => { execFileSync(join(PGBIN, 'pg_isready'), ['-h', '127.0.0.1', '-p', String(P + 5)]); return true; });
psql(`create role postgres login createrole createdb bypassrls; grant all on database postgres to postgres; grant create,usage on schema public to postgres with grant option;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator login noinherit; grant anon,authenticated,service_role to authenticator; grant anon,authenticated,service_role to postgres;
create role supabase_auth_admin noinherit createrole login; create schema auth authorization supabase_auth_admin; grant create on database postgres to supabase_auth_admin; alter role supabase_auth_admin set search_path='auth';
grant usage on schema public,auth to anon,authenticated,service_role,postgres;
create schema storage; grant usage on schema storage to anon,authenticated,service_role,postgres; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,primary key(bucket_id,name));
alter table storage.objects enable row level security; create function storage.foldername(n text) returns text[] language sql immutable as $f$ select (string_to_array(n,'/'))[1:array_length(string_to_array(n,'/'),1)-1] $f$; alter table storage.objects owner to postgres; alter table storage.buckets owner to postgres;`);
psql('alter default privileges in schema public grant all on tables to anon,authenticated,service_role; alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;', 'postgres');

// ---------- Postfach ----------
const mails = [];
net.createServer(s => { let d = false, b = '', to = ''; s.write('220 test\r\n'); s.on('error', () => {}); s.on('data', x => { b += x; if (d) { const i = b.indexOf('\r\n.\r\n'); if (i < 0) return; const raw = b.slice(0, i).replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); mails.push({ t: Date.now(), to, raw, code: (/<h2>(\d+)<\/h2>/.exec(raw) || [])[1], subject: (/^Subject: (.*)$/m.exec(raw) || [])[1] }); b = ''; d = false; s.write('250 ok\r\n'); return; } let i; while ((i = b.indexOf('\r\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 2); if (/^EHLO/i.test(l)) s.write('250-test\r\n250 8BITMIME\r\n'); else if (/^RCPT/i.test(l)) { to = /<(.*?)>/.exec(l)[1]; s.write('250 ok\r\n'); } else if (/^DATA/i.test(l)) { d = true; s.write('354 go\r\n'); return; } else if (/^QUIT/i.test(l)) { s.end('221 bye\r\n'); } else s.write('250 ok\r\n'); } }); }).listen(P + 6, '127.0.0.1');
const mailFor = async (m, n) => { await until('Mail an ' + m, async () => mails.filter(x => x.to === m).length >= n, 9000); return mails.filter(x => x.to === m)[n - 1]; };

// ---------- App bauen, Eingangstür (wie bei Supabase) ----------
writeFileSync(join(tmp, 'c.json'), JSON.stringify({ supabaseUrl: `http://127.0.0.1:${P}`, supabaseKey: ANON, appUrl: `http://127.0.0.1:${P + 1}`, legalVersion: 'test', login: [], pollMs: 900, firma: {} }));
const dist = join(tmp, 'dist'); execFileSync('node', [join(root, 'web/build.mjs'), '--config', join(tmp, 'c.json'), '--out', dist, ...(APP ? ['--app', APP] : [])]);
const readme = readFileSync(join(root, 'README.md'), 'utf8'), tpl = /- Text: `(.*)`/.exec(readme)[1], subj = /- Subject: `(.*)`/.exec(readme)[1]; // genau die Vorlage aus der Anleitung
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, seen = [];
http.createServer((q, r) => {
  if (q.url === '/tpl') { r.writeHead(200, { 'content-type': 'text/html' }); r.end(tpl); return; }
  if (q.method === 'OPTIONS') { r.writeHead(204, { ...cors, 'access-control-allow-headers': q.headers['access-control-request-headers'] || '*' }); r.end(); return; }
  const m = /^\/(auth|rest)\/v1(\/.*)$/.exec(q.url), f = /^\/functions\/v1\/konto/.test(q.url);
  if (/^\/storage\/v1\/object\/list/.test(q.url)) { r.writeHead(200, { ...cors, 'content-type': 'application/json' }); r.end('[]'); return; }
  if (!m && !f) { r.writeHead(404, cors); r.end('{}'); return; }
  const z = http.request({ host: '127.0.0.1', port: f ? P + 4 : m[1] === 'auth' ? P + 2 : P + 3, path: f ? '/' : m[2], method: q.method, headers: { ...q.headers, host: 'x' } }, a => { if (a.statusCode >= 400) seen.push(q.method + ' ' + q.url.slice(0, 70) + ' ' + a.statusCode); const h = { ...a.headers }; for (const k in h) if (k.startsWith('access-control')) delete h[k]; r.writeHead(a.statusCode, { ...h, ...cors }); a.pipe(r); });
  z.on('error', () => { r.writeHead(502, cors); r.end(); }); q.pipe(z);
}).listen(P, '127.0.0.1');
const MT = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }, csp = /Content-Security-Policy: (.+)/.exec(readFileSync(join(dist, '_headers'), 'utf8'))[1];
http.createServer((q, r) => { const p = new URL(q.url, 'http://x').pathname, f = join(dist, p === '/' ? 'index.html' : p); if (!existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MT[extname(f)] || 'application/octet-stream', 'content-security-policy': csp }); r.end(readFileSync(f)); }).listen(P + 1, '127.0.0.1');

// ---------- echte Server ----------
const NOP = { NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
const G = { ...process.env, ...NOP, GOTRUE_JWT_SECRET: SECRET, GOTRUE_JWT_EXP: '100', GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'supabase_admin,service_role', GOTRUE_DB_DRIVER: 'postgres', DB_NAMESPACE: 'auth', DATABASE_URL: `postgres://supabase_auth_admin@127.0.0.1:${P + 5}/postgres?sslmode=disable`, API_EXTERNAL_URL: `http://127.0.0.1:${P}/auth/v1`, GOTRUE_API_HOST: '127.0.0.1', PORT: String(P + 2), GOTRUE_SITE_URL: `http://127.0.0.1:${P + 1}`, GOTRUE_DB_MIGRATIONS_PATH: join(GOTRUE_DIR, 'migrations'),
  GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'false', GOTRUE_MAILER_OTP_EXP: '600', GOTRUE_MAILER_OTP_LENGTH: '6', GOTRUE_PASSWORD_MIN_LENGTH: '10', GOTRUE_SMTP_HOST: '127.0.0.1', GOTRUE_SMTP_PORT: String(P + 6), GOTRUE_SMTP_ADMIN_EMAIL: 'kontor@example.com', GOTRUE_SMTP_SENDER_NAME: 'Kontor', GOTRUE_SMTP_MAX_FREQUENCY: '60s', GOTRUE_RATE_LIMIT_EMAIL_SENT: '100', GOTRUE_MAILER_ALLOW_UNREACHABLE_DOMAINS: 'true',
  GOTRUE_MAILER_TEMPLATES_CONFIRMATION: `http://127.0.0.1:${P}/tpl`, GOTRUE_MAILER_TEMPLATES_MAGIC_LINK: `http://127.0.0.1:${P}/tpl`, GOTRUE_MAILER_SUBJECTS_CONFIRMATION: subj, GOTRUE_MAILER_SUBJECTS_MAGIC_LINK: subj };
await new Promise((z, x) => run('migrate', GOTRUE, ['migrate'], { env: G, cwd: tmp }).on('exit', c => c ? x(Error('migrate\n' + logs.migrate.slice(-900))) : z()));
psql('grant select,references,trigger on auth.users to postgres; grant usage on schema auth to postgres;'); for (const f of readdirSync(join(root, 'supabase/migrations')).sort()) psql(readFileSync(join(root, 'supabase/migrations', f), 'utf8'), 'postgres');
run('auth', GOTRUE, ['serve'], { env: G, cwd: tmp });
writeFileSync(join(tmp, 'rest.conf'), `db-uri="postgres://authenticator@127.0.0.1:${P + 5}/postgres"\ndb-schemas="public"\ndb-anon-role="anon"\njwt-secret="${SECRET}"\nserver-host="127.0.0.1"\nserver-port=${P + 3}\n`); run('rest', POSTGREST, [join(tmp, 'rest.conf')]);
run('konto', join(root, 'node_modules/.bin/deno'), ['run', '--no-prompt', '--allow-net', '--allow-env', '--config', join(root, 'supabase/functions/deno.json'), join(root, 'supabase/functions/konto/index.ts')], { env: { ...process.env, ...NOP, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${P + 4}`, DENO_NO_UPDATE_CHECK: '1', APP_URL: `http://127.0.0.1:${P + 1}`, SUPABASE_URL: `http://127.0.0.1:${P}`, SUPABASE_SERVICE_ROLE_KEY: SERVICE, STRIPE_SECRET_KEY: 'x' } });
for (const [n, p] of [['auth', '2/health'], ['rest', '3/'], ['konto', '4/']]) await until(n, async () => (await fetch(`http://127.0.0.1:${(P + +p[0]) + p.slice(1)}`, { method: n === 'konto' ? 'OPTIONS' : 'GET' })).status < 500);

// ---------- Ablauf im Browser ----------
const b = await chromium.launch(), errs = [], pages = [], U = `http://127.0.0.1:${P + 1}/`, M = 'chefin@example.com';
const dev = async () => { const p = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message)); pages.push(p); return p; };
const ready = async p => { await p.waitForSelector('.kg', { state: 'detached' }); await p.waitForFunction(() => { try { return loaded } catch (e) { return false } }); };
const saved = p => p.waitForFunction(() => CLOUD.st === 'ok' && !CLOUD.busy && BASE && BASE.ts === ROOT.ts), err = async p => { await p.waitForFunction(() => (document.querySelector('.kg-e') || {}).textContent); return p.textContent('.kg-e'); };
const mail = async (p, m) => { await p.waitForSelector('#kg-m'); await p.fill('#kg-m', m); await p.click('.kg [type=submit]'); };
try {
  const p = await dev(); await p.goto(U); await mail(p, 'Chefin@Example.com'); await p.waitForSelector('#kg-c'); const m1 = await mailFor(M, 1); console.log('     Mail:', m1.subject);
  ok('Mail mit 6-stelligem Code im Betreff und Text', /^\d{6}$/.test(m1.code) && m1.subject.includes(m1.code) && !/https?:\/\//.test(m1.raw.split('\r\n\r\n').slice(1).join('')), m1);
  await p.fill('#kg-c', m1.code === '111111' ? '222222' : '111111'); ok('falscher Code gemeldet', /Code stimmt nicht/.test(await err(p)));
  await p.fill('#kg-c', m1.code); await ready(p); ok('neues Konto: drin', await p.evaluate(() => !S.type));
  ok('Testphase angelegt, Zustimmung gespeichert', psql(`select a.plan||' '||a.status||' '||(u.raw_user_meta_data->>'agb') from public.accounts a join auth.users u on u.id=a.user_id`) === 'trial trialing test', 0);
  await p.click('[data-ty="beauty"]'); await p.fill('#ob-n', 'Echt GmbH'); await p.click('#ob-go'); await saved(p); ok('Betrieb in der echten Datenbank gespeichert', +psql(`select count(*) from docs`) > 1);

  const x = await dev(); await x.goto(U); await mail(x, M); await x.waitForSelector('#kg-c'); await x.fill('#kg-c', m1.code); ok('gebrauchter Code gilt nicht nochmal', /Code stimmt nicht/.test(await err(x)));
  const m2 = await mailFor(M, 2); await x.fill('#kg-c', m2.code); await ready(x); ok('zweites Gerät: gleiche Daten', await x.evaluate(() => S.f.name === 'Echt GmbH'));
  const y = await dev(); await y.goto(U); await mail(y, M); ok('dritte Anforderung in derselben Minute: verständlich erklärt', /eine Minute/.test(await err(y)), await err(y));
  await Promise.all([p, x].map((q, i) => q.evaluate(i => { closeSheet(); lastInput = 0; S.todos.push({ id: 'e' + i, t: 'Echt ' + i, due: '', prio: 'mittel', done: false }); persist(); clearTimeout(rT); return cloudSave() }, i)));
  const both = () => S.todos.filter(t => /^e\d$/.test(t.id)).length === 2; await Promise.all([p, x].map(q => q.waitForFunction(both, null, { timeout: 15000 }))); ok('zwei Geräte gleichzeitig: nichts verloren', true);

  await p.evaluate(() => show('mehr')); await p.waitForSelector('#mh-konto [data-k=pw]'); await p.click('#mh-konto [data-k=pw]'); await p.fill('#kg-p', 'ein langer satz 1'); await p.click('.kg [type=submit]'); await p.waitForSelector('.kg', { state: 'detached' });
  await x.evaluate(() => { S.todos.push({ id: 'rest', t: 'Vor dem Abmelden', due: '', prio: 'mittel', done: false }); persist() }); await saved(x);
  await x.waitForSelector('#kg-m', { timeout: 150000 }); ok('neues Passwort: anderes Gerät muss sich neu anmelden, seine Daten bleiben da', await x.evaluate(() => /Vor dem Abmelden/.test(localStorage.kontor_multi_v2)));
  await wait(Math.max(0, m2.t + 61000 - Date.now())); await mail(x, M); await x.waitForSelector('#kg-c'); await x.fill('#kg-c', (await mailFor(M, 3)).code); await ready(x); ok('wieder angemeldet, alles da', await x.evaluate(() => S.todos.some(t => t.id === 'rest')));
  await y.click('[data-m=pw]'); await y.fill('#kg-m', M); await y.fill('#kg-p', 'falsch falsch'); await y.click('.kg [type=submit]'); ok('falsches Passwort gemeldet', /Passwort stimmt nicht/.test(await err(y)));
  await y.fill('#kg-p', 'ein langer satz 1'); await y.click('.kg [type=submit]'); await ready(y); ok('Anmelden mit Passwort', await y.evaluate(() => S.f.name === 'Echt GmbH'));

  const biz = await p.evaluate(() => { S.onl = { on: true, lead: 0, days: 30 }; S.hours = { days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '18:00' }; persist(); pushPub(ROOT.activeId); startOnline(); return ROOT.activeId }); await saved(p); for (let i = 0; i < 60 && psql(`select count(*) from pub where biz_id='${biz}'`) !== '1'; i++) await wait(250);
  const k = await dev(); await k.goto(U + '#buchen-' + biz); await k.waitForSelector('[data-bsvc]'); await k.click('[data-bsvc]'); await k.click('[data-bday]:not([disabled])'); await k.click('[data-btime]'); await k.fill('#bq-n', 'Lena'); await k.fill('#bq-t', '0170 1234567'); await k.click('[data-bact=send]'); await k.waitForFunction(() => /gesendet/.test(document.querySelector('#book').textContent)); await p.waitForFunction(() => pendingFor(ROOT.activeId).length === 1, null, { timeout: 15000 }); ok('Kunde bucht ohne Konto, Betrieb sieht es', true);

  const n = await dev(); await n.goto(U); await mail(n, 'andere@example.com'); await n.waitForSelector('#kg-c'); await n.fill('#kg-c', (await mailFor('andere@example.com', 1)).code); await ready(n); ok('anderer Kunde sieht nichts Fremdes', await n.evaluate(async () => !/Echt/.test(JSON.stringify(ROOT))));
  const t0 = await p.evaluate(() => JSON.parse(localStorage.kontor_auth).access_token); await p.waitForFunction(t => JSON.parse(localStorage.kontor_auth).access_token !== t, t0, { timeout: 75000 }); await p.evaluate(() => { S.todos.push({ id: 'spaet', t: 'Später', due: '', prio: 'mittel', done: false }); persist() }); await saved(p); ok('Sitzung verlängert sich von selbst, speichern geht weiter', true);
  await x.reload(); await ready(x); ok('App später neu geöffnet: noch angemeldet', await x.evaluate(() => S.todos.some(t => t.id === 'spaet')));

  await p.evaluate(() => show('mehr')); await p.click('#mh-konto [data-k=out]'); await p.waitForSelector('#kg-m'); ok('Abmelden leert das Gerät', await p.evaluate(() => !/Echt GmbH/.test(JSON.stringify(localStorage)))); await x.waitForTimeout(2500); ok('andere Geräte bleiben angemeldet', !(await x.$('.kg')));
  await x.evaluate(() => show('mehr')); await x.click('#mh-konto [data-k=del]'); await x.fill('#kg-x', 'LÖSCHEN'); await x.click('.kg [type=submit]'); await x.waitForSelector('#kg-m'); ok('Konto gelöscht, alles weg', psql(`select (select count(*) from auth.users where email='${M}')+(select count(*) from docs where data::text like '%Echt GmbH%')+(select count(*) from bookings)`) === '0');
  await y.waitForSelector('#kg-m', { timeout: 20000 }); ok('drittes Gerät wird abgemeldet und geleert', await y.evaluate(() => !/Echt GmbH/.test(JSON.stringify(localStorage))));
} catch (e) { bad++; console.log('FAIL', e.stack.slice(0, 600)); for (const [i, p] of pages.entries()) { await p.screenshot({ path: join(SHOTS || '/tmp', 'echt' + i + '.png') }).catch(() => {}); } for (const n of ['auth', 'rest', 'konto']) console.log('---', n, logs[n].slice(-700)); }
ok('keine Fehler im Browser', !errs.length, [...new Set(errs)].slice(0, 5)); if (bad) console.log(seen.slice(-15).join('\n'));
await b.close(); console.log(bad ? bad + ' FEHLER' : 'ALLES OK'); process.exit(bad ? 1 : 0);
