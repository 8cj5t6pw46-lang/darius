// Eingabe des Wochenplans. Läuft im Buchungsformular und auf der Profilseite.
import { ARTEN, WOCHE, uhr, minuten, ortszeit, planText, pruefePlan } from './logik.js';

export function planEditor(ziel, geaendert) {
  const el = (n, t, p) => Object.assign(document.createElement(n), { textContent: t ?? '' }, p);
  const wahl = (werte, w) => { const s = el('select'); werte.forEach(([v, t]) => s.append(el('option', t, { value: v }))); s.value = w; return s; };
  function dazu(e = {}, zu = false) {
    if (ziel.children.length >= 20) return;
    const z = el('div', '', { className: 'eintrag' }), zeile = z.appendChild(el('button', '', { type: 'button', className: 'zeile' })), f = (titel, ein, k) => { const l = el('label', '', { className: 'eingabe ' + k }); l.append(el('b', titel), ein); ein.dataset.feld = k; z.append(l); return ein; };
    f('Was?', wahl(ARTEN.map(a => [a, a]), e.art || ARTEN[0]), 'art');
    const wann = f('Wann?', wahl([...WOCHE.map((t, i) => [i + 1, 'Jeden ' + t]), [0, 'An einem Datum']], e.datum ? 0 : e.tag || 1), 'tag'), heute = ortszeit(Date.now()).tag;
    const datum = f('Datum', el('input', '', { type: 'date', min: heute, value: e.datum || heute }), 'datum');
    const zeigen = () => { const an = wann.value === '0'; datum.parentNode.hidden = !an; z.classList.toggle('einmal', an); };
    wann.addEventListener('change', zeigen); zeigen();
    f('Von', el('input', '', { type: 'time', value: uhr(e.von ?? 1080) }), 'von'); f('Bis', el('input', '', { type: 'time', value: uhr(e.bis ?? 1170) }), 'bis');
    z.append(el('button', 'Entfernen', { type: 'button', className: 'textknopf', onclick: () => { const n = z.nextElementSibling || z.previousElementSibling; z.remove(); (n?.querySelector('.zeile') || ziel.parentNode.querySelector('.rund')).focus({ preventScroll: true }); geaendert(); } }));
    // Zugeklappt steht der Eintrag in einer Zeile
    const klappen = an => { z.classList.toggle('zu', !an); zeile.setAttribute('aria-expanded', an); };
    const text = () => { const [p] = pruefePlan([liesEinen(z)]).plan || []; zeile.replaceChildren(el('b', z.querySelector('[data-feld=art]').value), el('small', p ? planText(p).replace(/: [^:]*$/, '') : 'Zeit fehlt noch')); };
    zeile.onclick = () => klappen(z.classList.contains('zu')); z.addEventListener('change', text); z.klappen = klappen;
    ziel.append(z); text(); klappen(!zu); return z;
  }
  const liesEinen = z => { const g = k => z.querySelector(`[data-feld=${k}]`).value, t = +g('tag'); return { art: g('art'), ...(t ? { tag: t } : { datum: g('datum') }), von: minuten(g('von')), bis: minuten(g('bis')) }; };
  const lies = () => [...ziel.children].map(liesEinen);
  const zumFehler = () => { const z = [...ziel.children].find(z => pruefePlan([liesEinen(z)]).fehler) || ziel.firstElementChild; z?.klappen(true); z?.querySelector('select').focus({ preventScroll: true }); };
  ziel.addEventListener('change', geaendert);
  return { dazu, lies, zumFehler, gueltig: () => lies().flatMap(e => pruefePlan([e]).plan || []), setze: l => { ziel.replaceChildren(); l.forEach(e => dazu(e, true)); } };
}
