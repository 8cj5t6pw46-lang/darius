import { createScene } from './scene.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
let lang = 'de';

/* 3D stage */
const canvas = $('#scene'), stage = $('#stage'), small = innerWidth < 821;
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
let api = null;
try { api = createScene(canvas, { small, still }); } catch (e) { document.documentElement.classList.add('no3d'); }

const boxes = $$('#build input');
const names = () => boxes.filter((b) => b.checked).map((b) => b.closest('label').querySelector('span').textContent);
function plate() {
  boxes.forEach((b) => api && api.set(b.value, b.checked));
  const n = names();
  $('#order').textContent = n.length ? n.join(', ') : (lang === 'de' ? 'Noch leer. Wählen Sie oben etwas aus.' : 'Still empty. Pick something above.');
}
boxes.forEach((b) => b.addEventListener('change', plate));

if (api) {
  const size = () => api.size(canvas.clientWidth, canvas.clientHeight);
  new ResizeObserver(size).observe(canvas); size();
  const onScroll = () => { const b = $('#build').getBoundingClientRect().top; api.view(Math.min(1, Math.max(0, 1 - b / (innerHeight * .9)))); };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  let seen = true;
  const run = () => api.run(seen && !document.hidden);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(stage);
  document.addEventListener('visibilitychange', run); run();
  let down = null;
  const drop = () => { if (down !== null) { down = null; api.hold(false); } };
  stage.addEventListener('pointerdown', (e) => { if (!e.target.closest('a,button,label')) { down = e.clientX; api.hold(true); } });
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop); addEventListener('blur', drop);
  addEventListener('pointermove', (e) => { if (down !== null) { api.drag(e.clientX - down); down = e.clientX; } });
  // The ripple follows a mouse only. On touch it would fire on every scroll.
  stage.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const r = canvas.getBoundingClientRect(); api.point(e.clientX - r.left, e.clientY - r.top); });
  stage.addEventListener('pointerleave', () => api.leave());
}

/* Opening hours, always in German time */
function hours() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const d = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday), m = +p.hour * 60 + +p.minute, de = lang === 'de';
  let open = false, txt;
  if (d === 0) txt = de ? 'Montag ist Ruhetag. Dienstag ab 12 Uhr wieder für Sie da.' : 'Closed on Mondays. Back Tuesday at noon.';
  else if (m < 720) txt = de ? 'Heute ab 12 Uhr geöffnet' : 'Open today from noon';
  else if (m < 840) { open = true; txt = de ? 'Jetzt geöffnet, mittags bis 14 Uhr' : 'Open now, lunch until 2 pm'; }
  else if (m < 1080) txt = de ? 'Heute Abend ab 18 Uhr geöffnet' : 'Open this evening from 6 pm';
  else if (m < 1380) { open = true; txt = de ? 'Jetzt geöffnet bis 23 Uhr' : 'Open now until 11 pm'; }
  else txt = d === 6 ? (de ? 'Montag ist Ruhetag. Dienstag ab 12 Uhr wieder für Sie da.' : 'Closed on Mondays. Back Tuesday at noon.') : (de ? 'Morgen ab 12 Uhr geöffnet' : 'Open tomorrow from noon');
  // Set to true once the owner has confirmed they are open: shows "open now" and the green dot
  const LIVE = false;
  if (!LIVE) { open = false; txt = de ? 'Di bis So, 12–14 und 18–23 Uhr' : 'Tue to Sun, 12–2 pm and 6–11 pm'; }
  $('#now i').hidden = !LIVE;
  $('#now').classList.toggle('open', open); $('#nowTxt').textContent = txt;
  $$('#hours tr').forEach((r) => r.classList.toggle('today', r.dataset.d.split(',').includes(String(d))));
}

/* German / English */
const tr = $$('[data-en]').map((el) => ({ el, de: el.innerHTML, en: el.dataset.en }));
function setLang(l) {
  lang = l; document.documentElement.lang = l;
  tr.forEach((x) => { x.el.innerHTML = x[l]; });
  $$('.lang button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.l === l));
  hours(); plate();
}
$$('.lang button').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.l)));
$('#demoHide').addEventListener('click', () => $('#demo').remove());
hours(); plate(); setInterval(hours, 60000);
