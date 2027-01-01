// Mitteilungen: Zugriffsregeln, genau einmal verschicken, Verschlüsselung (mit dem Beispiel aus RFC 8291), Ein- und Ausschalten in der App.
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './browser.mjs';
const T = await start(6079), { E, ok, dev, login, saved, URL0 } = T, u = s => Buffer.from(s, 'base64url');
const open = (b, ec, auth) => { // so entschlüsselt das Gerät
  const salt = b.subarray(0, 16), n = b[20], from = b.subarray(21, 21 + n), ikm = hkdfSync('sha256', ec.computeSecret(from), auth, Buffer.concat([Buffer.from('WebPush: info\0'), ec.getPublicKey(), from]), 32);
  const k = Buffer.from(hkdfSync('sha256', Buffer.from(ikm), salt, 'Content-Encoding: aes128gcm\0', 16)), iv = Buffer.from(hkdfSync('sha256', Buffer.from(ikm), salt, 'Content-Encoding: nonce\0', 12)), c = b.subarray(21 + n), d = createDecipheriv('aes-128-gcm', k, iv);
  d.setAuthTag(c.subarray(-16)); const t = Buffer.concat([d.update(c.subarray(0, -16)), d.final()]); return t.subarray(0, t.lastIndexOf(2)).toString();
};
const device = h => { const ec = createECDH('prime256v1'); ec.generateKeys(); return { ec, auth: Buffer.alloc(16, h), ep: 'https://web.push.apple.com/' + h, p: ec.getPublicKey('base64url'), a: Buffer.alloc(16, h).toString('base64url') }; };
const code = async f => { try { await f(); return ''; } catch (e) { return e.message; } };
T.run(async () => {
  { const ec = createECDH('prime256v1'); ec.setPrivateKey(u('q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94'));
    ok('Beispiel aus RFC 8291 lesbar', open(u('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'), ec, u('BTBZMqHH6r4Tts7J_aSIgg')) === 'When I grow up, I want to be a watermelon'); }
  const db = E.db, A = await db.newUser('pa@x.de'), B = await db.newUser('pb@x.de'), a = (s, p) => db.as('authenticated', A, s, p), b = (s, p) => db.as('authenticated', B, s, p);
  const at = m => new Date(Date.now() + m * 6e4).toISOString(), set = (who, L, rq = []) => who('select push_set($1,$2)', [JSON.stringify(L), JSON.stringify(rq)]), plan = async (x = A) => (await db.query('select * from push_plan where user_id=$1 order by id', [x])).rows;
  const X = device('1'), Y = device('2'), on = (who, d) => who('select push_on($1,$2,$3)', [d.ep, d.p, d.a]);
  const send = async (k = 'pk_test') => { const r = await fetch('http://127.0.0.1:6079/functions/v1/push', { method: 'POST', headers: { 'x-push-key': k, 'content-type': 'application/json' }, body: '{}' }); return { s: r.status, ...(await r.json()) }; };
  for (const t of ['push_subs', 'push_plan']) { ok(t + ' nicht direkt lesbar', /denied/.test(await code(() => a('select * from ' + t)))); ok(t + ' ohne Anmeldung gesperrt', /denied/.test(await code(() => db.as('anon', null, 'select * from ' + t)))); }
  ok('Verschicken nur für den Server', /denied/.test(await code(() => a('select * from push_take()'))));
  for (const e of ['http://web.push.apple.com/x', 'https://evil.example/x', 'https://push.apple.com.evil.example/x', 'https://evilpush.apple.com/x', 'https://127.0.0.1/push.apple.com/']) ok('fremde Adresse abgelehnt: ' + e, /invalid/.test(await code(() => on(a, { ...X, ep: e }))));
  await set(a, [{ id: 'x', at: at(1), t: 'x' }]); ok('ohne Gerät kein Plan', !(await plan()).length);
  await on(a, X); await on(b, Y);
  await set(a, [{ id: 'alt', at: at(-1), t: 'Termin in 30 Minuten', d: '14:00 Uhr, Wäsche' }, { id: 'spaeter', at: at(60), t: 'Später' }]); await set(b, [{ id: 'alt', at: at(60), t: 'B' }]);
  ok('falscher Schlüssel abgelehnt', (await send('falsch')).s === 401 && (await send('')).s === 401 && !E.push.got.length);
  const two = await Promise.all([send(), send()]); ok('zweimal gleichzeitig: trotzdem nur einmal', two[0].sent + two[1].sent === 1 && E.push.got.length === 1, two);
  const g = E.push.got[0], m = JSON.parse(open(g.body, X.ec, X.auth)); ok('Gerät kann den Text lesen', m.t === 'Termin in 30 Minuten' && m.d === '14:00 Uhr, Wäsche' && !g.body.includes('Termin') && g.h['content-encoding'] === 'aes128gcm' && g.h.ttl === '3600', m);
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(g.h.authorization), [h, c, s] = jwt.split('.'), V = JSON.parse(E.vapid), pub = Buffer.concat([Buffer.from([4]), u(V.x), u(V.y)]).toString('base64url');
  ok('Unterschrift stimmt', k === pub && verify('sha256', Buffer.from(h + '.' + c), { key: createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: V.x, y: V.y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, u(s)) && JSON.parse(u(c)).aud === 'https://web.push.apple.com', JSON.parse(u(c)));
  await set(a, [{ id: 'alt', at: (await plan()).find(x => x.id === 'alt').at, t: 'neu' }]); ok('Verschicktes kommt nicht wieder, Gestrichenes ist weg', (await send()).sent === 0 && (await plan()).length === 1);
  await set(a, [{ id: 'alt', at: at(0), t: 'verschoben' }]); ok('verschobener Termin kommt neu', (await send()).sent === 1);
  await db.query(`insert into push_plan(user_id,id,at,t) values($1,'zuspaet',now()-interval '2 hours','x')`, [A]); ok('zu spät: nicht mehr schicken', (await send()).sent === 0);
  await set(a, [{ id: 'gleich', at: at(0), t: 'x' }]); await set(a, []); ok('gerade Fälliges geht beim Ändern nicht verloren', (await send()).sent === 1);
  ok('kaputter Plan abgelehnt', /invalid/.test(await code(() => set(a, { a: 1 }))) && /invalid/.test(await code(() => set(a, Array.from({ length: 301 }, (_, i) => ({ id: 'n' + i, at: at(5), t: 'x' }))))) && !!await code(() => set(a, [{ id: 'bö se', at: at(5), t: 'x' }])));
  // Online-Anfrage
  await a(`insert into pub(biz_id,user_id,data) values('bizpush',$1,'{"off":false}')`, [A]); const book = id => db.as('anon', null, 'select book_send($1,$2)', ['t'.repeat(48), JSON.stringify({ id, biz: 'bizpush', date: '2027-03-05', time: '10:00', name: 'Geheim', status: 'neu' })]);
  await book('rr01'); ok('Anfragen abgeschaltet: keine Mitteilung', (await send()).sent === 0);
  await set(a, [], ['bizpush']); await book('rr02'); E.push.got = []; await send(); const q = E.push.got[0] && JSON.parse(open(E.push.got[0].body, X.ec, X.auth)); ok('neue Anfrage sofort, ohne Namen', q && q.t === 'Neue Online-Anfrage' && q.d === '05.03., 10:00 Uhr', q);
  await set(a, [], ['bizpush']); ok('neuer Plan vergisst gemeldete Anfragen nicht', (await plan()).some(x => x.id === 'rq_rr02'));
  // Fehler beim Push-Dienst
  E.push.mode['/1'] = [503]; await set(a, [{ id: 'f1', at: at(0), t: 'x' }]); ok('kurze Störung: zweiter Versuch', (await send()).sent === 1);
  E.push.mode['/1'] = [503, 503]; await set(a, [{ id: 'f4', at: at(0), t: 'x' }]); { const r1 = await send(), r2 = await send(), r3 = await send(); ok('längere Störung: später noch einmal, dann genau einmal', r1.sent === 0 && r2.sent === 1 && r3.sent === 0, [r1, r2, r3]); }
  E.push.mode['/1'] = 410; await set(a, [{ id: 'f2', at: at(0), t: 'x' }]); const r = await send(); ok('Gerät abgemeldet: aufgeräumt', r.gone === 1 && !(await db.query('select 1 from push_subs where user_id=$1', [A])).rows.length, r); E.push.mode = {};
  await on(a, Y); ok('Gerät gehört nur dem letzten Konto', (await db.query('select user_id from push_subs where endpoint=$1', [Y.ep])).rows[0].user_id === A);
  await b('select push_off($1)', [Y.ep]); ok('fremdes Gerät nicht abmeldbar', (await db.query('select 1 from push_subs')).rows.length === 1);
  await set(a, [{ id: 'f3', at: at(0), t: 'x' }]); await db.query(`update accounts set access_until=now()-interval '1 day' where user_id=$1`, [A]); ok('Abo abgelaufen: nichts verschicken, nichts planen', (await send()).sent === 0 && /not_granted/.test(await code(() => set(a, []))));
  await db.query('delete from auth.users where id=$1', [A]); ok('Konto gelöscht: alles weg', !(await plan()).length && !(await db.query('select 1 from push_subs')).rows.length);

  // In der App. Chromium ohne Push-Dienst: Anmeldung beim Dienst nachgebaut, Service Worker und Server echt.
  const Z = device('9'), stub = ([ep, p, au, perm]) => { const N = class { static permission = perm; static requestPermission = async () => (window.__gefragt = 1, N.permission = window.__nein ? 'denied' : 'granted'); }; window.Notification = N;
    const S = () => localStorage.__sub ? { endpoint: ep, options: {}, toJSON: () => ({ endpoint: ep, keys: { p256dh: p, auth: au } }), unsubscribe: async () => { delete localStorage.__sub; return true; } } : null;
    PushManager.prototype.getSubscription = async () => S(); PushManager.prototype.subscribe = async o => { window.__key = o.applicationServerKey.length; localStorage.__sub = 1; return S(); }; };
  const p = await dev(); await p.addInitScript(stub, [Z.ep, Z.p, Z.a, 'default']); await p.goto(URL0); await p.evaluate(() => navigator.serviceWorker.register('sw.js')); await login(p, 'handy@x.de'); await p.click('[data-ty="detailing"]'); await p.fill('#ob-n', 'Muster'); await p.click('#ob-go'); await saved(p); await p.waitForTimeout(1500);
  const U = (await db.query(`select id from auth.users where email='handy@x.de'`)).rows[0].id, uiAn = async () => { await p.evaluate(() => mtSet()); await p.waitForSelector('#mt-pn'); };
  await p.evaluate(() => { const t = today(); S.bk.push({ id: 'neu1', date: addDays(t, 1), time: '10:00', k: 'Geheime Kundin', tel: '0170', it: [S.items[0].id], price: 50, status: 'offen' }); persist(); });
  await uiAn(); ok('Schalter aus, noch nicht gefragt', !await p.isChecked('#mt-pn') && !await p.evaluate(() => window.__gefragt)); await T.shot(p, 'push-aus');
  await p.evaluate(() => { window.__nein = 1; }); await p.click('#mt-pn'); await p.waitForFunction(() => /gesperrt/.test(document.querySelector('#mt-ph').textContent)); ok('abgelehnt: Hinweis statt Schalter', !await p.$('#mt-pn'));
  await p.evaluate(() => { window.__nein = 0; Notification.permission = 'default'; }); await uiAn(); await p.click('#mt-pn'); await p.waitForFunction(() => /Auf diesem Gerät an/.test(document.querySelector('#mt-ph').textContent)); await T.shot(p, 'push-an');
  for (let i = 0; i < 40 && !(await plan(U)).length; i++) await p.waitForTimeout(150); const P = await plan(U);
  ok('eingeschaltet, Plan liegt auf dem Server', await p.evaluate(() => window.__key) === 65 && P.some(x => x.id.includes('neu1') && /^Termin in 30/.test(x.t)) && !JSON.stringify(P).includes('Geheime'), P);
  await p.evaluate(() => { S.bk.find(b => b.id === 'neu1').status = 'abgesagt'; persist(); mtPush(0); }); await p.waitForTimeout(900); ok('abgesagter Termin verschwindet aus dem Plan', !(await plan(U)).some(x => x.id.includes('neu1')));
  await p.click('#mt-pn'); await p.waitForFunction(() => /einschalten/.test(document.querySelector('#mt-ph').textContent)); ok('ausgeschaltet: Gerät abgemeldet', !(await db.query('select 1 from push_subs where user_id=$1', [U])).rows.length);
  await p.click('#mt-pn'); await p.waitForFunction(() => /Gerät an/.test(document.querySelector('#mt-ph').textContent)); await p.evaluate(() => { closeSheet(); S.tourDone = 1; persist(); }); await saved(p);
  await p.evaluate(() => { location.hash = '#mt'; }); await p.waitForFunction(() => document.querySelector('#sh-t').textContent === 'Mitteilungen' && !location.hash); ok('Antippen einer Mitteilung öffnet die Liste', true);
  await p.evaluate(() => show('set')); await p.waitForSelector('#mh-konto [data-k=out]'); await p.evaluate(() => { closeSheet(); document.querySelector('#mh-konto [data-k=out]').click(); }); await p.waitForSelector('#kg-m'); ok('abgemeldet: keine Mitteilungen mehr auf dieses Gerät', !(await db.query('select 1 from push_subs where user_id=$1', [U])).rows.length);
  const i = await dev({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' }); await i.addInitScript(() => { delete window.PushManager; }); await login(i, 'handy@x.de'); await i.evaluate(() => mtSet()); await i.waitForSelector('#mt-inst'); ok('iPhone im Browser: erst installieren', true);
  // Service Worker: zeigt an, was ankommt
  const sw = readFileSync(join(T.dist, 'sw.js'), 'utf8'), H = {}, out = []; new Function('addEventListener', 'registration', 'clients', 'caches', 'location', sw)((n, f) => { H[n] = f; }, { showNotification: (t, o) => out.push([t, o]) }, { matchAll: async () => [], openWindow: x => out.push(x) }, {}, {});
  H.push({ data: { json: () => m }, waitUntil() {} }); let w; H.notificationclick({ notification: { close() {} }, waitUntil: x => { w = x; } }); await w; ok('Service Worker zeigt Mitteilung und öffnet die App', out[0][0] === m.t && out[0][1].body === m.d && out[1] === './#mt', out);
});
