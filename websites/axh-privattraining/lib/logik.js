// Regeln für Termine und Buchungen. Läuft auf dem Server, in den Tests und in der Vorschau.
// Zeiten sind Ortszeit in Deutschland: Tag als 'JJJJ-MM-TT', Uhrzeit in Minuten ab Mitternacht.
export const TRAINER = ['Arman', 'Emre', 'Darius', 'Kenan', 'Marc-Noah', 'Hussain'];
export const ORTE = ['Kaiserslautern', 'Landstuhl', 'Pirmasens', 'Kusel', 'Zweibrücken', 'Homburg', 'Kirkel', 'Neunkirchen', 'St. Wendel', 'St. Ingbert', 'Saarbrücken', 'Saarlouis', 'Merzig'];
export const SCHWERPUNKTE = ['Trainer entscheidet', 'Dribbling', 'Erster Kontakt', 'Abschluss', 'Schnelligkeit', '1 gegen 1', 'Torwart'];
export const ARTEN = ['Mannschaftstraining', 'Spiel', 'Krafttraining'];
// Kürzel wie in FIFA, Name, Platz auf dem Feld (100 breit, 140 hoch, Angriff nach oben)
export const POSITIONEN = [['ST', 'Stürmer', 50, 14], ['LF', 'Linker Flügel', 16, 26], ['RF', 'Rechter Flügel', 84, 26], ['MS', 'Mittelstürmer', 50, 32], ['ZOM', 'Zentrales offensives Mittelfeld', 50, 51], ['LM', 'Linkes Mittelfeld', 14, 66], ['ZM', 'Zentrales Mittelfeld', 50, 70], ['RM', 'Rechtes Mittelfeld', 86, 66], ['ZDM', 'Zentrales defensives Mittelfeld', 50, 89], ['LAV', 'Linker Außenverteidiger', 14, 89], ['RAV', 'Rechter Außenverteidiger', 86, 89], ['LV', 'Linksverteidiger', 20, 109], ['IV', 'Innenverteidiger', 50, 108], ['RV', 'Rechtsverteidiger', 80, 109], ['TW', 'Torwart', 50, 127]];
export const OHNE = 'Noch keine feste Position';
export const LINIEN = '<rect x="4" y="4" width="92" height="132"/><path d="M4 70h92M26 4v20h48V4M39 4v8h22V4M26 136v-20h48v20M39 136v-8h22v8M41 24a11 11 0 0 0 18 0M41 116a11 11 0 0 1 18 0M4 7a3 3 0 0 0 3-3M93 4a3 3 0 0 0 3 3M4 133a3 3 0 0 1 3 3M93 136a3 3 0 0 1 3-3"/><circle cx="50" cy="70" r="13"/>';
export const NIVEAUS = ['Anfänger', 'Fortgeschritten', 'Leistungsfußball'];
export const WOCHE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const LEER = { trainer: [], angebote: [], zeiten: [], frei: [], vorlaufStunden: 24, tage: 28 };

const zwei = n => String(n).padStart(2, '0');
export const uhr = m => zwei(Math.floor(m / 60)) + ':' + zwei(m % 60);
export const euro = c => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
export const minuten = s => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s || ''); return m ? m[1] * 60 + +m[2] : NaN; };
const tagMs = t => Date.parse(t + 'T00:00:00Z');
export const istTag = t => typeof t === 'string' && /^\d{4}-\d\d-\d\d$/.test(t) && !isNaN(tagMs(t)) && new Date(tagMs(t)).toISOString().slice(0, 10) === t;
export const plusTage = (t, n) => new Date(tagMs(t) + n * 864e5).toISOString().slice(0, 10);
export const wochentag = t => new Date(tagMs(t)).getUTCDay() || 7; // 1 = Montag
export const langerTag = t => new Date(tagMs(t)).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function ortszeit(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map(x => [x.type, x.value]));
  return { tag: `${p.year}-${p.month}-${p.day}`, min: p.hour * 60 + +p.minute };
}
// Ortszeit -> echter Zeitpunkt (Sommer- und Winterzeit)
export function zeitpunkt(tag, min) {
  const soll = tagMs(tag) + min * 6e4;
  let ms = soll;
  for (let i = 0; i < 2; i++) { const o = ortszeit(ms); ms += soll - (tagMs(o.tag) + o.min * 6e4); }
  return ms;
}
export const viertel = (von, dauer) => Array.from({ length: dauer / 15 }, (_, i) => von + i * 15);

export function freieTermine(cfg, belegt, jetzt, angebot) {
  const heute = ortszeit(jetzt).tag, ab = jetzt + cfg.vorlaufStunden * 36e5, aus = [];
  for (let i = 0; i <= cfg.tage; i++) {
    const tag = plusTage(heute, i), wt = wochentag(tag);
    for (const z of cfg.zeiten) {
      if (z.tag !== wt || !cfg.trainer.includes(z.trainer)) continue;
      if (cfg.frei.some(f => (!f.trainer || f.trainer === z.trainer) && f.von <= tag && tag <= f.bis)) continue;
      for (let von = z.von; von + angebot.minuten <= z.bis; von += 30)
        if (zeitpunkt(tag, von) >= ab && viertel(von, angebot.minuten).every(v => !belegt.has(`${z.trainer}|${tag}|${v}`)))
          aus.push({ trainer: z.trainer, tag, von, ort: z.ort });
    }
  }
  return aus.sort((a, b) => a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : a.von - b.von);
}

const ganz = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
const text = (s, max) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';

// Einstellungen aus der Verwaltung: gibt { cfg } oder { fehler } zurück
export function pruefeEinstellungen(e) {
  const F = t => ({ fehler: t });
  if (!e || !['trainer', 'angebote', 'zeiten', 'frei'].every(k => Array.isArray(e[k]) && e[k].length <= 100)) return F('Die Daten sind unvollständig.');
  const trainer = TRAINER.filter(t => e.trainer.includes(t));
  const angebote = [], ids = new Set();
  for (const a of e.angebote) {
    const n = text(a.name, 60);
    if (!n) return F('Jedes Angebot braucht einen Namen.');
    if (!ganz(a.minuten, 30, 240) || a.minuten % 15) return F(`${n}: Die Dauer muss zwischen 30 und 240 Minuten liegen, in Schritten von 15.`);
    if (!ganz(a.preis, 100, 200000)) return F(`${n}: Der Preis fehlt oder ist ungültig.`);
    const id = text(a.id, 40);
    if (!id || ids.has(id)) return F(`${n}: Dieses Angebot gibt es doppelt.`);
    ids.add(id); angebote.push({ id, name: n, minuten: a.minuten, preis: a.preis });
  }
  const zeiten = [];
  for (const z of e.zeiten) {
    if (!TRAINER.includes(z.trainer) || !ORTE.includes(z.ort) || !ganz(z.tag, 1, 7)) return F('Bei einer Trainingszeit fehlt Trainer, Tag oder Ort.');
    if (!ganz(z.von, 0, 1425) || !ganz(z.bis, 15, 1425) || z.von % 15 || z.bis % 15 || z.von >= z.bis) return F(`${z.trainer}: Die Uhrzeiten müssen in Viertelstunden liegen, und das Ende muss nach dem Anfang kommen.`);
    if (zeiten.some(y => y.trainer === z.trainer && y.tag === z.tag && y.von < z.bis && z.von < y.bis)) return F(`${z.trainer}: Zwei Trainingszeiten überschneiden sich.`);
    zeiten.push({ trainer: z.trainer, tag: z.tag, von: z.von, bis: z.bis, ort: z.ort });
  }
  const frei = [];
  for (const f of e.frei) {
    if ((f.trainer && !TRAINER.includes(f.trainer)) || !istTag(f.von) || !istTag(f.bis) || f.von > f.bis) return F('Bei einer Pause stimmt das Datum nicht.');
    frei.push({ trainer: f.trainer || '', von: f.von, bis: f.bis });
  }
  if (!ganz(e.vorlaufStunden, 0, 336)) return F('Der Vorlauf muss zwischen 0 und 336 Stunden liegen.');
  if (!ganz(e.tage, 7, 60)) return F('Der Buchungszeitraum muss zwischen 7 und 60 Tagen liegen.');
  return { cfg: { trainer, angebote, zeiten, frei, vorlaufStunden: e.vorlaufStunden, tage: e.tage } };
}

// Wochenplan des Spielers: jede Woche ({ tag }) oder an einem Datum ({ datum }). Gibt { plan } oder { fehler } zurück
export function pruefePlan(l) {
  if (l === undefined) return { plan: [] };
  if (!Array.isArray(l) || l.length > 20) return { fehler: 'Mehr als 20 Einträge gehen nicht.' };
  const plan = [];
  for (const e of l) {
    if (!e || !ARTEN.includes(e.art) || !(e.datum ? istTag(e.datum) : ganz(e.tag, 1, 7))) return { fehler: 'Bei einem Eintrag in deiner Woche fehlt das Datum.' };
    if (!ganz(e.von, 0, 1439) || !ganz(e.bis, 0, 1439) || e.von >= e.bis) return { fehler: `${e.art}: Das Ende muss nach dem Anfang kommen.` };
    plan.push({ art: e.art, ...(e.datum ? { datum: e.datum } : { tag: e.tag }), von: e.von, bis: e.bis });
  }
  return { plan };
}
export const amTag = (plan, tag) => plan.filter(e => e.datum ? e.datum === tag : e.tag === wochentag(tag));
export const planText = e => `${e.datum ? langerTag(e.datum) : 'Jeden ' + WOCHE[e.tag - 1]}, ${uhr(e.von)} bis ${uhr(e.bis)} Uhr: ${e.art}`;
// Wie gut passt ein Termin in die Woche? 0 = passt gut, 1 = geht, aber nicht ideal, 2 = zu knapp oder überschnitten
export function bewerte(plan, t, dauer) {
  const heute = amTag(plan, t.tag), knapp = heute.find(e => t.von < e.bis + 30 && t.von + dauer > e.von - 30);
  if (knapp) return { stufe: 2, text: 'Zu knapp: ' + knapp.art };
  if (heute.some(e => e.art === 'Spiel')) return { stufe: 1, text: 'Spiel am selben Tag' };
  if (amTag(plan, plusTage(t.tag, 1)).some(e => e.art === 'Spiel')) return { stufe: 1, text: 'Am Tag vor dem Spiel' };
  if (heute.length) return { stufe: 1, text: heute[0].art + ' am selben Tag' };
  return { stufe: 0, text: 'Passt gut' };
}

// Mehrere Positionen stehen mit Komma hintereinander, die erste ist die Hauptposition
export const positionen = s => { const l = [...new Set(text(s, 600).split(', '))].filter(n => POSITIONEN.some(p => p[1] === n)); return l.length ? l : s === OHNE ? [OHNE] : []; };
export const positionText = s => { const [h, ...r] = positionen(s); return h ? h + (r.length ? ` (auch ${r.join(', ')})` : '') : ''; };
const spielerText = b => ({ verein: text(b.verein, 80), position: positionen(b.position).join(', '), niveau: NIVEAUS.includes(b.niveau) ? b.niveau : '' });
export const fussball = b => [['Verein', b.verein], ['Position', positionText(b.position)], ['Leistungsstand', b.niveau]].filter(x => x[1]).map(x => x.join(': '));

// Vereinssuche: { n: Name, o: Ort, l: Logo }. Findet auch Kürzel wie FCK, Umlaute und mehrere Wörter in beliebiger Reihenfolge.
const glatt = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function sucheVereine(liste, eingabe, max = 8) {
  const q = glatt(eingabe).split(/[^a-z0-9]+/).filter(Boolean), eng = q.join('');
  if (eng.length < 2) return [];
  return liste.map(v => {
    const w = glatt(v.n).split(/[^a-z0-9]+/).filter(Boolean), o = glatt(v.o || '').split(/[^a-z0-9]+/).filter(Boolean);
    const kurz = w.filter(x => !/^\d+$/.test(x)).map(x => x.length < 4 ? x : x[0]).join('');
    const p = w.join('') === eng ? 0 : kurz === eng ? 1 : q.every(t => w.some(x => x.startsWith(t))) ? 2 : q.every(t => [...w, ...o].some(x => x.startsWith(t))) ? 3 : q.length === 1 && eng.length > 3 && w.join('').includes(eng) ? 4 : 9;
    return [p, v];
  }).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].n.length - b[1].n.length || a[1].n.localeCompare(b[1].n, 'de')).slice(0, max).map(x => x[1]);
}

// Angaben aus dem Buchungsformular: gibt { daten } oder { fehler: { feld: text } } zurück
export const profilText = b => ({ name: text(b.name, 80), alter: ganz(+b.alter, 4, 99) ? +b.alter : 0, eltern: +b.alter >= 18 ? '' : text(b.eltern, 80), telefon: text(b.telefon, 40), ...spielerText(b) });
export const mailAdresse = s => { const m = text(s, 120).toLowerCase(); return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/.test(m) ? m : ''; };
export function pruefePerson(b) {
  const d = { name: text(b.name, 80), alter: parseInt(b.alter, 10), eltern: text(b.eltern, 80), email: mailAdresse(b.email), telefon: text(b.telefon, 40), ...spielerText(b), schwerpunkt: b.schwerpunkt, zahlung: b.zahlung }, f = {};
  if (!d.name) f.name = 'Trag den Namen ein.';
  if (!/^\d{1,2}$/.test(String(b.alter).trim()) || d.alter < 4) f.alter = 'Wähle das Alter aus.';
  if (d.alter >= 18) d.eltern = '';
  else if (!f.alter && !d.eltern) f.eltern = 'Unter 18 muss ein Elternteil buchen. Trag den Namen ein.';
  if (!d.email) f.email = 'Trag eine gültige E-Mail-Adresse ein.';
  if (d.telefon.replace(/\D/g, '').length < 6) f.telefon = 'Trag eine Telefonnummer ein.';
  if (!d.position) f.position = 'Tipp auf dem Feld mindestens eine Position an.';
  if (!d.niveau) f.niveau = 'Wähle den Leistungsstand aus.';
  if (!SCHWERPUNKTE.includes(d.schwerpunkt)) d.schwerpunkt = SCHWERPUNKTE[0];
  if (!['PayPal', 'Überweisung'].includes(d.zahlung)) d.zahlung = 'Überweisung';
  if (b.agb !== true) f.agb = 'Ohne Zustimmung zu den AGB können wir nicht buchen.';
  return Object.keys(f).length ? { fehler: f } : { daten: d };
}
