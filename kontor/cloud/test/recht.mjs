// Rechtstexte: vollständig, passend zu den Einstellungen, und ohne Freigabe kein Start.
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), tmp = mkdtempSync(join(tmpdir(), 'kontor-recht-')); let bad = 0;
const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : x); };
const voll = { supabaseUrl: 'https://x.supabase.co', supabaseKey: 'sb_publishable_x', appUrl: 'https://app.example.de', legalVersion: '2027-01', login: ['google'], firma: { name: 'Muster <App>', inhaber: 'Max Muster', strasse: 'Weg 1', ort: '12345 Ort', email: 'info@example.de', telefon: '030 1', ustId: '', register: '', umsatzsteuer: false }, dienste: { hosting: 'Host GmbH, Deutschland', mail: 'Mail GmbH, Deutschland' }, freigabe: { rechtstexte: true, vertraege: true, sicherungen: true, zweiFaktor: true } };
let i = 0; const build = (cfg, prod = true) => { const f = join(tmp, ++i + '.json'), out = join(tmp, 'd' + i); writeFileSync(f, JSON.stringify(cfg)); const r = spawnSync('node', [join(root, 'web/build.mjs'), '--config', f, '--out', out, ...(prod ? ['--prod'] : []), ...(process.env.APP ? ['--app', process.env.APP] : [])], { encoding: 'utf8' }); return { code: r.status, err: r.stderr, get: n => readFileSync(join(out, n + '.html'), 'utf8'), out }; };
const N = ['impressum', 'datenschutz', 'datenschutz-buchung', 'agb', 'avv'];
const a = build(voll); ok('alles freigegeben: Startversion gebaut', a.code === 0, a.err);
for (const n of N) { const t = a.get(n); ok(n + ' ohne Lücken', !/fehlt\]|\{\{|<!--|ENTWURF|Testversion|undefined|null/.test(t), t.match(/.{30}(fehlt\]|\{\{|<!--|undefined|null).{30}/)); for (const m of t.matchAll(/href="([\w-]+\.html)/g)) if (!existsSync(join(a.out, m[1]))) ok(n + ': Link ' + m[1], false); }
ok('Name sicher eingesetzt', a.get('agb').includes('Muster &lt;App&gt;')); ok('Google erwähnt, Apple nicht', /Meldest du dich mit Google an/.test(a.get('datenschutz')));
ok('Kleinunternehmer', /§ 19 UStG/.test(a.get('agb')));
const r = build({ ...voll, login: [], firma: { ...voll.firma, umsatzsteuer: true, register: 'HRB 1, Amtsgericht Ort' } }); ok('mit Umsatzsteuer, Register, ohne Google', /zuzüglich der gesetzlichen Umsatzsteuer/.test(r.get('agb')) && /HRB 1/.test(r.get('impressum')) && !/Meldest du dich mit/.test(r.get('datenschutz')) && /zzgl\. USt/.test(readFileSync(join(r.out, 'config.js'), 'utf8')));
for (const k of Object.keys(voll.freigabe)) { const x = build({ ...voll, freigabe: { ...voll.freigabe, [k]: false } }); ok('ohne Freigabe „' + k + '“ kein Start', x.code === 1 && x.err.includes(k), x.err); }
for (const [n, c] of [['Umsatzsteuer', { ...voll, firma: { ...voll.firma, umsatzsteuer: null } }], ['Anschrift', { ...voll, firma: { ...voll.firma, strasse: '' } }], ['Dienste', { ...voll, dienste: {} }]]) ok('ohne ' + n + ' kein Start', build(c).code === 1);
const t = build({ ...voll, freigabe: {} }, false); ok('Testversion ist gekennzeichnet', t.code === 0 && N.every(n => /noch nicht freigegeben/.test(t.get(n))));
console.log(bad ? bad + ' FEHLER' : 'ALLES OK'); process.exit(bad ? 1 : 0);
