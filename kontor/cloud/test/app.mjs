// Die ganze Kaufversion im Browser: registrieren, zwei Geräte, Kunde bucht, Kora, Sperre, Abmelden.
import { readFileSync } from 'node:fs';
import { start } from './browser.mjs';
const T = await start(5699), { E, URL0, ok, dev, login, saved, shot } = T;
T.run(async () => {
  const p = await dev(); await p.goto(URL0); await p.waitForSelector('.kg'); await shot(p, 'login');
  await p.fill('#kg-m', 'keine mail'); await p.click('.kg [type=submit]'); ok('ungültige E-Mail gemeldet', /gültige E-Mail/.test(await p.textContent('.kg-e')));
  await login(p, 'a@x.de'); ok('Zustimmung zu den AGB gespeichert', E.meta['a@x.de'].agb === 'test', E.meta);
  await p.click('[data-ty="beauty"]'); await p.fill('#ob-n', 'Studio Test'); await p.click('#ob-go'); await saved(p); ok('Konto angelegt, Betrieb gespeichert', true);
  await p.evaluate(() => { closeSheet(); const r = vaRun([{ typ: 'kunde', name: 'Gerät Eins' }]); persist(); render(); }); await saved(p);
  const p2 = await dev(); await login(p2, 'a@x.de');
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

  // Farben des Betriebs: anderes Gerät und Buchungsseite ziehen mit
  const acc = x => x.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim());
  await p.evaluate(() => { closeSheet(); show('set'); document.querySelector('#st-th').click() }); await p.click('#th-g [data-th="2"]'); await p.click('#th-x'); await saved(p); const farbe = await acc(p);
  await p2.waitForFunction(b => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() === b, farbe, { timeout: 15000 }); ok('Farben auch auf dem zweiten Gerät', /^#/.test(farbe) && farbe !== '#1f4a9c', farbe);
  await p.waitForTimeout(2500); await k.reload(); await k.waitForSelector('[data-bsvc]'); ok('Buchungsseite in den Farben des Betriebs', await acc(k) === farbe, await acc(k));

  // Kora
  E.ai.reply = JSON.stringify({ antwort: 'Ist notiert.', aktionen: [{ typ: 'aufgabe', text: 'Farbe bestellen', faellig: '', prio: 'hoch' }], sprache: 'de' });
  await p.evaluate(() => { closeSheet(); vaOpen(); }); await p.waitForTimeout(300); await p.evaluate(() => vaSend('Schreib mir bitte auf, dass ich neue Farbe bestellen muss')); await p.waitForFunction(() => S.todos.some(t => t.t === 'Farbe bestellen')); ok('Kora erledigt Aufgaben', /notiert/.test(await p.textContent('#va-log')));
  await E.db.exec('update kora_usage set calls=40'); await p.evaluate(() => vaSend('Erzähl mir etwas über gutes Marketing im Winter')); await p.waitForFunction(() => /aufgebraucht/.test(document.querySelector('#va-log').textContent)); ok('Limit verständlich erklärt', true); await p.evaluate(() => vaClose());

  // Belege
  const r = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 40; const bl = await new Promise(z => c.toBlob(z, 'image/jpeg')); const x = await fileKeep(bl, 'image/jpeg', 'b.jpg'); window.__b = x.e; return { id: x.e.id, back: (await belBlob(x.e) || {}).size === bl.size } }); ok('Beleg hoch- und wieder heruntergeladen', r.id && r.back, r);

  // Rechtliches: Buchungsseite nennt den Anbieter, Kora ist als KI erkennbar
  await p.evaluate(() => { Object.assign(S.f, { inhaber: 'Ina Haber', strasse: 'Weg 5', ort: '50667 Köln', mail: 'studio@x.de' }); persist(); pushPub(ROOT.activeId) }); await saved(p); await p.waitForTimeout(800);
  await k.reload(); await k.waitForSelector('[data-bsvc]'); const foot = await k.evaluate(() => [...document.querySelectorAll('.bk-foot')].map(x => x.textContent).join(' ')); ok('Buchungsseite nennt Anbieter', /Anbieter: Studio Test, Ina Haber, Weg 5, 50667 Köln, studio@x\.de/.test(foot), foot);
  await k.evaluate(() => scrollTo(0, 1e6)); await shot(k, 'buchen-fuss'); const [ds] = await Promise.all([k.context().waitForEvent('page'), k.click('.bk-foot a[href^=datenschutz]')]); await ds.waitForLoadState(); ok('Datenschutz für Bucher öffnet sich', /Verantwortlich ist der Betrieb/.test(await ds.textContent('main'))); await shot(ds, 'ds-buchung'); await ds.close();
  await p.evaluate(() => { closeSheet(); vaOpen() }); await p.waitForTimeout(900); ok('Kora als KI gekennzeichnet', /Kora ist eine KI/.test(await p.textContent('#va-hint')) && await p.isVisible('#va-hint')); await shot(p, 'kora-ki'); await p.evaluate(() => vaClose());

  // Konto & Abo
  await p.evaluate(() => show('set')); await p.waitForFunction(() => /Testphase/.test((document.querySelector('#mh-konto') || {}).textContent || '')); await p.evaluate(() => document.querySelector('#mh-konto').scrollIntoView()); await p.waitForTimeout(700); await shot(p, 'konto'); ok('Tarifkarten gestaltet', await p.evaluate(() => getComputedStyle(document.querySelector('.kp-plans')).display === 'grid'));
  ok('Konto zeigt Testphase, Kora-Stand und Tarife', /Kora in der Testphase\s*noch 0 von 40/.test(await p.textContent('#mh-konto')) && (await p.$$('[data-kplan]')).length === 2, await p.textContent('#mh-konto'));
  await saved(p); await Promise.all([p.waitForRequest(q => /abo=ok/.test(q.url())), p.click('[data-kplan=pro]')]); await p.waitForFunction(() => { try { return loaded && !location.search } catch (e) { return false } }); ok('Tarif wählen öffnet die Bezahlseite', E.stripe.calls.some(x => x.p === '/v1/checkout/sessions'));
  E.sub('sub_1'); await E.hook('sub_1'); await p.goto(URL0); await p.waitForFunction(() => { try { return loaded } catch (e) { return false } }); await p.evaluate(() => show('set')); await p.waitForFunction(() => /Pro/.test((document.querySelector('#mh-konto') || {}).textContent || '') && document.querySelector('[data-k=portal]')); ok('nach der Zahlung ist Pro aktiv', true); await shot(p, 'pro');

  // offline weiterarbeiten
  E.offline = true; await p.evaluate(() => { S.todos.push({ id: 'off1', t: 'Offline', due: '', prio: 'mittel', done: false }); persist() }); await p.waitForFunction(() => CLOUD.st === 'err', null, { timeout: 15000 }); E.offline = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await saved(p); ok('offline geändert, später gespeichert', true);

  // Sperre
  await E.db.exec(`update accounts set access_until=now()-interval '1 hour',status='canceled'`); const q = await dev(); await login(q, 'a@x.de', false); await q.waitForSelector('[data-k=exp]'); await shot(q, 'sperre');
  await q.waitForFunction(() => { try { return loaded } catch (e) { return false } }); const [dl] = await Promise.all([q.waitForEvent('download'), q.click('[data-k=exp]')]); ok('gesperrt: Daten lassen sich trotzdem speichern', !!dl.suggestedFilename(), 0);
  const [zp] = await Promise.all([q.waitForEvent('download'), q.click('.kg [data-k=bel]')]); const zb = readFileSync(await zp.path()); ok('gesperrt: Belege als ZIP', /Velanto_Belege_.*\.zip/.test(zp.suggestedFilename()) && zb.readUInt32LE(0) === 0x04034b50 && zb.includes(Buffer.from('.jpg')), zp.suggestedFilename());
  await E.db.exec(`update accounts set access_until=now()+interval '9 days',status='active'`);

  // Abmelden: nächster Nutzer am selben Gerät sieht nichts
  await p.evaluate(() => show('set')); await p.waitForSelector('#mh-konto [data-k=out]'); await p.click('#mh-konto [data-k=out]'); await p.waitForSelector('#kg-m'); ok('Abmelden löscht die Daten vom Gerät', await p.evaluate(() => !localStorage.getItem('kontor_multi_v2') || !/Studio Test/.test(localStorage.getItem('kontor_multi_v2'))));
  await login(p, 'b@x.de'); ok('neues Konto am selben Gerät ist leer', await p.evaluate(() => !S.type && !/Studio/.test(JSON.stringify(ROOT))));
  // Sitzung abgelaufen, anderes Konto meldet sich an
  await p2.evaluate(() => { localStorage.removeItem('kontor_auth') }); await p2.goto(URL0); await login(p2, 'b@x.de'); ok('Kontowechsel ohne Abmelden mischt nichts', await p2.evaluate(() => !/Studio Test/.test(JSON.stringify(ROOT))) && (await E.db.query(`select count(distinct user_id) n from docs where data::text like '%Studio Test%'`)).rows[0].n == 1);
});
