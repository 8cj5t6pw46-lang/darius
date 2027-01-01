// Die Oberfläche in der echten App: Capacitors eigene Brücke mit einem nachgebauten Handy dahinter (iPhone und Android).
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { start } from './browser.mjs';
const P = process.env.NUR === 'ios' ? 6279 : 6179, T = await start(P), { E, ok, dev, login, saved, shot } = T, www = join(T.dist, '..', 'www'), root = new URL('..', import.meta.url).pathname;
const cfg = { supabaseUrl: `http://127.0.0.1:${P}`, supabaseKey: 'test-anon', appUrl: 'https://velanto.example', legalVersion: 'test', login: ['apple', 'google'], pollMs: 900, firma: {} };
writeFileSync(join(T.dist, '..', 'n.json'), JSON.stringify(cfg));
execFileSync('node', [join(root, 'mobil/bauen.mjs'), '--config', join(T.dist, '..', 'n.json'), '--out', www, ...(process.env.APP ? ['--app', process.env.APP] : [])], { stdio: 'inherit' });
const TY = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' };
createServer((q, r) => { const f = join(www, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html')); if (!existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TY[f.split('.').pop()] || 'application/octet-stream' }); createReadStream(f).pipe(r); }).listen(P + 2);
const bridge = readFileSync(join(root, 'mobil/node_modules/@capacitor/android/capacitor/src/main/assets/native-bridge.js'), 'utf8');
const IP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', AN = 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';
const geraet = ios => {
  const H = window.__h = { log: [], pend: [], files: {}, ev: {}, perm: localStorage.__perm || 'prompt', frage: 'granted', bio: localStorage.__bio || 'ok', secure: true, hoert: false, teilen: 'ok' };
  const M = {
    LocalNotifications: { checkPermissions: () => ({ display: H.perm }), requestPermissions: () => { H.perm = localStorage.__perm = H.frage; return { display: H.perm }; }, getPending: () => ({ notifications: H.pend }), cancel: o => { H.pend = H.pend.filter(x => !o.notifications.some(y => y.id === x.id)); }, schedule: o => { H.pend.push(...o.notifications); return { notifications: o.notifications.map(x => ({ id: x.id })) }; }, createChannel: () => {} },
    Filesystem: { writeFile: o => { H.files[o.path] = atob(o.data); return { uri: 'x' }; }, appendFile: o => { H.files[o.path] += atob(o.data); }, getUri: o => ({ uri: 'file:///cache/' + o.path }), rmdir: () => {} },
    Share: { share: () => { if (H.teilen !== 'ok') throw { message: 'Share canceled' }; return {}; } },
    SpeechRecognition: { requestPermissions: () => ({ speechRecognition: 'granted' }), available: () => ({ available: true }), start: () => { H.hoert = true; }, stop: () => { H.hoert = false; }, isListening: () => ({ listening: H.hoert }) },
    TextToSpeech: { getSupportedVoices: () => ({ voices: [{ voiceURI: 'de1', name: 'Anna', lang: 'de-DE' }] }), getSupportedLanguages: () => ({ languages: ['de-DE'] }), speak: () => new Promise(r => setTimeout(r, 300)), stop: () => {} },
    BiometricAuthNative: { checkBiometry: () => ({ isAvailable: H.secure, deviceIsSecure: H.secure, biometryType: ios ? 2 : 3, biometryTypes: [], reason: '', code: '' }), internalAuthenticate: () => { if (H.bio !== 'ok') throw { message: 'nein', code: 'userCancel' }; } },
    App: { minimizeApp: () => {} }, Haptics: { impact: () => {} }, Browser: { open: () => {} }, SystemBars: { setStyle: () => {} },
  };
  const post = async m => { if (typeof m === 'string') m = JSON.parse(m); if (m.type && m.type !== 'message') return; const { pluginId, methodName, callbackId, options } = m;
    if (methodName === 'addListener') { (H.ev[pluginId + '.' + options.eventName] ||= []).push(callbackId); return; }
    H.log.push([pluginId, methodName, options]); let r; try { const f = (M[pluginId] || {})[methodName]; if (!f) throw { message: 'nicht nachgebaut: ' + pluginId + '.' + methodName }; r = { success: true, data: await f(options) || {} }; } catch (e) { r = { success: false, error: e }; }
    window.Capacitor.fromNative({ callbackId, pluginId, methodName, save: false, ...r }); };
  H.fire = (n, data = {}) => (H.ev[n] || []).forEach(id => window.Capacitor.fromNative({ callbackId: id, pluginId: n.split('.')[0], methodName: 'addListener', save: true, success: true, data }));
  if (ios) window.webkit = { messageHandlers: { bridge: { postMessage: post } } }; else { window.androidBridge = { postMessage: post }; delete window.speechSynthesis; }
  const PM = n => ({ name: n, methods: [...Object.keys(M[n]).map(x => ({ name: x, rtype: 'promise' })), { name: 'addListener' }, { name: 'removeListener' }] });
  window.Capacitor = { PluginHeaders: Object.keys(M).map(PM) };
};
const app = async (ios, o = {}) => { const p = await dev({ userAgent: ios ? IP : AN, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...o }); await p.addInitScript(`(${geraet})(${ios});\n${bridge}`); await p.goto(`http://127.0.0.1:${P + 2}/`); return p; };
const H = (p, f) => p.evaluate(f), calls = (p, a, b) => p.evaluate(([a, b]) => window.__h.log.filter(x => x[0] === a && x[1] === b).map(x => x[2]), [a, b]);
T.run(async () => {
  for (const ios of process.env.NUR ? [process.env.NUR === 'ios'] : [true, false]) {
    const N = ios ? 'iPhone: ' : 'Android: ', mail = ios ? 'ni@x.de' : 'na@x.de', p = await app(ios);
    await p.waitForSelector('#kg-m'); const g = await p.textContent('.kg'); ok(N + 'Anmeldung ohne Installieren, Preise und fremde Anmeldung', !await p.isVisible('[data-m=app]') && !/kostenlos|€|Mit Apple|Mit Google/.test(g), g);
    if (ios) { const c = await p.context().newCDPSession(p); await c.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34 } }); } await shot(p, 'n-start' + ios);
    await p.click('.kg a[href="datenschutz.html"]'); ok(N + 'Rechtstext öffnet als Fenster', (await calls(p, 'Browser', 'open'))[0]?.url === 'https://velanto.example/datenschutz.html' && await p.$('.kg'));
    await login(p, mail); await p.click('[data-ty="detailing"]'); await p.fill('#ob-n', 'Muster'); await p.click('#ob-go'); await saved(p); await p.evaluate(() => { S.tourDone = true; persist(); });
    ok(N + 'kein Service Worker', !await p.evaluate(async () => !!await navigator.serviceWorker.getRegistration()));
    // Mitteilungen
    await p.evaluate(() => { const t = today(); for (let d = 1; d < 13; d++) for (let h = 8; h < 16; h++) S.bk.push({ id: `b${d}x${h}`, date: addDays(t, d), time: `${String(h).padStart(2, '0')}:00`, k: 'Geheime Kundin', tel: '', it: [S.items[0].id], price: 50, status: 'offen' }); persist(); mtSet(); });
    await p.waitForSelector('#mt-pn'); ok(N + 'noch nichts geplant', !await p.isChecked('#mt-pn') && !await H(p, () => window.__h.pend.length)); await shot(p, 'n-mt' + ios);
    await H(p, () => { window.__h.frage = 'denied'; }); await p.click('#mt-pn'); await p.waitForFunction(() => /gesperrt/.test(document.querySelector('#mt-ph').textContent)); ok(N + 'abgelehnt: Hinweis', true);
    await H(p, () => { window.__h.frage = 'granted'; window.__h.perm = 'prompt'; mtPhone(); }); await p.waitForSelector('#mt-pn'); await p.click('#mt-pn'); await p.waitForFunction(() => window.__h.pend.length > 0);
    const L = await H(p, () => window.__h.pend); ok(N + 'höchstens 60, die nächsten zuerst, ohne Namen', L.length === 60 && L.every((x, i) => !i || L[i - 1].schedule.at <= x.schedule.at) && L.every(x => Date.parse(x.schedule.at) > Date.now() && !JSON.stringify(x).includes('Geheim') && (ios || x.channelId === 'termine')) && new Set(L.map(x => x.id)).size === 60, L[0]);
    await p.evaluate(() => { S.bk = S.bk.filter(b => b.id === 'b3x10'); persist(); }); await p.waitForFunction(() => window.__h.pend.length && window.__h.pend.length < 5, null, { timeout: 30000 }); ok(N + 'gelöschte Termine melden sich nicht mehr', (await H(p, () => window.__h.pend)).some(x => /^Termin in/.test(x.title)), await H(p, () => window.__h.pend));
    await p.evaluate(() => closeSheet()); await p.waitForTimeout(500); await H(p, () => window.__h.fire('LocalNotifications.localNotificationActionPerformed', { actionId: 'tap', notification: {} })); await p.waitForFunction(() => document.querySelector('#sheet').classList.contains('on'), null, { timeout: 25000 }); ok(N + 'Antippen öffnet die Liste', true);
    await p.evaluate(() => closeSheet()); await p.waitForTimeout(500);
    // Dateien
    await p.waitForFunction(() => !!downloads); await p.evaluate(() => quotePdf(S.quotes[0])); await p.waitForFunction(() => Object.keys(window.__h.files).length === 1);
    const [n, v] = await H(p, () => Object.entries(window.__h.files)[0]); ok(N + 'PDF im Teilen-Menü', /^teilen\/.*\.pdf$/.test(n) && v.startsWith('%PDF') && v.trimEnd().endsWith('%%EOF') && (await calls(p, 'Share', 'share'))[0].files[0].startsWith('file:///cache/teilen/'), n);
    ok(N + 'große Datei in Stücken unverändert', await p.evaluate(async () => { const u = new Uint8Array(4e6).map((_, i) => (i * 31) % 251); await saveBlob(new Blob([u]), 'gross.zip'); const s = window.__h.files['teilen/gross.zip']; return s.length === u.length && u.every((x, i) => s.charCodeAt(i) === x); }));
    await p.evaluate(() => { window.__h.teilen = 'nein'; return saveBlob(new Blob(['x']), 'x.txt'); }); await p.waitForFunction(() => /Nicht gespeichert/.test(document.body.textContent)); ok(N + 'Teilen abgebrochen: ehrlich gemeldet', true);
    // Sprache
    const d = await p.evaluate(async () => { const D = await claude.use('dictation'), o = []; D.onFinal(x => o.push(['f', x.text])); D.onPartial(x => o.push(['p', x.text])); D.onState(x => o.push([x.state, x.reason])); const H = window.__h, w = ms => new Promise(r => setTimeout(r, ms));
      await D.start(); const an = D.active(); H.fire('SpeechRecognition.partialResults', { matches: ['neuer'] }); await w(300); H.fire('SpeechRecognition.partialResults', { matches: ['neuer Termin'] }); setTimeout(() => H.fire('SpeechRecognition.partialResults', { matches: ['Neuer Termin.'] }), 1750); await w(2600);
      const o1 = o.splice(0), aus = D.active(); await D.start(); H.hoert = false; await w(2400); return { an, aus, o1, tot: D.active(), o2: o }; });
    ok(N + 'Diktat: Pause beendet, bester Text einmal', d.an && !d.aus && d.o1.filter(x => x[0] === 'f').length === 1 && d.o1.find(x => x[0] === 'f')[1] === 'Neuer Termin.' && d.o1.at(-1)[0] === 'idle', d.o1); ok(N + 'Diktat hängt nicht, wenn das Handy abbricht', !d.tot && d.o2.at(-1)[0] === 'idle', d.o2);
    if (!ios) ok(N + 'Vorlesen über das Handy', await p.evaluate(async () => { const X = await claude.use('tts'), o = []; X.onState(s => o.push(s.state)); await X.speak('**Hallo**', { voice: 'de1' }); await new Promise(r => setTimeout(r, 600)); return o.join() === 'playing,idle' && !X.active() && KONTOR_CLOUD.voices().length === 2; }) && (await calls(p, 'TextToSpeech', 'speak'))[0].text === 'Hallo' && (await calls(p, 'TextToSpeech', 'speak'))[0].voice === 0);
    // Konto: nichts zu kaufen, Sperre
    await p.evaluate(() => show('set')); await p.waitForSelector('#k-sp'); const k = await p.textContent('#mh-konto'); ok(N + 'Konto ohne Preise und Kauf', !/€|wählen|Zahlungsart|Als App|Basis|Pro\b/.test(k) && /Konto löschen/.test(k) && new RegExp(ios ? 'Mit Face ID sperren' : 'Mit Fingerabdruck sperren').test(k), k);
    await p.evaluate(() => document.querySelector('#k-sp').scrollIntoView({ block: 'center' })); await shot(p, 'n-konto' + ios);
    await p.click('#k-sp'); await p.waitForFunction(() => localStorage.kontor_sperre === '1'); await p.evaluate(() => { localStorage.__bio = 'nein'; }); await p.reload(); await p.waitForSelector('.nzu'); await p.waitForTimeout(1500);
    ok(N + 'gesperrt: nichts zu sehen', await p.evaluate(() => [...document.body.children].filter(x => !x.matches('.nzu,script,style')).every(x => getComputedStyle(x).visibility === 'hidden')) && await p.isVisible('.nzu button')); await shot(p, 'n-sperre' + ios);
    await H(p, () => { window.__h.bio = localStorage.__bio = 'ok'; }); await p.click('.nzu button'); await p.waitForSelector('.nzu', { state: 'detached' }); ok(N + 'entsperrt', await p.isVisible('.tabs'));
    await H(p, () => { const H = window.__h, now = Date.now; H.bio = 'nein'; H.fire('App.appStateChange', { isActive: false }); Date.now = () => now() + 3e4; H.fire('App.appStateChange', { isActive: true }); window.__kurz = !!document.querySelector('.nzu'); Date.now = now; H.fire('App.appStateChange', { isActive: false }); Date.now = () => now() + 7e4; H.fire('App.appStateChange', { isActive: true }); Date.now = now; });
    ok(N + 'kurz weg: offen, länger weg: gesperrt', !await H(p, () => window.__kurz) && await p.isVisible('.nzu')); await H(p, () => { window.__h.bio = 'ok'; }); await p.waitForTimeout(200); await p.click('.nzu button'); await p.waitForSelector('.nzu', { state: 'detached' });
    if (!ios) { // Zurück-Taste
      const z = async () => { await H(p, () => window.__h.fire('App.backButton', { canGoBack: true })); await p.waitForTimeout(450); return p.evaluate(() => [document.querySelector('#sheet').classList.contains('on'), view, VA.open, window.__h.log.filter(x => x[1] === 'minimizeApp').length].join()); };
      await p.evaluate(() => { show('mod'); }); await p.evaluate(() => globalSearch()); await p.waitForTimeout(500); const r = [await z(), await z(), await z()]; await p.evaluate(() => vaOpen()); await p.waitForTimeout(500); r.push(await z()); ok('Zurück-Taste: Fenster, Startseite, Hintergrund, Kora', r.join(' ') === 'false,mod,false,0 false,start,false,0 false,start,false,1 false,start,false,1', r);
    } else {
      await p.evaluate(() => show('start')); await p.waitForTimeout(500); await shot(p, 'n-home'); ok('iPhone: Kopfzeile unter der Uhr', await p.evaluate(() => [...document.querySelectorAll('.top button')].filter(x => x.offsetParent).every(x => x.getBoundingClientRect().top >= 59)));
    }
    ok(N + 'Tippgefühl und Leiste', (await calls(p, 'SystemBars', 'setStyle')).length > 0 && await p.evaluate(async () => { buzz(); await new Promise(r => setTimeout(r, 200)); return window.__h.log.some(x => x[0] === 'Haptics'); }), (await p.evaluate(() => [...new Set(window.__h.log.map(x => x.slice(0, 2).join('.')))])));
    const U = (await E.db.query('select id from auth.users where email=$1', [mail])).rows[0].id; await E.db.query(`update accounts set access_until=now()-interval '1 day' where user_id=$1`, [U]); await p.reload(); await p.waitForSelector('.kg'); const s = await p.textContent('.kg'); ok(N + 'abgelaufen: kein Verkauf in der App', /kein Abo abschließen/.test(s) && !/€|wählen|Tarif/.test(s) && /Abmelden/.test(s), s); await shot(p, 'n-ende' + ios);
    await E.db.query(`update accounts set access_until=now()+interval '9 day' where user_id=$1`, [U]); await p.reload(); await p.waitForFunction(() => { try { return loaded; } catch { return false; } }); await p.evaluate(() => show('set')); await p.waitForSelector('#mh-konto [data-k=out]'); await p.evaluate(() => mtPush(0)); await p.waitForTimeout(500);
    await p.click('#mh-konto [data-k=out]'); await p.waitForSelector('#kg-m'); ok(N + 'Abmelden: Mitteilungen und Sperre aus', await p.evaluate(() => !localStorage.kontor_sperre && !localStorage.kontor_push));
  }
});
