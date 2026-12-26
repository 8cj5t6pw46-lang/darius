// Eingabe des Wochenplans. Läuft im Buchungsformular und auf der Profilseite.
import { ARTEN, WOCHE, uhr, minuten, ortszeit, pruefePlan } from './logik.js';

export function planEditor(ziel, geaendert) {
  const el = (n, t, p) => Object.assign(document.createElement(n), { textContent: t ?? '' }, p);
  const wahl = (werte, w) => { const s = el('select'); werte.forEach(([v, t]) => s.append(el('option', t, { value: v }))); s.value = w; return s; };
  function dazu(e = {}) {
    if (ziel.children.length >= 20) return;
    const z = el('div', '', { className: 'eintrag' }), f = (titel, ein, k) => { const l = el('label', '', { className: 'eingabe ' + k }); l.append(el('b', titel), ein); ein.dataset.feld = k; z.append(l); return ein; };
    f('Was?', wahl(ARTEN.map(a => [a, a]), e.art || ARTEN[0]), 'art');
    const wann = f('Wann?', wahl([...WOCHE.map((t, i) => [i + 1, 'Jeden ' + t]), [0, 'An einem Datum']], e.datum ? 0 : e.tag || 1), 'tag'), heute = ortszeit(Date.now()).tag;
    const datum = f('Datum', el('input', '', { type: 'date', min: heute, value: e.datum || heute }), 'datum');
    const zeigen = () => { const an = wann.value === '0'; datum.parentNode.hidden = !an; z.classList.toggle('einmal', an); };
    wann.addEventListener('change', zeigen); zeigen();
    f('Von', el('input', '', { type: 'time', value: uhr(e.von ?? 1080) }), 'von'); f('Bis', el('input', '', { type: 'time', value: uhr(e.bis ?? 1170) }), 'bis');
    z.append(el('button', 'Entfernen', { type: 'button', className: 'textknopf', onclick: () => { const n = z.nextElementSibling || z.previousElementSibling; z.remove(); (n?.querySelector('select') || ziel.parentNode.querySelector('.rund')).focus({ preventScroll: true }); geaendert(); } }));
    ziel.append(z); return z;
  }
  const lies = () => [...ziel.children].map(z => { const g = k => z.querySelector(`[data-feld=${k}]`).value, t = +g('tag'); return { art: g('art'), ...(t ? { tag: t } : { datum: g('datum') }), von: minuten(g('von')), bis: minuten(g('bis')) }; });
  ziel.addEventListener('change', geaendert);
  return { dazu, lies, gueltig: () => lies().flatMap(e => pruefePlan([e]).plan || []), setze: l => { ziel.replaceChildren(); l.forEach(dazu); } };
}
