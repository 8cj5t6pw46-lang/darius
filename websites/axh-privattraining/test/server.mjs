// node test/server.mjs – prüft Regeln und Server gegen eine echte SQLite-Datenbank im Speicher.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as L from '../lib/logik.js';
import { onRequest } from '../functions/api/[[pfad]].js';

const sq = new DatabaseSync(':memory:'); sq.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const st = (sql, p = []) => ({ bind: (...x) => st(sql, x), first: async () => sq.prepare(sql).get(...p) ?? null, all: async () => ({ results: sq.prepare(sql).all(...p) }), run: async () => sq.prepare(sql).run(...p), los: () => /RETURNING/.test(sql) ? { results: sq.prepare(sql).all(...p) } : { results: [], meta: sq.prepare(sql).run(...p) } });
let vorBatch = null; // läuft einmal genau zwischen Prüfen und Speichern
const DB = { prepare: s => st(s), batch: async l => { sq.exec('BEGIN'); try { vorBatch?.(); vorBatch = null; const e = l.map(s => s.los()); sq.exec('COMMIT'); return e; } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
const env = { DB, ADMIN_PASSWORT: 'nur-ein-test-passwort', RESEND_API_KEY: 'x', MAIL_VON: 'a@b.de', MAIL_AN: 'team@b.de' };
let post = [], mailOk = true;
globalThis.fetch = async (u, o) => { assert.equal(u, 'https://api.resend.com/emails'); post.push(JSON.parse(o.body)); return new Response('{}', { status: mailOk ? 200 : 500 }); };
const ruf = async (m, p, b, { pw, ip = '1.1.1.1', e = env } = {}) => {
  const r = await onRequest({ env: e, params: { pfad: p.split('/') }, request: new Request('https://x.de/api/' + p, { method: m, body: b && JSON.stringify(b), headers: { 'cf-connecting-ip': ip, ...(pw && { authorization: 'Bearer ' + pw }) } }) });
  return { s: r.status, ...(await r.json()) };
};
const A = { pw: 'nur-ein-test-passwort' };

// Zeitrechnung
assert.equal(new Date(L.zeitpunkt('2027-01-10', 600)).toISOString(), '2027-01-10T09:00:00.000Z');
assert.equal(new Date(L.zeitpunkt('2027-07-10', 600)).toISOString(), '2027-07-10T08:00:00.000Z');
assert.equal(new Date(L.zeitpunkt('2027-03-28', 600)).toISOString(), '2027-03-28T08:00:00.000Z');
assert.equal(L.wochentag('2026-12-28'), 1);
const cfg0 = { ...L.LEER, trainer: ['Darius'], zeiten: [{ trainer: 'Darius', tag: 1, von: 960, bis: 1080, ort: 'Homburg' }] };
const jetzt = Date.parse('2026-12-27T15:30:00Z'); // Sonntag 16:30
assert.deepEqual(L.freieTermine(cfg0, new Set(), jetzt, { minuten: 60 }).filter(t => t.tag === '2026-12-28').map(t => t.von), [990, 1020], '24 Stunden Vorlauf');
assert.deepEqual(L.freieTermine({ ...cfg0, vorlaufStunden: 0 }, new Set(['Darius|2026-12-28|1020']), jetzt, { minuten: 60 }).filter(t => t.tag === '2026-12-28').map(t => t.von), [960]);
assert.equal(L.freieTermine({ ...cfg0, frei: [{ trainer: '', von: '2026-12-01', bis: '2027-12-31' }] }, new Set(), jetzt, { minuten: 60 }).length, 0);
assert.equal(L.freieTermine({ ...cfg0, trainer: [] }, new Set(), jetzt, { minuten: 60 }).length, 0);

// Leer, Zugang, Einstellungen
assert.deepEqual((await ruf('GET', 'termine')).angebote, []);
assert.equal((await ruf('GET', 'verwaltung')).s, 401);
assert.equal((await ruf('PUT', 'einstellungen', L.LEER, { pw: 'falsch' })).s, 401);
assert.equal((await ruf('GET', 'nix')).s, 404);
const cfg = { trainer: ['Darius', 'Marc-Noah'], angebote: [{ id: 'e', name: 'Einzeltraining', minuten: 60, preis: 100 }, { id: 'l', name: 'Lang', minuten: 90, preis: 200 }], zeiten: [1, 2, 3, 4, 5, 6, 7].map(tag => ({ trainer: 'Darius', tag, von: 600, bis: 1200, ort: 'Homburg' })), frei: [], vorlaufStunden: 24, tage: 28 };
for (const [k, v] of [['angebote', [{ id: 'e', name: 'X', minuten: 50, preis: 100 }]], ['zeiten', [cfg.zeiten[0], { ...cfg.zeiten[0], von: 900 }]], ['frei', [{ trainer: '', von: '2027-02-30', bis: '2027-03-01' }]], ['tage', 900]])
  assert.equal((await ruf('PUT', 'einstellungen', { ...cfg, [k]: v }, A)).s, 400, k);
assert.equal((await ruf('PUT', 'einstellungen', cfg, A)).s, 200);

// Buchen
const T = async i => (await ruf('GET', 'termine')).angebote[i || 0].termine;
const person = { name: 'Test', alter: '12', eltern: 'Mama Test', email: 'Test@Example.de', telefon: '0631 123456', zahlung: 'PayPal', schwerpunkt: 'Dribbling', agb: true };
const t = (await T())[4], b = { ...person, ...t, angebot: 'e', preis: 100, minuten: 60 };
assert.deepEqual(Object.keys((await ruf('POST', 'buchen', { ...b, eltern: '', agb: false, email: 'x' })).felder), ['eltern', 'email', 'agb']);
assert.equal((await ruf('POST', 'buchen', { ...b, preis: 1 })).s, 409, 'Preis vom Kunden zählt nicht');
assert.equal((await ruf('POST', 'buchen', { ...b, von: 605 })).s, 409);
assert.equal((await ruf('POST', 'buchen', { ...b, webseite: 'spam' })).s, 400);
assert.equal((await ruf('POST', 'buchen', b, { e: { ...env, RESEND_API_KEY: '' } })).s, 503, 'ohne E-Mail keine Buchung');
assert.equal(post.length, 0);
// Drei Leute gleichzeitig auf denselben Termin
const r = await Promise.all([1, 2, 3].map(i => ruf('POST', 'buchen', { ...b, email: i + '@x.de' }, { ip: 'g' + i })));
assert.deepEqual(r.map(x => x.s).sort(), [201, 409, 409]);
assert.equal(sq.prepare('SELECT count(*) n FROM buchungen').get().n, 1);
assert.equal(sq.prepare('SELECT count(*) n FROM belegt').get().n, 4);
assert.equal(post.length, 2); assert.match(post[0].text, /fest gebucht/); assert.equal(post[1].to[0], 'team@b.de');
const danach = (await T()).filter(x => x.tag === t.tag).map(x => x.von);
assert(!danach.includes(t.von) && !danach.includes(t.von - 30) && !danach.includes(t.von + 30), 'keine Überschneidung');
assert(!(await T(1)).some(x => x.tag === t.tag && x.von < t.von + 60 && x.von + 90 > t.von), 'auch nicht mit dem anderen Angebot');

// Wochenplan: Bewertung der Termine
const P = [{ art: 'Mannschaftstraining', tag: 2, von: 1080, bis: 1170 }, { art: 'Spiel', datum: '2027-01-09', von: 600, bis: 720 }];
const w = (tag, von) => L.bewerte(P, { tag, von }, 60);
assert.deepEqual(w('2027-01-04', 960), { stufe: 0, text: 'Passt gut' }); // Montag
assert.equal(w('2027-01-05', 1080).stufe, 2); assert.equal(w('2027-01-05', 1005).stufe, 2, '15 Minuten Abstand sind zu knapp'); assert.equal(w('2027-01-05', 960).text, 'Mannschaftstraining am selben Tag'); assert.equal(w('2027-01-05', 990).stufe, 1);
assert.equal(w('2027-01-08', 960).text, 'Am Tag vor dem Spiel'); assert.equal(w('2027-01-09', 960).text, 'Spiel am selben Tag'); assert.equal(w('2027-01-16', 660).stufe, 0, 'einmaliges Spiel zählt nur einmal');
for (const x of [[{ art: 'X', tag: 1, von: 1, bis: 2 }], [{ art: 'Spiel', von: 1, bis: 2 }], [{ art: 'Spiel', datum: '2027-02-30', von: 1, bis: 2 }], [{ art: 'Spiel', tag: 1, von: 9, bis: 2 }], [null], 'x', Array(21).fill(P[0])]) assert(L.pruefePlan(x).fehler);

// Profil: entsteht nur mit Wochenplan, öffnet nur mit dem Link, sichtbar für die Trainer
const profile = () => sq.prepare('SELECT * FROM profile').all(); assert.equal(profile().length, 0);
assert.ok((await ruf('POST', 'buchen', { ...b, plan: [{ art: 'Spiel' }] })).felder.plan);
post = []; const pb = await ruf('POST', 'buchen', { ...b, ...(await T())[60], email: 'profil@x.de', plan: [P[0], { ...P[1], datum: '2020-01-01' }] }, { ip: 'p1' });
assert.equal(pb.s, 201); assert.match(pb.profil, /^[0-9a-f]{32}$/); assert(post[0].text.includes('https://x.de/profil#' + pb.profil)); assert(!post[1].text.includes(pb.profil), 'Team-Mail ohne Link');
assert(!JSON.stringify(profile()).includes(pb.profil), 'Schlüssel steht nicht in der Datenbank');
const S = { schluessel: pb.profil }, lies = async () => ruf('POST', 'profil/lesen', S);
const { termine: pt, ...pd } = (await lies()).profil; assert.equal(pt.length, 1); assert(!('email' in pt[0]) && !('telefon' in pt[0]));
assert.deepEqual(pd, { name: 'Test', alter: 12, eltern: 'Mama Test', notiz: '', plan: [P[0]] }, 'ohne E-Mail und Telefon, Vergangenes ist weg');
for (const x of ['', 'f'.repeat(32), profile()[0].id, null, "' OR 1=1"]) { assert.equal((await ruf('POST', 'profil/lesen', { schluessel: x })).s, 404); assert.equal((await ruf('POST', 'profil/speichern', { schluessel: x, name: 'Fremd', alter: 9 })).s, 404); await ruf('POST', 'profil/loeschen', { schluessel: x }); }
assert.equal((await lies()).profil.name, 'Test');
assert.equal((await ruf('POST', 'profil/speichern', { ...S, name: 'Neu', alter: '13', eltern: 'M', notiz: 'TuS', plan: [{ ...P[0], tag: 4 }] })).s, 200); assert.equal((await lies()).profil.plan[0].tag, 4);
const pb2 = await ruf('POST', 'buchen', { ...b, ...(await T())[66], ...S, email: 'profil@x.de', plan: P.slice(0, 1) }, { ip: 'p2' }); assert.equal(pb2.profil, pb.profil); assert.equal(profile().length, 1);
// Trainer-Zugang: ansehen ja, ändern nein
const te = { ...env, TRAINER_PASSWORT: 'nur-fuer-die-trainer' }, tr = { pw: 'nur-fuer-die-trainer', e: te }, tv = await ruf('GET', 'verwaltung', null, tr);
assert.equal(tv.s, 200); assert.equal(tv.rolle, 'trainer'); assert.equal(tv.einstellungen, null); assert(tv.buchungen.length);
assert.equal((await ruf('PUT', 'einstellungen', cfg, tr)).s, 403); assert.equal((await ruf('POST', 'absagen', { id: pb.buchung.id }, tr)).s, 403);
assert.equal((await ruf('GET', 'verwaltung', null, { pw: 'kurz', e: { ...env, TRAINER_PASSWORT: 'kurz' } })).s, 401); assert.equal((await ruf('GET', 'verwaltung', null, { pw: 'undefined' })).s, 401); assert.equal((await ruf('GET', 'verwaltung', null, { ...A, e: te })).rolle, 'chef');
const vw = (await ruf('GET', 'verwaltung', null, A)).buchungen; assert.equal(vw.filter(x => x.plan.length).length, 2); assert(!('profil' in vw[0]));
assert.equal(JSON.stringify(await ruf('GET', 'termine')).includes('Mannschaft'), false, 'öffentlich steht nichts davon');
assert.equal((await ruf('POST', 'profil/loeschen', S)).s, 200); assert.equal((await lies()).s, 404); assert.equal((await ruf('GET', 'verwaltung', null, A)).buchungen.filter(x => x.plan.length).length, 0);
const uralt = 'a'.repeat(32), { createHash } = await import('node:crypto'); sq.prepare("INSERT INTO profile VALUES (?, '2020-01-01', 'a', 9, '', '', '[]')").run(createHash('sha256').update('profil|' + uralt).digest('hex'));
assert.equal((await ruf('POST', 'profil/lesen', { schluessel: uralt })).s, 404, 'abgelaufenes Profil lässt sich nicht wiederbeleben');
sq.prepare("INSERT INTO profile VALUES ('alt', '2020-01-01', 'a', 9, '', '', '[]')").run(); await ruf('GET', 'termine'); assert.equal(profile().length, 0, 'alte Profile werden gelöscht');

// E-Mail fällt aus: Buchung bleibt, wird aber ehrlich gemeldet
mailOk = false; const m = await ruf('POST', 'buchen', { ...b, ...(await T())[30] }); assert.equal(m.s, 201); assert.equal(m.mail, false); mailOk = true;
assert.equal((await ruf('GET', 'verwaltung', null, A)).buchungen.filter(x => !x.mail_kunde).length, 1);

// Absagen gibt den Termin wieder frei
const id = r.find(x => x.s === 201).buchung.id;
assert.equal((await ruf('POST', 'absagen', { id })).s, 401);
assert.equal((await ruf('POST', 'absagen', { id }, A)).s, 200); assert.equal((await ruf('POST', 'absagen', { id }, A)).s, 409);
assert((await T()).some(x => x.tag === t.tag && x.von === t.von));

// Wird der Preis genau zwischen Prüfen und Speichern geändert, gibt es keine Buchung zum alten Preis
const zahl = () => sq.prepare('SELECT (SELECT count(*) FROM buchungen) + (SELECT count(*) FROM belegt) n').get().n, vorher = zahl();
vorBatch = () => sq.prepare("UPDATE einstellungen SET inhalt = replace(inhalt, '\"preis\":100', '\"preis\":900')").run();
const alt = await ruf('POST', 'buchen', { ...b, ...(await T())[60] }); assert.equal(alt.s, 409); assert.match(alt.fehler, /geändert/); assert.equal(zahl(), vorher);
await ruf('PUT', 'einstellungen', cfg, A);
// Acht gleichzeitige Buchungen mit einer Adresse: höchstens fünf
const viele = await T(), acht = await Promise.all([...Array(8)].map((_, i) => ruf('POST', 'buchen', { ...b, ...viele[70 + i * 6], email: 'acht@x.de' }, { ip: 'a' + i })));
assert.equal(acht.filter(x => x.s === 201).length, 5);
// Klappt das Absagen nur halb, bleibt alles, wie es war
const eine = acht.find(x => x.s === 201).buchung.id, felder = () => sq.prepare('SELECT count(*) n FROM belegt WHERE buchung = ?').get(eine).n;
sq.exec("CREATE TRIGGER kaputt BEFORE UPDATE ON buchungen BEGIN SELECT raise(ABORT, 'Test'); END");
assert.equal((await ruf('POST', 'absagen', { id: eine }, A)).s, 500); assert.equal(felder(), 4);
sq.exec('DROP TRIGGER kaputt'); assert.equal((await ruf('POST', 'absagen', { id: eine }, A)).s, 200); assert.equal(felder(), 0);
assert.equal((await ruf('GET', 'termine', null, { e: { ...env, ADMIN_PASSWORT: 'kurz' } })).s, 503, 'kurzes Passwort wird nicht angenommen');

// Bremsen
let s; for (let i = 0; i < 6; i++) s = await ruf('POST', 'buchen', { ...b, ...(await T())[40 + i * 5], email: 'viel@x.de' }, { ip: 'v' + i }); assert.equal(s.s, 429);
for (let i = 0; i < 9; i++) s = await ruf('POST', 'buchen', { ...b, ...(await T())[80 + i], email: i + 'z@x.de' }, { ip: 'eine' }); assert.equal(s.s, 429);
for (let i = 0; i < 16; i++) s = await ruf('GET', 'verwaltung', null, { pw: 'x' + i, ip: 'boese' }); assert.equal(s.s, 429);
console.log('Server: alles in Ordnung');
