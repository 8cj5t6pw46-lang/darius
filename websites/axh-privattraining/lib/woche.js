// Eingabe des Wochenplans. Läuft im Buchungsformular und auf der Profilseite.
import { ARTEN, WOCHE, uhr, minuten, ortszeit, plusTage, planText, pruefePlan } from './logik.js';

// Ein Zeichen je Art: Trikot, Ball, Hantel
const ZEICHEN = { Mannschaftstraining: 'M8 4l4 2 4-2 5 3.5-2.2 3.7L17 10v10H7V10l-1.8 1.2L3 7.5z', Spiel: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8l3.8 2.8-1.5 4.4H9.7l-1.5-4.4zM12 3v5M20.5 9.4l-4.7 1.4M17.3 19.3l-3-4.1M6.7 19.3l3-4.1M3.5 9.4l4.7 1.4', Krafttraining: 'M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11' };
export const artZeichen = art => { const s = document.createElement('span'); s.className = 'zeichen a' + ARTEN.indexOf(art); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ZEICHEN[art]}"/></svg>`; return s; };

export function planEditor(ziel, geaendert) {
  const el = (n, t, p) => Object.assign(document.createElement(n), { textContent: t ?? '' }, p);
  const wahl = (werte, w) => { const s = el('select'); werte.forEach(([v, t]) => s.append(el('option', t, { value: v }))); s.value = w; return s; };
  // Mo bis So auf einen Blick. Antippen öffnet den Eintrag oder legt an einem freien Tag einen an.
  const leiste = el('div', '', { className: 'wochentage' }); leiste.setAttribute('role', 'group'); leiste.setAttribute('aria-label', 'Woche'); ziel.parentNode.before(leiste);
  // Einzelne Tage zählen mit, wenn sie in die nächsten sieben Tage fallen
  const amTag = z => { const f = k => z.querySelector(`[data-feld=${k}]`).value, d = f('datum'), h = ortszeit(Date.now()).tag; return +f('tag') || (d >= h && d < plusTage(h, 7) ? new Date(d + 'T12:00Z').getUTCDay() || 7 : 0); };
  const zeigeTage = () => WOCHE.forEach((name, i) => {
    const da = [...ziel.children].filter(z => amTag(z) === i + 1), k = leiste.children[i] || leiste.appendChild(el('button', '', { type: 'button' }));
    k.replaceChildren(el('b', name.slice(0, 2)), ...da.slice(0, 3).map(z => artZeichen(z.querySelector('[data-feld=art]').value)), ...(da.length ? [] : [el('i', '+')]));
    k.setAttribute('aria-label', da.length ? `${name}: ${da.map(z => z.querySelector('[data-feld=art]').value).join(', ')}` : `${name}: frei, Eintrag hinzufügen`);
    k.onclick = () => { if (da.length) da.forEach((z, j) => { z.klappen(true); if (!j) z.querySelector('.zeile').focus(); }); else { const z = dazu({ tag: i + 1 }); if (z) { z.querySelector('select').focus(); geaendert(); } } };
  });
  // Nach Wochentag und Uhrzeit, einzelne Tage zum Schluss
  const folge = z => { const e = liesEinen(z); return (e.datum || String(e.tag)).padStart(10, '0') + String(e.von || 0).padStart(4, '0'); };
  const sortiere = () => { const l = [...ziel.children], n = [...l].sort((a, b) => folge(a) < folge(b) ? -1 : 1); if (n.some((z, i) => z !== l[i])) ziel.append(...n); };
  function dazu(e = {}, zu = false) {
    if (ziel.children.length >= 20) return;
    const z = el('div', '', { className: 'eintrag' }), zeile = z.appendChild(el('button', '', { type: 'button', className: 'zeile' })), f = (titel, ein, k) => { const l = el('label', '', { className: 'eingabe ' + k }); l.append(el('b', titel), ein); ein.dataset.feld = k; z.append(l); return ein; };
    f('Was?', wahl(ARTEN.map(a => [a, a]), e.art || ARTEN[0]), 'art');
    const wann = f('Wann?', wahl([...WOCHE.map((t, i) => [i + 1, 'Jeden ' + t]), [0, 'An einem Datum']], e.datum ? 0 : e.tag || 1), 'tag'), heute = ortszeit(Date.now()).tag;
    const datum = f('Datum', el('input', '', { type: 'date', min: heute, value: e.datum || heute }), 'datum');
    const zeigen = () => { const an = wann.value === '0'; datum.parentNode.hidden = !an; z.classList.toggle('einmal', an); };
    wann.addEventListener('change', zeigen); zeigen();
    f('Von', el('input', '', { type: 'time', value: uhr(e.von ?? 1080) }), 'von'); f('Bis', el('input', '', { type: 'time', value: uhr(e.bis ?? 1170) }), 'bis');
    const fuss = z.appendChild(el('div', '', { className: 'aktionen' })); fuss.append(el('button', 'Fertig', { type: 'button', className: 'rund', onclick: () => { klappen(false); sortiere(); zeile.focus(); } }), el('button', 'Entfernen', { type: 'button', className: 'weg', onclick: () => { const n = z.nextElementSibling || z.previousElementSibling; z.remove(); (n?.querySelector('.zeile') || ziel.parentNode.querySelector('.neuer')).focus({ preventScroll: true }); zeigeTage(); geaendert(); } }));
    // Zugeklappt steht der Eintrag in einer Zeile
    const klappen = an => { z.classList.toggle('zu', !an); zeile.setAttribute('aria-expanded', an); };
    const text = () => { const [p] = pruefePlan([liesEinen(z)]).plan || []; const art = z.querySelector('[data-feld=art]').value, t = el('span'); t.append(el('b', art), el('small', p ? planText(p).replace(/: [^:]*$/, '').replace(/^Jeden (\S+),/, '$1s,').replace(/ (?=bis|\d\d:|Uhr)/g, (l, i, s) => s[i - 1] === ',' ? l : '\u00a0') : 'Datum oder Uhrzeit stimmt noch nicht')); zeile.replaceChildren(artZeichen(art), t); if (z.parentNode) zeigeTage(); };
    zeile.onclick = () => klappen(z.classList.contains('zu')); z.addEventListener('change', text); z.klappen = klappen;
    ziel.append(z); text(); klappen(!zu); zeigeTage(); return z;
  }
  const liesEinen = z => { const g = k => z.querySelector(`[data-feld=${k}]`).value, t = +g('tag'); return { art: g('art'), ...(t ? { tag: t } : { datum: g('datum') }), von: minuten(g('von')), bis: minuten(g('bis')) }; };
  const lies = () => [...ziel.children].map(liesEinen);
  const zumFehler = () => { const z = [...ziel.children].find(z => pruefePlan([liesEinen(z)]).fehler) || ziel.firstElementChild; z?.klappen(true); if (!z) return;
    // Zum Feld, das nicht stimmt: Datum, Anfang oder Ende
    const e = liesEinen(z), feld = 'datum' in e && pruefePlan([{ ...e, von: 600, bis: 660 }]).fehler ? 'datum' : Number.isInteger(e.von) ? 'bis' : 'von';
    z.querySelector(`[data-feld=${feld}]`).focus({ preventScroll: true }); };
  ziel.addEventListener('change', geaendert);
  zeigeTage();
  return { dazu, lies, zumFehler, gueltig: () => lies().flatMap(e => pruefePlan([e]).plan || []), setze: l => { ziel.replaceChildren(); l.forEach(e => dazu(e, true)); sortiere(); zeigeTage(); } };
}
