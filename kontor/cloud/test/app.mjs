// Die ganze Kaufversion im Browser: registrieren, zwei Geräte, Kunde bucht, Kora, Sperre, Abmelden.
import { start } from './browser.mjs';
const T = await start(5699), { E, URL0, ok, dev, login, saved, shot } = T;
const PW = 'ein langer satz 1';
T.run(async () => {
  const p = await dev(); await p.goto(URL0); await p.waitForSelector('.kg'); await shot(p, 'login');
  await p.fill('#kg-m', 'a@x.de'); await p.fill('#kg-p', 'falsch falsch'); await p.click('.kg [type=submit]'); await p.waitForFunction(() => document.querySelector('.kg-e').textContent); ok('falsches Passwort verständlich gemeldet', /stimmt nicht/.test(await p.textContent('.kg-e')));
  await p.click('[data-m=neukonto]'); await p.fill('#kg-m', 'a@x.de'); await p.fill('#kg-p', PW); await p.click('.kg [type=submit]'); ok('AGB müssen bestätigt werden', /AGB/.test(await p.textContent('.kg-e'))); await shot(p, 'neu');
  await p.check('#kg-ok'); await p.click('.kg [type=submit]'); await p.waitForSelector('.kg', { state: 'detached' });
  await p.click('[data-ty="beauty"]'); await p.fill('#ob-n', 'Studio Test'); await p.click('#ob-go'); await saved(p); ok('Konto angelegt, Betrieb gespeichert', true);
  await p.evaluate(() => { closeSheet(); const r = vaRun([{ typ: 'kunde', name: 'Gerät Eins' }]); persist(); render(); }); await saved(p);
  const p2 = await dev(); await login(p2, 'a@x.de', PW);
  ok('zweites Gerät hat alle Daten', await p2.evaluate(() => S.f.name === 'Studio Test' && S.customers.some(c => c.n === 'Gerät Eins')));
  await Promise.all([p, p2].map((x, i) => x.evaluate(i => { lastInput = 0; S.todos.push({ id: 'gleich' + i, t: 'Gleichzeitig ' + i, due: '', prio: 'mittel', done: false }); persist(); clearTimeout(rT); return cloudSave() }, i)));
  const both = () => S.todos.filter(t => /^gleich/.test(t.id)).length === 2;
  await Promise.all([p.waitForFunction(both, null, { timeout: 15000 }), p2.waitForFunction(both, null, { timeout: 15000 })]); ok('im selben Moment gespeichert: nichts geht verloren', true);

  // Kunde bucht ohne Konto
  const biz = await p.evaluate(() => { S.onl = { on: true, lead: 0, days: 30 }; S.hours = { days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '18:00' }; persist(); pushPub(ROOT.activeId); startOnline(); return ROOT.activeId }); await saved(p);
  const k = await dev(); await k.waitForTimeout(600); await k.goto(URL0 + '#buchen-' + biz); await k.waitForSelector('[data-bsvc]'); ok('Buchungsseite ohne Anmeldung offen', !(await k.$('.kg')));
  await k.click('[data-bsvc]'); await k.click('[data-bday]:not([disabled])'); await k.click('[data-btime]'); await k.fill('#bq-n', 'Lena Kunde'); await k.fill('#bq-t', '0170 1234567'); await k.click('[data-bact=send]'); await k.waitForFunction(() => /gesendet/.test(document.querySelector('#book').textContent)); await shot(k, 'buchung');
  await p.waitForFunction(() => pendingFor(ROOT.activeId).length === 1, null, { timeout: 15000 }); ok('Anfrage kommt beim Betrieb an', true);
  await p.evaluate(() => { closeSheet(); show('start'); reqDetail(pendingFor(ROOT.activeId)[0].id) }); await p.waitForTimeout(300);
  await p.evaluate(() => { const x = [...document.querySelectorAll('#sheet button')].find(z => /annehmen|bestätigen|zusagen/i.test(z.textContent)); if (!x) throw Error('Knopf fehlt: ' + document.querySelector('#sheet').textContent.slice(-200)); x.click() }); await p.waitForTimeout(700);
  await k.click('[data-bact=refresh]'); await k.waitForFunction(() => /Bestätigt/.test(document.querySelector('#book').textContent)); ok('Kunde sieht die Bestätigung', true); await saved(p);

  // Kora
  E.ai.reply = JSON.stringify({ antwort: 'Ist notiert.', aktionen: [{ typ: 'aufgabe', text: 'Farbe bestellen', faellig: '', prio: 'hoch' }], sprache: 'de' });
  await p.evaluate(() => { closeSheet(); vaOpen(); }); await p.waitForTimeout(300); await p.evaluate(() => vaSend('Schreib mir bitte auf, dass ich neue Farbe bestellen muss')); await p.waitForFunction(() => S.todos.some(t => t.t === 'Farbe bestellen')); ok('Kora erledigt Aufgaben', /notiert/.test(await p.textContent('#va-log')));
  await E.db.exec('update kora_usage set calls=40'); await p.evaluate(() => vaSend('Erzähl mir etwas über gutes Marketing im Winter')); await p.waitForFunction(() => /aufgebraucht/.test(document.querySelector('#va-log').textContent)); ok('Limit verständlich erklärt', true); await p.evaluate(() => vaClose());

  // Belege
  const r = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 40; const bl = await new Promise(z => c.toBlob(z, 'image/jpeg')); const x = await fileKeep(bl, 'image/jpeg', 'b.jpg'); window.__b = x.e; return { id: x.e.id, back: (await belBlob(x.e) || {}).size === bl.size } }); ok('Beleg hoch- und wieder heruntergeladen', r.id && r.back, r);

  // Konto & Abo
  await p.evaluate(() => show('mehr')); await p.waitForFunction(() => /Testphase/.test((document.querySelector('#mh-konto') || {}).textContent || '')); await p.evaluate(() => document.querySelector('#mh-konto').scrollIntoView()); await p.waitForTimeout(700); await shot(p, 'konto'); ok('Tarifkarten gestaltet', await p.evaluate(() => getComputedStyle(document.querySelector('.kp-plans')).display === 'grid'));
  ok('Konto zeigt Testphase, Kora-Stand und Tarife', /noch 0 von 40/.test(await p.textContent('#mh-konto')) && (await p.$$('[data-kplan]')).length === 2, await p.textContent('#mh-konto'));
  await saved(p); await Promise.all([p.waitForRequest(q => /abo=ok/.test(q.url())), p.click('[data-kplan=pro]')]); await p.waitForFunction(() => { try { return loaded && !location.search } catch (e) { return false } }); ok('Tarif wählen öffnet die Bezahlseite', E.stripe.calls.some(x => x.p === '/v1/checkout/sessions'));
  E.sub('sub_1'); await E.hook('sub_1'); await p.goto(URL0); await p.waitForFunction(() => { try { return loaded } catch (e) { return false } }); await p.evaluate(() => show('mehr')); await p.waitForFunction(() => /Pro/.test((document.querySelector('#mh-konto') || {}).textContent || '') && document.querySelector('[data-k=portal]')); ok('nach der Zahlung ist Pro aktiv', true); await shot(p, 'pro');

  // offline weiterarbeiten
  E.offline = true; await p.evaluate(() => { S.todos.push({ id: 'off1', t: 'Offline', due: '', prio: 'mittel', done: false }); persist() }); await p.waitForFunction(() => CLOUD.st === 'err', null, { timeout: 15000 }); E.offline = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await saved(p); ok('offline geändert, später gespeichert', true);

  // Sperre
  await E.db.exec(`update accounts set access_until=now()-interval '1 hour',status='canceled'`); const q = await dev(); await q.goto(URL0); await q.fill('#kg-m', 'a@x.de'); await q.fill('#kg-p', PW); await q.click('.kg [type=submit]'); await q.waitForSelector('[data-k=exp]'); await shot(q, 'sperre');
  await q.waitForFunction(() => { try { return loaded } catch (e) { return false } }); const [dl] = await Promise.all([q.waitForEvent('download'), q.click('[data-k=exp]')]); ok('gesperrt: Daten lassen sich trotzdem speichern', !!dl.suggestedFilename(), 0);
  await E.db.exec(`update accounts set access_until=now()+interval '9 days',status='active'`);

  // Abmelden: nächster Nutzer am selben Gerät sieht nichts
  await p.evaluate(() => show('mehr')); await p.waitForSelector('#mh-konto [data-k=out]'); await p.click('#mh-konto [data-k=out]'); await p.waitForSelector('#kg-m'); ok('Abmelden löscht die Daten vom Gerät', await p.evaluate(() => !localStorage.getItem('kontor_multi_v2') || !/Studio Test/.test(localStorage.getItem('kontor_multi_v2'))));
  await p.click('[data-m=neukonto]'); await p.fill('#kg-m', 'b@x.de'); await p.fill('#kg-p', PW); await p.check('#kg-ok'); await p.click('.kg [type=submit]'); await p.waitForSelector('.kg', { state: 'detached' }); await p.waitForFunction(() => { try { return loaded } catch (e) { return false } }); ok('neues Konto am selben Gerät ist leer', await p.evaluate(() => !S.type && !/Studio/.test(JSON.stringify(ROOT))));
  // Sitzung abgelaufen, anderes Konto meldet sich an
  await p2.evaluate(() => { localStorage.removeItem('kontor_auth') }); await login(p2, 'b@x.de', PW); ok('Kontowechsel ohne Abmelden mischt nichts', await p2.evaluate(() => !/Studio Test/.test(JSON.stringify(ROOT))) && (await E.db.query(`select count(distinct user_id) n from docs where data::text like '%Studio Test%'`)).rows[0].n == 1);
});
