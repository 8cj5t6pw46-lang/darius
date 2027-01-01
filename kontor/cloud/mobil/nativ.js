/* Velanto als echte App: verbindet die Oberfläche mit dem Handy (Mitteilungen, Face ID, Sprache, Dateien).
   Wird mit esbuild zu einer Datei gebündelt und läuft vor runtime.js. Im Browser passiert hier nichts. */
import { Capacitor, SystemBars } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications as LN } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { TextToSpeech as TTS } from '@capacitor-community/text-to-speech';
import { SpeechRecognition as SR } from '@capacitor-community/speech-recognition';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';

if (Capacitor.isNativePlatform()) {
  const IOS = Capacitor.getPlatform() === 'ios', R = document.documentElement, LOCK = 'kontor_sperre';
  const err = (code, text) => Object.assign(new Error(text || code), { code });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const ready = f => document.readyState === 'loading' ? addEventListener('DOMContentLoaded', f) : f();
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* voll */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* egal */ } } };
  R.classList.add('nativ', IOS ? 'nativ-ios' : 'nativ-android');

  /* ---------- Mitteilungen: Das Handy bekommt den Plan und meldet sich selbst, auch ohne Internet ---------- */
  const KANAL = 'termine', MAX = 60; // iPhones merken sich höchstens 64 geplante Mitteilungen
  let stand = '', reihe = Promise.resolve();
  const darf = async () => (await LN.checkPermissions()).display;
  const leeren = async () => { const { notifications: n } = await LN.getPending(); if (n.length) await LN.cancel({ notifications: n.map(x => ({ id: x.id })) }); };
  const nach = f => { const p = reihe.then(f, f); reihe = p.catch(() => {}); return p; };
  const push = {
    darf,
    async an() {
      if ((await LN.requestPermissions()).display !== 'granted') throw err('denied');
      if (!IOS) await LN.createChannel({ id: KANAL, name: 'Termine und Erinnerungen', importance: 4, visibility: 0, vibration: true });
      stand = '';
    },
    aus: () => nach(async () => { stand = ''; await leeren(); }),
    plan: items => nach(async () => {
      if (await darf() !== 'granted') return;
      const L = items.filter(x => Date.parse(x.at) > Date.now()).slice(0, MAX), neu = JSON.stringify(L);
      if (neu === stand) return;
      await leeren(); stand = '';
      if (L.length) await LN.schedule({ notifications: L.map((x, i) => ({ id: i + 1, title: x.t, body: x.d || '', schedule: { at: new Date(x.at), allowWhileIdle: true }, isExactNotification: false, autoCancel: true, threadIdentifier: 'velanto', ...(IOS ? {} : { channelId: KANAL }) })) });
      stand = neu;
    }),
  };
  LN.addListener('localNotificationActionPerformed', () => { location.hash = '#mt'; });

  /* ---------- Dateien: PDF, ZIP und Backups über das Teilen-Menü des Handys ---------- */
  const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  const ORT = { directory: Directory.Cache }, TEIL = 3 * 2 ** 19; // durch 3 teilbar, damit die Stücke zusammenpassen
  Filesystem.rmdir({ path: 'teilen', recursive: true, ...ORT }).catch(() => {});
  async function save({ filename, data }) {
    const blob = data instanceof Blob ? data : new Blob([data]), path = 'teilen/' + String(filename || 'Velanto').replace(/[\\/:*?"<>|]+/g, '_');
    await Filesystem.writeFile({ path, data: await b64(blob.slice(0, TEIL)), recursive: true, ...ORT });
    for (let o = TEIL; o < blob.size; o += TEIL) await Filesystem.appendFile({ path, data: await b64(blob.slice(o, o + TEIL)), ...ORT });
    const { uri } = await Filesystem.getUri({ path, ...ORT });
    try { await Share.share({ files: [uri] }); return true; } catch (e) { if (/cancel/i.test(e && e.message || '')) return false; throw e; }
  }

  /* ---------- Vorlesen (Android kann das in Apps nicht von allein) ---------- */
  let V = [], tC = () => {}, tP = () => {}, tR = 1, lauf = 0, spricht = false;
  const stimmen = TTS.getSupportedVoices().then(r => { V = r.voices || []; }).catch(() => {});
  TTS.addListener('onRangeStart', () => tP({}));
  const tts = {
    onState(f) { tC = f; }, onPosition(f) { tP = f; }, async setRate(r) { tR = r; }, active: () => spricht,
    async languages() { await stimmen; return V.length ? [...new Set(V.map(v => v.lang.replace('_', '-')))] : (await TTS.getSupportedLanguages()).languages; },
    async stop() { if (!spricht) return; lauf++; spricht = false; await TTS.stop().catch(() => {}); tC({ state: 'idle', reason: 'stopped' }); },
    async speak(t, o = {}) {
      const n = ++lauf, i = V.findIndex(v => v.voiceURI === o.voice); spricht = true; tC({ state: 'playing' });
      const fin = reason => { if (n !== lauf) return; spricht = false; tC({ state: 'idle', reason }); };
      TTS.speak({ text: String(t).replace(/[*_#`]/g, ''), lang: o.language || 'de-DE', rate: o.rate || tR, category: 'playback', ...(i >= 0 ? { voice: i } : {}) }).then(() => fin('completed'), () => fin('stopped'));
    },
  };

  /* ---------- Diktieren: endet nach einer Sprechpause von selbst ---------- */
  let D = null, dF = () => {}, dP = () => {}, dS = () => {};
  const ende = async (d, reason = 'completed') => {
    if (d.zu) return; d.zu = true; clearTimeout(d.t); clearInterval(d.i);
    await SR.stop().catch(() => {}); await wait(450); // der letzte, verbesserte Text kommt erst nach dem Stopp
    if (D !== d) return; D = null;
    if (d.text.trim()) dF({ text: d.text }); dP({ text: '' }); dS({ state: 'idle', reason });
  };
  const pause = (d, ms) => { clearTimeout(d.t); d.t = setTimeout(() => ende(d), ms); };
  SR.addListener('partialResults', ({ matches }) => { const d = D, x = matches && matches[0]; if (!d || !x) return; d.text = x; if (!d.zu) { dP({ text: x }); pause(d, 1600); } });
  SR.addListener('listeningState', ({ status }) => { if (status === 'stopped' && D && D.an) ende(D); });
  const dictation = {
    onFinal(f) { dF = f; }, onPartial(f) { dP = f; }, onState(f) { dS = f; }, active: () => !!D,
    async stop() { if (D) await ende(D); },
    async start() {
      if (D) throw err('rate_limited');
      const d = D = { text: '', an: false, zu: false };
      try {
        if ((await SR.requestPermissions()).speechRecognition !== 'granted') throw err('not_granted');
        if (!(await SR.available()).available) throw err('unavailable');
        await SR.start({ language: 'de-DE', maxResults: 1, partialResults: true, popup: false });
      } catch (e) { D = null; throw e.code === 'not_granted' ? e : err(/permission|denied/i.test(e.message || '') ? 'not_granted' : 'unavailable'); }
      d.an = true; dS({ state: 'listening' }); pause(d, 8000);
      // Manche Fehler meldet das Handy nicht: dann hier merken, dass niemand mehr zuhört.
      d.i = setInterval(async () => { const r = await SR.isListening().catch(() => ({ listening: false })); if (!r.listening && D === d) ende(d); }, 1500);
    },
  };

  /* ---------- Sperre mit Face ID, Fingerabdruck oder Gerätecode ---------- */
  const art = async () => {
    const r = await BiometricAuth.checkBiometry().catch(() => null); if (!r || !r.deviceIsSecure) return '';
    return !r.isAvailable ? 'Gerätecode' : { 1: 'Touch ID', 2: 'Face ID', 3: 'Fingerabdruck', 4: 'Gesichtserkennung' }[r.biometryType] || 'Gerätecode';
  };
  const pruefen = () => BiometricAuth.authenticate({ reason: 'Velanto entsperren', androidTitle: 'Velanto entsperren', cancelTitle: 'Abbrechen', allowDeviceCredential: true });
  let zu = null, fragt = false, weg = 0;
  const auf = () => { if (zu) zu.remove(); zu = null; R.classList.remove('nativ-zu'); };
  async function fragen() {
    if (!zu || fragt) return; fragt = true;
    try { if (!await art()) { ls.del(LOCK); auf(); } else { await pruefen(); auf(); } } catch { /* bleibt zu, der Knopf fragt noch einmal */ } finally { fragt = false; weg = 0; }
  }
  function sperren() {
    if (zu || ls.get(LOCK) !== '1') return;
    R.classList.add('nativ-zu');
    zu = document.createElement('div'); zu.className = 'nzu'; zu.setAttribute('role', 'dialog'); zu.setAttribute('aria-modal', 'true'); zu.setAttribute('aria-label', 'Velanto ist gesperrt');
    zu.innerHTML = '<img src="icon.svg" alt="" width="64" height="64"><b>Velanto ist gesperrt</b><button type="button" class="btn p">Entsperren</button>';
    zu.querySelector('button').onclick = fragen; ready(() => { if (zu) document.body.appendChild(zu); }); fragen();
  }
  const lock = { art, ist: () => ls.get(LOCK) === '1', async an() { await pruefen(); ls.set(LOCK, '1'); }, async aus() { await pruefen(); ls.del(LOCK); }, vergessen: () => ls.del(LOCK) };
  const st = document.createElement('style');
  st.textContent = `.nzu{position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:var(--bg);color:var(--ink);font-size:17px}.nzu b{font-weight:600}.nzu .btn{min-width:200px}
html.nativ-zu body>:not(.nzu){visibility:hidden!important}`;
  document.head.appendChild(st);
  sperren();
  App.addListener('appStateChange', ({ isActive }) => {
    if (fragt) return;
    if (!isActive) { weg = Date.now(); return; }
    if (zu) fragen(); else if (weg && Date.now() - weg > 6e4) sperren();
    weg = 0;
  });

  /* ---------- Kleinigkeiten, die eine App von einer Seite unterscheiden ---------- */
  try { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); return true; } }); } catch { /* egal */ }
  if (!navigator.share) navigator.share = d => Share.share({ title: d.title, text: d.text, url: d.url });
  const leiste = () => { const w = R.getAttribute('data-theme'), dunkel = w ? w === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; SystemBars.setStyle({ style: dunkel ? 'DARK' : 'LIGHT' }).catch(() => {}); };
  new MutationObserver(leiste).observe(R, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', leiste); leiste();
  // Rechtstexte liegen auf der Webseite und öffnen sich als Fenster über der App
  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a || !/^[\w-]+\.html$/.test(a.getAttribute('href'))) return;
    e.preventDefault(); Browser.open({ url: window.KONTOR_CONFIG.appUrl.replace(/\/$/, '') + '/' + a.getAttribute('href') }).catch(() => {});
  }, true);
  // Zurück-Taste (Android): erst Fenster schließen, dann zur Startseite, dann die App in den Hintergrund
  App.addListener('backButton', () => {
    if (zu) { App.minimizeApp(); return; }
    const z = document.querySelector('.kg [data-m=zu]'); if (z) { z.click(); return; }
    const offen = document.querySelector('.kg,.ku-z,#belv.on'), ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    (document.activeElement || document.body).dispatchEvent(ev);
    if (ev.defaultPrevented || document.querySelector('#belv') && offen && offen.id === 'belv') return;
    /* global view, show */
    if (!offen && typeof view !== 'undefined' && view !== 'start') { show('start'); return; }
    App.minimizeApp();
  });
  window.VELANTO_APP = { ios: IOS, push, save, tts: IOS && window.speechSynthesis ? null : tts, voices: () => V, dictation, lock };
}
