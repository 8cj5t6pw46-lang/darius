// Das Einrichtungsskript gegen einen nachgebauten Supabase-Verwaltungsserver: Vorschau ändert nichts, zweiter Lauf auch nicht, falsche Region stoppt.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const S = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'setup.mjs'), P = 5985, REF = 'abcdefghijklmnopqrst';
const M = { region: 'eu-central-1', da: false, auth: { smtp_host: null, mailer_otp_length: 8, rate_limit_email_sent: 2 }, sec: [], w: [], v: [] };
http.createServer((q, r) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => {
  const u = q.url.replace(`/v1/projects/${REF}`, ''), j = b ? JSON.parse(b) : null, a = o => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (q.headers.authorization !== 'Bearer t') { r.writeHead(401); r.end('{}'); return; }
  if (u === '') return a({ name: 'kontor', region: M.region, status: 'ACTIVE_HEALTHY' });
  if (u === '/database/query') { if (/^select to_regclass/.test(j.query)) return a([{ da: M.da, hist: M.da }]); if (/^select version/.test(j.query)) return a(M.v.map(version => ({ version }))); M.w.push(j.query); M.da = true; for (const x of j.query.matchAll(/schema_migrations\(version,name\) values \('(\d+)'/g)) M.v.push(x[1]); return a([]); }
  if (u === '/config/auth') { if (q.method === 'PATCH') { M.w.push(j); Object.assign(M.auth, j); } return a(M.auth); }
  if (u === '/secrets') { if (q.method === 'POST') { M.w.push('APP'); const n = j.map(x => x.name); M.sec = [...M.sec.filter(x => !n.includes(x.name)), ...j]; } return a(M.sec); }
  r.writeHead(404); r.end('{}');
}); }).listen(P, '127.0.0.1');
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x).slice(0, 600)); };
const run = (...a) => new Promise(z => { let o = ''; const p = spawn('node', [S, '--ref', REF, '--app', 'https://app.example.de', ...a], { env: { ...process.env, SUPABASE_API: `http://127.0.0.1:${P}`, SUPABASE_ACCESS_TOKEN: 't', KONTOR_OHNE_FUNKTIONEN: '1' } }); p.stdout.on('data', d => { o += d; }); p.stderr.on('data', d => { o += d; }); p.on('exit', c => z({ c, o })); });
let r = await run(); ok('Vorschau ändert nichts', !r.c && !M.w.length && /Nur Vorschau/.test(r.o), r);
r = await run('--los'); ok('Datenbank angelegt, alles in einem Schritt', !r.c && /^begin;[\s\S]*create table public\.accounts[\s\S]*commit;$/.test(M.w[0]), r);
ok('Anmeldung: Code 6-stellig, Adresse gesetzt', M.auth.mailer_otp_length === 6 && M.auth.site_url === 'https://app.example.de' && M.auth.mailer_autoconfirm === false, M.auth);
ok('ohne E-Mail-Dienst: Vorlage nicht angefasst, Hinweis da', !M.auth.mailer_subjects_magic_link && /E-Mail-Dienst/.test(r.o), r);
{ const k = n => M.sec.find(x => x.name === n)?.value || '', sq = M.w.find(x => /cron\.schedule/.test(x)) || ''; ok('Mitteilungen eingerichtet, Schlüssel nirgends angezeigt', k('PUSH_KEY').length === 64 && JSON.parse(k('VAPID_JWK')).d && sq.includes(k('PUSH_KEY')) && !r.o.includes(k('PUSH_KEY')) && !r.o.includes(JSON.parse(k('VAPID_JWK')).d), r); M.k = k('PUSH_KEY'); }
M.auth.smtp_host = 'smtp.example.de'; M.w = []; r = await run('--los'); ok('mit E-Mail-Dienst: Mail mit Code', /\{\{ \.Token \}\}/.test(M.auth.mailer_templates_magic_link_content) && /\{\{ \.Token \}\}/.test(M.auth.mailer_subjects_confirmation) && !/E-Mail-Dienst/.test(r.o), M.auth);
ok('Datenbank beim zweiten Mal nicht angefasst', !M.w.some(x => /create table/.test(x)), M.w);
M.w = []; r = await run('--los'); ok('dritter Lauf: Anmeldung passt schon', /passt schon/.test(r.o) && M.w.length === 1 && M.sec.find(x => x.name === 'PUSH_KEY').value === M.k, r);
M.v = ['0001']; M.w = []; r = await run('--los'); ok('nur das fehlende Update wird eingespielt', !r.c && M.w.length === 5 && /150000/.test(M.w[0]) && /2000-01-01/.test(M.w[1]) && !/create table public\.accounts/.test(M.w[0]) && M.v.join() === '0001,0002,0003,0004,0005', [r, M.v]);
M.region = 'us-east-1'; M.w = []; r = await run('--los'); ok('falsche Region: stoppt vorher', r.c === 1 && /Frankfurt/.test(r.o) && !M.w.length, r);
console.log(bad ? bad + ' FEHLER' : 'ALLES OK'); process.exit(bad ? 1 : 0);
