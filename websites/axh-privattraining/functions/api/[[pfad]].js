import { LEER, freieTermine, pruefeEinstellungen, pruefePerson, pruefePlan, profilText, viertel, uhr, euro, langerTag, ortszeit } from '../../lib/logik.js';

const json = (daten, status = 200) => new Response(JSON.stringify(daten), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const mailBereit = env => !!(env.RESEND_API_KEY && env.MAIL_VON && env.MAIL_AN);

const gelesen = db => db.prepare('SELECT inhalt FROM einstellungen WHERE id = 1').first();
async function einstellungen(db) {
  const z = await gelesen(db);
  return z ? JSON.parse(z.inhalt) : LEER;
}
async function belegte(db, ab) {
  const { results } = await db.prepare('SELECT trainer, tag, viertel FROM belegt WHERE tag >= ?').bind(ab).all();
  return new Set(results.map(r => `${r.trainer}|${r.tag}|${r.viertel}`));
}
// Zählt Versuche pro Anschluss. Gespeichert wird nur ein Prüfwert, nie die IP-Adresse.
async function zuOft(db, env, request, art, grenze, stunden) {
  const jetzt = Date.now(), fenster = Math.floor(jetzt / (stunden * 36e5));
  const k = await hash([art, fenster, request.headers.get('cf-connecting-ip') || '', env.ADMIN_PASSWORT].join('|'));
  await db.prepare('DELETE FROM versuche WHERE bis < ?').bind(jetzt).run();
  const r = await db.prepare('INSERT INTO versuche (schluessel, bis, anzahl) VALUES (?, ?, 1) ON CONFLICT (schluessel) DO UPDATE SET anzahl = anzahl + 1 RETURNING anzahl').bind(k, (fenster + 1) * stunden * 36e5).first();
  return r.anzahl > grenze;
}
async function mail(env, an, betreff, text, antwortAn, schluessel) {
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json', 'idempotency-key': schluessel },
      body: JSON.stringify({ from: env.MAIL_VON, to: [an], subject: betreff, text, reply_to: antwortAn }),
    });
    if (!r.ok) console.error('E-Mail nicht verschickt', r.status);
    return r.ok ? 1 : 0;
  } catch (e) { console.error('E-Mail nicht verschickt', e.name); return 0; }
}
const eckdaten = b => [
  `Termin: ${langerTag(b.tag)}, ${uhr(b.von)} bis ${uhr(b.von + b.minuten)} Uhr`, `Ort: ${b.ort} (auf welchem Platz, sagen wir dir vorher)`,
  `Trainer: ${b.trainer}`, `Angebot: ${b.angebot}, ${b.minuten} Minuten`, `Schwerpunkt: ${b.schwerpunkt}`, `Preis: ${euro(b.preis)} (Endpreis, nach § 19 UStG ohne Umsatzsteuer)`, `Zahlung: ${b.zahlung}`, `Buchungsnummer: ${b.id}`].join('\n');

// Profile: Der Schlüssel steht nur im privaten Link. Nach zwölf Monaten ohne Nutzung werden sie gelöscht.
const alteProfile = db => db.prepare('DELETE FROM profile WHERE genutzt < ?').bind(new Date(Date.now() - 365 * 864e5).toISOString()).run();
const profilId = s => typeof s === 'string' && /^[0-9a-f]{32}$/.test(s) ? hash('profil|' + s) : null;
const kommende = plan => { const h = ortszeit(Date.now()).tag; return plan.filter(e => !e.datum || e.datum >= h); };
const weg404 = () => json({ fehler: 'Dieses Profil gibt es nicht mehr. Du kannst trotzdem buchen.' }, 404);
async function profilLesen({ db, body }) {
  await alteProfile(db);
  const id = await profilId(body.schluessel);
  const p = id && await db.prepare('UPDATE profile SET genutzt = ? WHERE id = ? RETURNING *').bind(new Date().toISOString(), id).first();
  if (!p) return weg404();
  const { results } = await db.prepare('SELECT id, status, trainer, tag, von, minuten, ort, angebot, preis, schwerpunkt FROM buchungen WHERE profil = ? AND tag >= ? ORDER BY tag, von').bind(id, ortszeit(Date.now() - 365 * 864e5).tag).all();
  return json({ profil: { name: p.name, alter: p.spieler_alter, eltern: p.eltern, notiz: p.notiz, plan: kommende(JSON.parse(p.plan)), termine: results }, heute: ortszeit(Date.now()).tag });
}
async function profilSpeichern({ db, body }) {
  await alteProfile(db);
  const { plan, fehler } = pruefePlan(body.plan), d = profilText(body), id = await profilId(body.schluessel);
  if (fehler) return json({ felder: { plan: fehler } }, 400);
  const p = id && await db.prepare('UPDATE profile SET genutzt = ?, name = ?, spieler_alter = ?, eltern = ?, notiz = ?, plan = ? WHERE id = ? RETURNING id').bind(new Date().toISOString(), d.name, d.alter, d.eltern, d.notiz, JSON.stringify(kommende(plan)), id).first();
  return p ? json({ gespeichert: true }) : weg404();
}
async function profilLoeschen({ db, body }) {
  await db.prepare('DELETE FROM profile WHERE id = ?').bind(await profilId(body.schluessel) || '').run();
  return json({ geloescht: true });
}

async function termine({ db, env }) {
  await alteProfile(db);
  const cfg = await einstellungen(db), jetzt = Date.now(), belegt = await belegte(db, ortszeit(jetzt).tag);
  const offen = mailBereit(env);
  return json({ trainer: cfg.trainer, tage: cfg.tage, angebote: offen ? cfg.angebote.map(a => ({ ...a, termine: freieTermine(cfg, belegt, jetzt, a) })) : [] });
}

async function buchen({ db, env, request, body }) {
  if (body.webseite) return json({ fehler: 'Die Buchung wurde nicht angenommen.' }, 400); // unsichtbares Feld, nur Bots füllen es aus
  if (!mailBereit(env)) return json({ fehler: 'Die Buchung ist noch nicht freigeschaltet.' }, 503);
  const { daten, fehler } = pruefePerson(body);
  const woche = pruefePlan(body.plan);
  if (fehler || woche.fehler) return json({ felder: { ...(woche.fehler && { plan: woche.fehler }), ...fehler } }, 400);
  const stand = (await gelesen(db))?.inhalt ?? '', cfg = stand ? JSON.parse(stand) : LEER, a = cfg.angebote.find(x => x.id === body.angebot), jetzt = Date.now(), heute = ortszeit(jetzt).tag;
  if (!a || a.preis !== body.preis || a.minuten !== body.minuten) return json({ fehler: 'Das Angebot hat sich gerade geändert. Lade die Seite neu.' }, 409);
  const t = freieTermine(cfg, await belegte(db, heute), jetzt, a).find(x => x.trainer === body.trainer && x.tag === body.tag && x.von === body.von && x.ort === body.ort);
  const geaendert = () => json({ fehler: 'Das Angebot hat sich gerade geändert. Lade die Seite neu.' }, 409);
  const vergeben = () => json({ fehler: 'Dieser Termin wurde gerade vergeben. Wähle bitte einen anderen.', vergeben: true }, 409);
  if (!t) return vergeben();
  if (await zuOft(db, env, request, 'buchen', 8, 24)) return json({ fehler: 'Zu viele Buchungen von diesem Anschluss. Schreib uns bitte eine E-Mail.' }, 429);
  const offen = await db.prepare("SELECT count(*) AS n FROM buchungen WHERE email = ? AND status = 'gebucht' AND tag >= ?").bind(daten.email, heute).first();
  if (offen.n >= 5) return json({ fehler: 'Du hast schon fünf offene Termine. Schreib uns für weitere bitte eine E-Mail.' }, 429);

  const b = { id: 'AXH-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase(), ...t, minuten: a.minuten, angebot: a.name, preis: a.preis, ...daten };
  // Profil: ein vorhandenes wird aktualisiert, ein neues entsteht nur, wenn jemand seine Woche eingetragen hat
  const plan = JSON.stringify(kommende(woche.plan)), alteId = await profilId(body.schluessel);
  const da = alteId && await db.prepare('SELECT id FROM profile WHERE id = ?').bind(alteId).first();
  const schluessel = da ? body.schluessel : woche.plan.length ? crypto.randomUUID().replace(/-/g, '') : '';
  const profil = schluessel ? await profilId(schluessel) : '';
  // Alles oder nichts: Ist nur eine Viertelstunde schon belegt, wird gar nichts gespeichert.
  // Dasselbe gilt, wenn seit dem Prüfen die Einstellungen geändert wurden oder die E-Mail-Adresse
  // inzwischen fünf Termine hat: Dann liefert die Unterabfrage NULL, und das lässt die Tabelle nicht zu.
  const nummer = "(SELECT ? FROM einstellungen WHERE id = 1 AND inhalt = ? AND (SELECT count(*) FROM buchungen WHERE email = ? AND status = 'gebucht' AND tag >= ?) < 5)";
  try {
    await db.batch([
      ...viertel(b.von, b.minuten).map(v => db.prepare(`INSERT INTO belegt (trainer, tag, viertel, buchung) VALUES (?, ?, ?, ${nummer})`).bind(b.trainer, b.tag, v, b.id, stand, b.email, heute)),
      db.prepare('INSERT INTO buchungen (id, erstellt, trainer, tag, von, minuten, ort, angebot, preis, schwerpunkt, zahlung, name, spieler_alter, eltern, email, telefon, notiz, profil) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(b.id, new Date(jetzt).toISOString(), b.trainer, b.tag, b.von, b.minuten, b.ort, b.angebot, b.preis, b.schwerpunkt, b.zahlung, b.name, b.alter, b.eltern, b.email, b.telefon, b.notiz, profil),
      ...(profil ? [db.prepare('INSERT INTO profile (id, genutzt, name, spieler_alter, eltern, notiz, plan) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET genutzt = excluded.genutzt, name = excluded.name, spieler_alter = excluded.spieler_alter, eltern = excluded.eltern, notiz = excluded.notiz, plan = excluded.plan')
        .bind(profil, new Date(jetzt).toISOString(), b.name, b.alter, b.eltern, b.notiz, plan)] : []),
    ]);
  } catch (e) {
    const grund = `${e.message} ${e.cause?.message}`;
    if (/NOT NULL/i.test(grund)) return geaendert();
    if (/UNIQUE|constraint/i.test(grund)) return vergeben();
    throw e;
  }

  const seite = new URL(request.url).origin;
  const [kunde, team] = await Promise.all([
    mail(env, b.email, 'Training gebucht: ' + langerTag(b.tag), `Hallo ${b.eltern || b.name},\n\n${b.eltern ? 'das Privattraining für ' + b.name : 'dein Privattraining'} bei der AxH Socceracademy ist fest gebucht.\n\n${eckdaten(b)}\n\nDie Zahlungsdaten bekommst du mit der Rechnung.\n\n${schluessel ? `Dein Profil mit deiner Woche: ${seite}/profil#${schluessel}\nDort siehst du deine Termine, kannst alles ändern oder löschen und den nächsten Termin buchen. Gib den Link nicht weiter.\n\n` : ''}Wenn etwas dazwischenkommt, antworte auf diese E-Mail. Es gelten unsere AGB: ${seite}/agb\n\nBis bald auf dem Platz\nAxH Socceracademy\nFakih Hussain & Arman Ardestani GbR, Ortsstraße 72, 66459 Kirkel`, env.MAIL_AN, b.id + '-kunde'),
    mail(env, env.MAIL_AN, `Neue Buchung: ${b.trainer}, ${langerTag(b.tag)}, ${uhr(b.von)}`, `${eckdaten(b)}\n\nSpieler: ${b.name} (${b.alter} Jahre)${b.eltern ? '\nElternteil: ' + b.eltern : ''}\nTelefon: ${b.telefon}\nE-Mail: ${b.email}${b.notiz ? '\nHinweis: ' + b.notiz : ''}\n\nVerwaltung: ${seite}/verwaltung`, b.email, b.id + '-team'),
  ]);
  try { await db.prepare('UPDATE buchungen SET mail_kunde = ?, mail_team = ? WHERE id = ?').bind(kunde, team, b.id).run(); } catch (e) { console.error('Mailstatus nicht gespeichert'); }
  const { trainer, tag, von, minuten, ort, angebot, preis, zahlung, id, email } = b;
  return json({ buchung: { id, trainer, tag, von, minuten, ort, angebot, preis, zahlung, email }, mail: !!kunde, profil: schluessel }, 201);
}

async function verwaltung({ db, env, rolle }) {
  const { results } = await db.prepare('SELECT b.*, p.plan FROM buchungen b LEFT JOIN profile p ON p.id = b.profil WHERE b.tag >= ? ORDER BY b.tag, b.von').bind(ortszeit(Date.now() - 14 * 864e5).tag).all();
  return json({ rolle, einstellungen: rolle === 'chef' ? await einstellungen(db) : null, buchungen: results.map(({ profil, plan, ...b }) => ({ ...b, plan: plan ? JSON.parse(plan) : [] })), mail: mailBereit(env), heute: ortszeit(Date.now()).tag });
}
async function speichern({ db, body }) {
  const { cfg, fehler } = pruefeEinstellungen(body);
  if (fehler) return json({ fehler }, 400);
  await db.prepare('INSERT INTO einstellungen (id, inhalt) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET inhalt = excluded.inhalt').bind(JSON.stringify(cfg)).run();
  return json({ einstellungen: cfg });
}
async function absagen({ db, env, body }) {
  const id = String(body.id);
  const [, geloest] = await db.batch([ // zusammen, damit kein abgesagter Termin gesperrt bleibt
    db.prepare('DELETE FROM belegt WHERE buchung = ?').bind(id),
    db.prepare("UPDATE buchungen SET status = 'abgesagt' WHERE id = ? AND status = 'gebucht' RETURNING *").bind(id),
  ]);
  const b = geloest.results[0];
  if (!b) return json({ fehler: 'Diese Buchung ist schon abgesagt.' }, 409);
  const ok = await mail(env, b.email, 'Training abgesagt: ' + langerTag(b.tag), `Hallo ${b.eltern || b.name},\n\ndieses Training${b.eltern ? ' für ' + b.name : ''} ist abgesagt:\n\n${eckdaten(b)}\n\nBei Fragen antworte einfach auf diese E-Mail.\n\nAxH Socceracademy`, env.MAIL_AN, b.id + '-absage');
  return json({ mail: !!ok });
}

const WEGE = { 'GET termine': termine, 'POST buchen': buchen, 'POST profil/lesen': profilLesen, 'POST profil/speichern': profilSpeichern, 'POST profil/loeschen': profilLoeschen, 'GET verwaltung': verwaltung, 'PUT einstellungen': speichern, 'POST absagen': absagen };
const OFFEN = [termine, buchen, profilLesen, profilSpeichern, profilLoeschen];

// Zwei Zugänge: Mit ADMIN_PASSWORT darf man alles, mit TRAINER_PASSWORT nur die Buchungen ansehen
async function rolleVon(env, request) {
  const [ist, chef, trainer] = await Promise.all([request.headers.get('authorization') || '', 'Bearer ' + env.ADMIN_PASSWORT, 'Bearer ' + env.TRAINER_PASSWORT].map(hash));
  return ist === chef ? 'chef' : (env.TRAINER_PASSWORT || '').length >= 16 && ist === trainer ? 'trainer' : null;
}

export async function onRequest({ request, env, params }) {
  const weg = WEGE[`${request.method} ${[].concat(params.pfad || []).join('/')}`], db = env.DB;
  if (!weg) return json({ fehler: 'Nicht gefunden.' }, 404);
  if (!db || (env.ADMIN_PASSWORT || '').length < 16) return json({ fehler: 'Der Server ist noch nicht eingerichtet.' }, 503);
  try {
    let rolle = null;
    if (!OFFEN.includes(weg)) {
      rolle = await rolleVon(env, request);
      if (!rolle) {
        const gesperrt = await zuOft(db, env, request, 'login', 15, 1);
        return json({ fehler: gesperrt ? 'Zu viele Versuche. Probier es in einer Stunde noch einmal.' : 'Das Passwort stimmt nicht.' }, gesperrt ? 429 : 401);
      }
      if (rolle !== 'chef' && weg !== verwaltung) return json({ fehler: 'Mit diesem Zugang kannst du nur ansehen.' }, 403);
    }
    let body;
    if (request.method !== 'GET') {
      const roh = await request.text();
      if (roh.length > 60000) return json({ fehler: 'Zu viele Daten.' }, 413);
      try { body = JSON.parse(roh); } catch { body = null; }
      if (!body || typeof body !== 'object') return json({ fehler: 'Ungültige Anfrage.' }, 400);
    }
    return await weg({ db, env, request, body, rolle });
  } catch (e) { console.error(e.stack || e); return json({ fehler: 'Das hat nicht geklappt. Versuch es gleich noch einmal.' }, 500); }
}
