// Anmelden mit Code, Google, Passwort; Wechsel zur Mail-App; Schranke; Konto löschen.
import { start } from './browser.mjs';
const T = await start(5799), { E, URL0, ok, dev, login, mail, ready, saved, shot } = T;
const M = 'm@x.de', PW = 'ein langer satz 1', err = p => p.textContent('.kg-e'), hasErr = p => p.waitForFunction(() => (document.querySelector('.kg-e') || {}).textContent);
const open = ready;
T.run(async () => {
  const c = await dev(); await c.goto(URL0); await c.waitForSelector('#kg-m'); await c.waitForTimeout(300); await shot(c, 'start'); await mail(c, 'M@x.de '); await shot(c, 'code');
  ok('Code ging an die richtige Adresse', E.mails.length === 1 && E.mails[0] === M && /m@x\.de/.test(await c.textContent('.kg')), E.mails);
  const falsch = E.codes[M] === '111111' ? '222222' : '111111'; await c.fill('#kg-c', falsch); await hasErr(c); ok('falscher Code verständlich gemeldet, Feld wieder leer', /Code stimmt nicht/.test(await err(c)) && !(await c.inputValue('#kg-c')));
  await c.reload(); await c.waitForSelector('#kg-c'); ok('nach dem Wechsel zur Mail-App ist die Code-Eingabe noch da', true);
  ok('neuer Code erst nach einer Minute', await c.isDisabled('#kg-re'));
  await c.click('[data-m=start]'); await mail(c, M); ok('zurück und dieselbe Adresse: der verschickte Code gilt weiter', E.mails.length === 1);
  await c.click('[data-m=start]'); await c.reload(); await c.waitForSelector('#kg-m'); ok('zurückgegangen: Start bleibt offen', true); await mail(c, M);
  await c.evaluate(() => localStorage.setItem('kontor_code', JSON.stringify({ m: 'm@x.de', t: Date.now() - 7e4 }))); await c.waitForFunction(() => !document.querySelector('#kg-re').disabled); await c.click('#kg-re'); await c.waitForFunction(() => document.querySelector('#kg-re').disabled && / s$/.test(document.querySelector('#kg-re').textContent)); ok('neuen Code anfordern', E.mails.length === 2, E.mails);
  const code = E.codes[M]; await c.fill('#kg-c', code.slice(0, 3) + ' ' + code.slice(3)); await open(c); ok('Code mit Leerzeichen eingefügt: ohne weiteren Tipp drin', true);
  await c.click('[data-ty="handwerk"]'); await c.fill('#ob-n', 'Mailtest'); await c.click('#ob-go'); await saved(c);

  const g = await dev(); await g.goto(URL0); await g.click('[data-o=google]'); await open(g); ok('mit Google: neues, leeres Konto', await g.evaluate(() => !S.type) && !/access_token/.test(g.url()), g.url());
  await g.waitForTimeout(1500); ok('Zustimmung auch bei Google gespeichert', (E.meta['google@x.de'] || {}).agb === 'test', E.meta);
  const ap = await dev(); await ap.goto(URL0); await ap.waitForSelector('[data-o=apple]'); await shot(ap, 'apple'); await ap.click('[data-o=apple]'); await open(ap); ok('mit Apple: neues, leeres Konto', await ap.evaluate(() => !S.type) && (await E.db.query(`select 1 from auth.users where email='apple@x.de'`)).rows.length === 1);
  E.oauthFail = true; const g2 = await dev(); await g2.goto(URL0); await g2.click('[data-o=google]'); await hasErr(g2); ok('Google abgebrochen: erklärt', /nicht geklappt/.test(await err(g2)));
  E.mailLimit = true; await g2.fill('#kg-m', 'z@x.de'); await g2.click('.kg [type=submit]'); await g2.waitForFunction(() => /Minute/.test(document.querySelector('.kg-e').textContent)); ok('zu viele Codes: erklärt', true); E.mailLimit = false;

  const n = await dev(); await login(n, M); await n.waitForFunction(() => S.f.name === 'Mailtest'); ok('zweites Gerät: gleiche E-Mail, gleiches Konto', true);
  await n.evaluate(() => { closeSheet(); show('mehr') }); await n.waitForSelector('#mh-konto [data-k=pw]'); await n.click('#mh-konto [data-k=pw]'); await n.fill('#kg-p', 'kurz'); await n.click('.kg [type=submit]'); ok('zu kurzes Passwort abgelehnt', /10 Zeichen/.test(await err(n)));
  await n.fill('#kg-p', PW); await n.click('.kg [type=submit]'); await n.waitForSelector('.kg', { state: 'detached' }); ok('Passwort festgelegt', true);
  const d = await dev(); await d.goto(URL0); await d.click('[data-m=pw]'); await d.fill('#kg-m', M); await d.fill('#kg-p', 'falsch falsch'); await d.click('.kg [type=submit]'); await hasErr(d); ok('falsches Passwort: Hinweis auf Code', /Code/.test(await err(d))); await shot(d, 'passwort');
  await d.fill('#kg-p', PW); await d.click('.kg [type=submit]'); await open(d); ok('Anmelden mit Passwort', true);
  await d.evaluate(() => localStorage.removeItem('kontor_auth')); await d.reload(); await d.waitForSelector('#kg-m'); ok('bekanntes Gerät: E-Mail steht schon da', /zurück/.test(await d.textContent('.kg')) && await d.inputValue('#kg-m') === M); await login(d, M); await d.evaluate(() => { closeSheet(); show('mehr') });

  await E.db.exec(`update accounts set access_until=now()-interval '1 minute'`); await n.waitForSelector('.kp-plans', { timeout: 15000 }); await d.waitForSelector('.kg', { timeout: 15000 }); ok('Zugang läuft ab, während die App offen ist: Schranke erscheint', true);
  await E.db.exec(`update accounts set access_until=now()+interval '30 days',status='active'`); await open(n); await open(d); ok('nach der Zahlung geht es von selbst weiter', await n.evaluate(() => S.f.name === 'Mailtest'));
  await d.evaluate(() => { closeSheet(); show('mehr') }); await d.waitForSelector('#mh-konto [data-k=del]');
  await d.click('#mh-konto [data-k=del]'); await d.fill('#kg-x', 'ja'); await d.click('.kg [type=submit]'); ok('Löschen braucht das Wort LÖSCHEN', /LÖSCHEN/.test(await err(d)) && (await E.db.query('select 1 from auth.users')).rows.length === 3); await shot(d, 'loeschen');
  await d.fill('#kg-x', 'löschen'); await d.click('.kg [type=submit]'); await d.waitForSelector('#kg-m'); ok('Konto gelöscht, Gerät leer', !(await E.db.query(`select 1 from auth.users where email='m@x.de'`)).rows.length && await d.evaluate(() => !/Mailtest/.test(JSON.stringify(localStorage))));
  await n.waitForSelector('#kg-m', { timeout: 15000 }); ok('anderes Gerät wird von selbst abgemeldet und geleert', await n.evaluate(() => !/Mailtest/.test(JSON.stringify(localStorage))));
});
