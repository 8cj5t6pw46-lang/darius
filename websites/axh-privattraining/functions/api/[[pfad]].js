import { LEER, TRAINER, freieTermine, pruefeEinstellungen, pruefePerson, pruefePlan, profilText, fussball, mailAdresse, viertel, uhr, euro, langerTag, ortszeit } from '../../lib/logik.js';

const json = (daten, status = 200, kopf = {}) => new Response(JSON.stringify(daten), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...kopf } });
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const mailBereit = env => !!(env.RESEND_API_KEY && env.MAIL_VON && env.MAIL_AN);

const gelesen = db => db.prepare('SELECT inhalt FROM einstellungen WHERE id = 1').first();
// Wer nicht mehr in TRAINER steht, ist auch mit alten gespeicherten Zeiten nicht mehr buchbar
const auspacken = s => { const c = JSON.parse(s), da = x => TRAINER.includes(x.trainer); return { ...c, trainer: c.trainer.filter(t => TRAINER.includes(t)), zeiten: c.zeiten.filter(da), frei: c.frei.filter(x => !x.trainer || da(x)) }; };
async function einstellungen(db) {
  const z = await gelesen(db);
  return z ? auspacken(z.inhalt) : LEER;
}
async function belegte(db, ab) {
  const { results } = await db.prepare('SELECT trainer, tag, viertel FROM belegt WHERE tag >= ?').bind(ab).all();
  return new Set(results.map(r => `${r.trainer}|${r.tag}|${r.viertel}`));
}
// Zählt Versuche pro Anschluss. Gespeichert wird nur ein Prüfwert, nie die IP-Adresse.
async function zuOft(db, env, request, art, grenze, stunden, wer = request.headers.get('cf-connecting-ip') || '') {
  const jetzt = Date.now(), fenster = Math.floor(jetzt / (stunden * 36e5));
  const k = await hash([art, fenster, wer, env.ADMIN_PASSWORT].join('|'));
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

/* ---------- Konto: Anmeldung mit Code per E-Mail, danach merkt sich ein Cookie das Gerät ---------- */
const TAGE180 = 180 * 864e5, MAX_SPIELER = 8;
const zufall = () => crypto.randomUUID().replace(/-/g, '');
const kommende = plan => { const h = ortszeit(Date.now()).tag; return plan.filter(e => !e.datum || e.datum >= h); };
const cookie = (wert, sekunden) => ({ 'set-cookie': `__Host-axh=${wert}; Path=/; Max-Age=${sekunden}; HttpOnly; Secure; SameSite=Lax` });
// Buchungen gehen zehn Jahre nach Ende ihres Kalenderjahres weg (Aufbewahrungspflicht). Profile gehen nach zwölf Monaten ohne Nutzung weg, der Wochenplan einer Buchung ohne Konto zwei Wochen nach dem Training
const aufraeumen = db => Promise.all([
  ...['buchungen', 'belegt'].map(t => db.prepare(`DELETE FROM ${t} WHERE tag < ?`).bind(`${+ortszeit(Date.now()).tag.slice(0, 4) - 10}-01-01`).run()),
  db.prepare('DELETE FROM profile WHERE genutzt < ?').bind(new Date(Date.now() - 365 * 864e5).toISOString()).run(),
  db.prepare('DELETE FROM sitzungen WHERE bis < ?').bind(Date.now()).run(),
  db.prepare('DELETE FROM codes WHERE bis < ?').bind(Date.now()).run(),
  db.prepare("UPDATE buchungen SET plan = '[]' WHERE tag < ? AND plan <> '[]'").bind(ortszeit(Date.now() - 14 * 864e5).tag).run(),
]);
async function sitzung(db, request) {
  const s = /(?:^|;\s*)__Host-axh=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('cookie') || '')?.[1];
  if (!s) return null;
  const id = await hash('sitzung|' + s), z = await db.prepare('SELECT konto FROM sitzungen WHERE id = ? AND bis > ?').bind(id, Date.now()).first();
  return z && { id, konto: z.konto, schluessel: s };
}
const spielerVon = async (db, konto) => (await db.prepare('SELECT * FROM profile WHERE konto = ? ORDER BY rowid').bind(konto).all()).results;
const gleicherName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const NEUES_PROFIL = 'INSERT INTO profile (id, konto, genutzt, name, spieler_alter, eltern, telefon, verein, position, niveau, plan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
async function kontoDaten(db, konto) {
  await db.prepare('UPDATE profile SET genutzt = ? WHERE konto = ?').bind(new Date().toISOString(), konto).run();
  const { results } = await db.prepare('SELECT id, status, trainer, tag, von, minuten, ort, angebot, preis, schwerpunkt, name, profil AS spieler FROM buchungen WHERE email = ? AND tag >= ? ORDER BY tag, von').bind(konto, ortszeit(Date.now() - 365 * 864e5).tag).all();
  return { angemeldet: true, email: konto, heute: ortszeit(Date.now()).tag, termine: results,
    spieler: (await spielerVon(db, konto)).map(p => ({ id: p.id, name: p.name, alter: p.spieler_alter, eltern: p.eltern, telefon: p.telefon, verein: p.verein, position: p.position, niveau: p.niveau, plan: kommende(JSON.parse(p.plan)) })) };
}
// Was jemand vor der Anmeldung gebucht hat, kommt ins Konto. Vorhandene Spieler bleiben dabei, wie sie sind.
async function uebernehmen(db, konto) {
  const { results } = await db.prepare("SELECT * FROM buchungen WHERE email = ? AND profil = '' AND tag >= ? ORDER BY erstellt DESC LIMIT 50").bind(konto, ortszeit(Date.now() - 365 * 864e5).tag).all();
  const da = await spielerVon(db, konto);
  for (const b of results) {
    let p = da.find(x => gleicherName(x.name, b.name));
    if (!p) {
      if (da.length >= MAX_SPIELER) continue;
      p = { id: zufall(), name: b.name }; da.push(p);
      await db.prepare(NEUES_PROFIL).bind(p.id, konto, new Date().toISOString(), b.name, b.spieler_alter, b.eltern, b.telefon, b.verein, b.position, b.niveau, b.plan).run();
    }
    await db.prepare("UPDATE buchungen SET profil = ?, plan = '[]' WHERE id = ?").bind(p.id, b.id).run();
  }
}
const codeHash = (env, konto, code) => hash(['code', konto, code, env.ADMIN_PASSWORT].join('|'));
async function kontoCode({ db, env, request, body }) {
  const konto = mailAdresse(body.email);
  if (!konto) return json({ fehler: 'Trag eine gültige E-Mail-Adresse ein.' }, 400);
  if (!mailBereit(env)) return json({ fehler: 'Die Anmeldung ist noch nicht freigeschaltet.' }, 503);
  if (await zuOft(db, env, request, 'code', 10, 1) || await zuOft(db, env, request, 'code', 5, 1, konto)) return json({ fehler: 'Du hast schon mehrere Codes angefordert. Probier es in einer Stunde noch einmal.' }, 429);
  let z; do z = crypto.getRandomValues(new Uint32Array(1))[0]; while (z >= 4294e6); // sonst kämen manche Codes öfter vor
  const code = String(z % 1e6).padStart(6, '0');
  await db.prepare('INSERT INTO codes (konto, code, bis, versuche) VALUES (?, ?, ?, 0) ON CONFLICT (konto) DO UPDATE SET code = excluded.code, bis = excluded.bis, versuche = 0').bind(konto, await codeHash(env, konto, code), Date.now() + 6e5).run();
  const ok = await mail(env, konto, `${code} ist dein Code für AxH`, `Hallo,\n\nmit diesem Code meldest du dich bei AxH Privattraining an:\n\n${code}\n\nEr gilt zehn Minuten. Gib ihn nicht weiter. Du wolltest dich nicht anmelden? Dann kannst du diese E-Mail löschen.\n\nAxH Socceracademy`, env.MAIL_AN, zufall());
  return ok ? json({ geschickt: true }) : json({ fehler: 'Der Code ging nicht raus. Versuch es gleich noch einmal.' }, 502);
}
async function kontoAnmelden({ db, env, request, body }) {
  await aufraeumen(db);
  const konto = mailAdresse(body.email), code = String(body.code ?? '').replace(/\s/g, ''), falsch = () => json({ fehler: 'Der Code stimmt nicht oder ist abgelaufen.' }, 401);
  if (await zuOft(db, env, request, 'anmelden', 30, 1)) return json({ fehler: 'Zu viele Versuche. Probier es in einer Stunde noch einmal.' }, 429);
  if (!konto || !/^\d{6}$/.test(code)) return falsch();
  // Erst zählen, dann vergleichen: Nach fünf Versuchen ist ein Code wertlos, nach dem Anmelden auch
  const z = await db.prepare('UPDATE codes SET versuche = versuche + 1 WHERE konto = ? AND bis > ? AND versuche < 5 RETURNING code').bind(konto, Date.now()).first();
  const h = await codeHash(env, konto, code);
  if (!z || z.code !== h || !await db.prepare('DELETE FROM codes WHERE konto = ? AND code = ? RETURNING konto').bind(konto, h).first()) return falsch();
  const s = zufall() + zufall();
  await db.prepare('INSERT INTO sitzungen (id, konto, bis) VALUES (?, ?, ?)').bind(await hash('sitzung|' + s), konto, Date.now() + TAGE180).run();
  await uebernehmen(db, konto);
  return json(await kontoDaten(db, konto), 200, cookie(s, TAGE180 / 1000));
}
async function kontoLesen({ db, request }) {
  await aufraeumen(db);
  const s = await sitzung(db, request);
  if (!s) return json({ angemeldet: false });
  await db.prepare('UPDATE sitzungen SET bis = ? WHERE id = ?').bind(Date.now() + TAGE180, s.id).run();
  return json(await kontoDaten(db, s.konto), 200, cookie(s.schluessel, TAGE180 / 1000));
}
const abgemeldet = () => json({ fehler: 'Du bist nicht mehr angemeldet. Melde dich noch einmal an.', abgemeldet: true }, 401);
async function kontoSpeichern({ db, request, body }) {
  const s = await sitzung(db, request);
  if (!s) return abgemeldet();
  const { plan, fehler } = pruefePlan(body.plan), d = profilText(body);
  if (fehler) return json({ felder: { plan: fehler } }, 400);
  if (!d.name || !d.alter || (d.alter < 18 && !d.eltern)) return json({ fehler: 'Name, Alter und bei Kindern der Name eines Elternteils fehlen noch.' }, 400);
  if (!d.position || !d.niveau) return json({ fehler: 'Position und Leistungsstand fehlen noch.' }, 400);
  const werte = [new Date().toISOString(), d.name, d.alter, d.eltern, d.telefon, d.verein, d.position, d.niveau, JSON.stringify(kommende(plan))], da = await spielerVon(db, s.konto);
  if (da.some(p => p.id !== body.id && gleicherName(p.name, d.name))) return json({ fehler: `${d.name} gibt es in deinem Konto schon.` }, 409);
  let id = body.id;
  if (id) {
    if (!await db.prepare('UPDATE profile SET genutzt = ?, name = ?, spieler_alter = ?, eltern = ?, telefon = ?, verein = ?, position = ?, niveau = ?, plan = ? WHERE id = ? AND konto = ? RETURNING id').bind(...werte, String(id), s.konto).first()) return json({ fehler: 'Dieses Profil gibt es nicht mehr. Lade die Seite neu.' }, 404);
  } else {
    if (da.length >= MAX_SPIELER) return json({ fehler: `Mehr als ${MAX_SPIELER} Spieler gehen nicht in ein Konto.` }, 400);
    id = zufall(); await db.prepare(NEUES_PROFIL).bind(id, s.konto, ...werte).run();
  }
  return json({ ...await kontoDaten(db, s.konto), id });
}
async function kontoLoeschen({ db, request, body }) {
  const s = await sitzung(db, request);
  if (!s) return abgemeldet();
  await db.prepare('DELETE FROM profile WHERE id = ? AND konto = ?').bind(String(body.id), s.konto).run();
  if ((await spielerVon(db, s.konto)).length) return json(await kontoDaten(db, s.konto));
  await db.prepare('DELETE FROM sitzungen WHERE konto = ?').bind(s.konto).run(); // letzter Spieler weg: auf allen Geräten abmelden
  return json({ angemeldet: false }, 200, cookie('', 0));
}
async function kontoAbmelden({ db, request }) {
  const s = await sitzung(db, request);
  if (s) await db.prepare('DELETE FROM sitzungen WHERE id = ?').bind(s.id).run();
  return json({ angemeldet: false }, 200, cookie('', 0));
}

async function termine({ db, env }) {
  await aufraeumen(db);
  const cfg = await einstellungen(db), jetzt = Date.now(), belegt = await belegte(db, ortszeit(jetzt).tag);
  const offen = mailBereit(env);
  return json({ trainer: cfg.trainer, tage: cfg.tage, angebote: offen ? cfg.angebote.map(a => ({ ...a, termine: freieTermine(cfg, belegt, jetzt, a) })) : [] });
}

async function buchen({ db, env, request, body }) {
  if (body.webseite) return json({ fehler: 'Die Buchung wurde nicht angenommen.' }, 400); // unsichtbares Feld, nur Bots füllen es aus
  if (!mailBereit(env)) return json({ fehler: 'Die Buchung ist noch nicht freigeschaltet.' }, 503);
  const konto = (await sitzung(db, request))?.konto;
  const { daten, fehler } = pruefePerson(konto ? { ...body, email: konto } : body);
  const woche = pruefePlan(body.plan);
  if (fehler || woche.fehler) return json({ felder: { ...(woche.fehler && { plan: woche.fehler }), ...fehler } }, 400);
  const stand = (await gelesen(db))?.inhalt ?? '', cfg = stand ? auspacken(stand) : LEER, a = cfg.angebote.find(x => x.id === body.angebot), jetzt = Date.now(), heute = ortszeit(jetzt).tag;
  if (!a || a.preis !== body.preis || a.minuten !== body.minuten) return json({ fehler: 'Das Angebot hat sich gerade geändert. Lade die Seite neu.' }, 409);
  const t = freieTermine(cfg, await belegte(db, heute), jetzt, a).find(x => x.trainer === body.trainer && x.tag === body.tag && x.von === body.von && x.ort === body.ort);
  const geaendert = () => json({ fehler: 'Das Angebot hat sich gerade geändert. Lade die Seite neu.' }, 409);
  const vergeben = () => json({ fehler: 'Dieser Termin wurde gerade vergeben. Wähle bitte einen anderen.', vergeben: true }, 409);
  if (!t) return vergeben();
  if (await zuOft(db, env, request, 'buchen', 8, 24)) return json({ fehler: 'Zu viele Buchungen von diesem Anschluss. Schreib uns bitte eine E-Mail.' }, 429);
  const offen = await db.prepare("SELECT count(*) AS n FROM buchungen WHERE email = ? AND status = 'gebucht' AND tag >= ?").bind(daten.email, heute).first();
  if (offen.n >= 5) return json({ fehler: 'Du hast schon fünf offene Termine. Schreib uns für weitere bitte eine E-Mail.' }, 429);

  const b = { id: 'AXH-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase(), ...t, minuten: a.minuten, angebot: a.name, preis: a.preis, ...daten };
  // Angemeldet: Der Spieler mit diesem Namen wird aktualisiert, ein neuer Name wird ein neuer Spieler.
  // Ohne Anmeldung steht die Woche nur bei der Buchung, denn die E-Mail-Adresse ist nicht bestätigt.
  const plan = JSON.stringify(kommende(woche.plan)), da = konto ? await spielerVon(db, konto) : [], alt = da.find(p => gleicherName(p.name, b.name));
  const profil = alt || (konto && da.length < MAX_SPIELER ? { id: zufall() } : null);
  // Alles oder nichts: Ist nur eine Viertelstunde schon belegt, wird gar nichts gespeichert.
  // Dasselbe gilt, wenn seit dem Prüfen die Einstellungen geändert wurden oder die E-Mail-Adresse
  // inzwischen fünf Termine hat: Dann liefert die Unterabfrage NULL, und das lässt die Tabelle nicht zu.
  const nummer = "(SELECT ? FROM einstellungen WHERE id = 1 AND inhalt = ? AND (SELECT count(*) FROM buchungen WHERE email = ? AND status = 'gebucht' AND tag >= ?) < 5)";
  try {
    await db.batch([
      ...viertel(b.von, b.minuten).map(v => db.prepare(`INSERT INTO belegt (trainer, tag, viertel, buchung) VALUES (?, ?, ?, ${nummer})`).bind(b.trainer, b.tag, v, b.id, stand, b.email, heute)),
      db.prepare('INSERT INTO buchungen (id, erstellt, trainer, tag, von, minuten, ort, angebot, preis, schwerpunkt, zahlung, name, spieler_alter, eltern, email, telefon, verein, position, niveau, profil, plan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(b.id, new Date(jetzt).toISOString(), b.trainer, b.tag, b.von, b.minuten, b.ort, b.angebot, b.preis, b.schwerpunkt, b.zahlung, b.name, b.alter, b.eltern, b.email, b.telefon, b.verein, b.position, b.niveau, profil?.id || '', profil ? '[]' : plan),
      ...(profil ? [alt ? db.prepare('UPDATE profile SET genutzt = ?, name = ?, spieler_alter = ?, eltern = ?, telefon = ?, verein = ?, position = ?, niveau = ?, plan = ? WHERE id = ?').bind(new Date(jetzt).toISOString(), b.name, b.alter, b.eltern, b.telefon, b.verein, b.position, b.niveau, plan, alt.id)
        : db.prepare(NEUES_PROFIL).bind(profil.id, konto, new Date(jetzt).toISOString(), b.name, b.alter, b.eltern, b.telefon, b.verein, b.position, b.niveau, plan)] : []),
    ]);
  } catch (e) {
    const grund = `${e.message} ${e.cause?.message}`;
    if (/NOT NULL/i.test(grund)) return geaendert();
    if (/UNIQUE|constraint/i.test(grund)) return vergeben();
    throw e;
  }

  const seite = new URL(request.url).origin;
  const [kunde, team] = await Promise.all([
    mail(env, b.email, 'Training gebucht: ' + langerTag(b.tag), `Hallo ${b.eltern || b.name},\n\n${b.eltern ? 'das Privattraining für ' + b.name : 'dein Privattraining'} bei der AxH Socceracademy ist fest gebucht.\n\n${eckdaten(b)}\n\nDie Zahlungsdaten bekommst du mit der Rechnung.\n\nDeine Termine und deine Woche findest du in deinem Profil: ${seite}/#profil\nMelde dich dort mit dieser E-Mail-Adresse an.\n\nWenn etwas dazwischenkommt, antworte auf diese E-Mail. Es gelten unsere AGB: ${seite}/agb\n\nBis bald auf dem Platz\nAxH Socceracademy\nFakih Hussain & Arman Ardestani GbR, Ortsstraße 72, 66459 Kirkel`, env.MAIL_AN, b.id + '-kunde'),
    mail(env, env.MAIL_AN, `Neue Buchung: ${b.trainer}, ${langerTag(b.tag)}, ${uhr(b.von)}`, `${eckdaten(b)}\n\nSpieler: ${b.name} (${b.alter} Jahre)${b.eltern ? '\nElternteil: ' + b.eltern : ''}\nTelefon: ${b.telefon}\nE-Mail: ${b.email}${fussball(b).map(z => '\n' + z).join('')}\n\nVerwaltung: ${seite}/verwaltung`, b.email, b.id + '-team'),
  ]);
  try { await db.prepare('UPDATE buchungen SET mail_kunde = ?, mail_team = ? WHERE id = ?').bind(kunde, team, b.id).run(); } catch (e) { console.error('Mailstatus nicht gespeichert'); }
  const { trainer, tag, von, minuten, ort, angebot, preis, zahlung, id, email } = b;
  return json({ buchung: { id, trainer, tag, von, minuten, ort, angebot, preis, zahlung, email }, mail: !!kunde, angemeldet: !!konto }, 201);
}

async function verwaltung({ db, env, rolle }) {
  const { results } = await db.prepare('SELECT b.*, p.plan AS woche FROM buchungen b LEFT JOIN profile p ON p.id = b.profil WHERE b.tag >= ? ORDER BY b.tag, b.von').bind(ortszeit(Date.now() - 14 * 864e5).tag).all();
  return json({ rolle, einstellungen: rolle === 'chef' ? await einstellungen(db) : null, buchungen: results.map(({ profil, plan, woche, ...b }) => ({ ...b, plan: JSON.parse(woche || plan) })), mail: mailBereit(env), heute: ortszeit(Date.now()).tag });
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

const WEGE = { 'GET termine': termine, 'POST buchen': buchen, 'POST konto/code': kontoCode, 'POST konto/anmelden': kontoAnmelden, 'POST konto/lesen': kontoLesen, 'POST konto/speichern': kontoSpeichern, 'POST konto/loeschen': kontoLoeschen, 'POST konto/abmelden': kontoAbmelden, 'GET verwaltung': verwaltung, 'PUT einstellungen': speichern, 'POST absagen': absagen };
const OFFEN = [termine, buchen, kontoCode, kontoAnmelden, kontoLesen, kontoSpeichern, kontoLoeschen, kontoAbmelden];

// Zwei Zugänge: Mit ADMIN_PASSWORT darf man alles, mit TRAINER_PASSWORT nur die Buchungen ansehen
async function rolleVon(env, request) {
  const [ist, chef, trainer] = await Promise.all([request.headers.get('authorization') || '', 'Bearer ' + env.ADMIN_PASSWORT, 'Bearer ' + env.TRAINER_PASSWORT].map(hash));
  return ist === chef ? 'chef' : (env.TRAINER_PASSWORT || '').length >= 16 && ist === trainer ? 'trainer' : null;
}

export async function onRequest({ request, env, params }) {
  const weg = WEGE[`${request.method} ${[].concat(params.pfad || []).join('/')}`], db = env.DB;
  if (!weg) return json({ fehler: 'Nicht gefunden.' }, 404);
  if (!db || (env.ADMIN_PASSWORT || '').length < 16) return json({ fehler: 'Der Server ist noch nicht eingerichtet.' }, 503);
  const herkunft = request.headers.get('origin');
  if (request.method !== 'GET' && herkunft && herkunft !== new URL(request.url).origin) return json({ fehler: 'Ungültige Anfrage.' }, 403); // fremde Seiten dürfen nichts auslösen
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
