// E-Mail bestätigen, Passwort vergessen, abgelaufener Link, falsches Bestätigungswort beim Löschen, Konto löschen.
import { start } from './browser.mjs';
const T = await start(5799), { E, URL0, ok, dev, login, saved, shot } = T;
const M = 'm@x.de', PW = 'ein langer satz 1', PW2 = 'ein neuer satz 22', err = p => p.textContent('.kg-e');
const open = p => p.waitForFunction(() => { try { return loaded && !document.querySelector('.kg') } catch (e) { return false } });
T.run(async () => {
  E.confirm = true; const p = await dev(); await p.goto(URL0); await p.click('[data-m=neukonto]'); await p.fill('#kg-m', M); await p.fill('#kg-p', PW); await p.check('#kg-ok'); await p.click('.kg [type=submit]');
  await p.waitForFunction(() => /Postfach/.test(document.querySelector('.kg').textContent)); ok('Hinweis: E-Mail bestätigen', true);
  await p.click('[data-m=login]'); await p.fill('#kg-m', M); await p.fill('#kg-p', PW); await p.click('.kg [type=submit]'); await p.waitForFunction(() => document.querySelector('.kg-e').textContent); ok('unbestätigt: verständlich gemeldet', /bestätige/.test(await err(p)));
  const c = await dev(); await c.goto(URL0 + await E.link(M, 'signup')); await open(c); ok('Bestätigungslink öffnet die App', !/access_token/.test(c.url()), c.url());
  await c.click('[data-ty="handwerk"]'); await c.fill('#ob-n', 'Mailtest'); await c.click('#ob-go'); await saved(c);

  const v = await dev(); await v.goto(URL0); await v.click('[data-m=vergessen]'); await v.fill('#kg-m', M); await v.click('.kg [type=submit]'); await v.waitForFunction(() => /Postfach/.test(document.querySelector('.kg').textContent)); ok('Link angefordert', true);
  const n = await dev(); await n.goto(URL0 + await E.link(M, 'recovery')); await n.waitForFunction(() => /Neues Passwort/.test((document.querySelector('.kg') || {}).textContent || '')); await shot(n, 'neu-pw');
  await n.fill('#kg-p', 'kurz'); await n.click('.kg [type=submit]'); ok('zu kurzes Passwort abgelehnt', /10 Zeichen/.test(await err(n)));
  await n.fill('#kg-p', PW2); await n.click('.kg [type=submit]'); await open(n); await n.waitForFunction(() => S.f.name === 'Mailtest'); ok('neues Passwort gesetzt, App offen mit Daten', !/access_token/.test(n.url()), n.url());
  const x = await dev(); await x.goto(URL0); await x.fill('#kg-m', M); await x.fill('#kg-p', PW); await x.click('.kg [type=submit]'); await x.waitForFunction(() => document.querySelector('.kg-e').textContent); ok('altes Passwort gilt nicht mehr', /stimmt nicht/.test(await err(x)));
  const d = await dev(); await d.goto(URL0 + '#error=access_denied&error_code=otp_expired&error_description=x'); await d.waitForSelector('.kg-e'); ok('abgelaufener Link erklärt', /abgelaufen/.test(await err(d))); await login(d, M, PW2);

  await E.db.exec(`update accounts set access_until=now()-interval '1 minute'`); await n.waitForSelector('.kp-plans', { timeout: 15000 }); await d.waitForSelector('.kg', { timeout: 15000 }); ok('Zugang läuft ab, während die App offen ist: Schranke erscheint', true);
  await E.db.exec(`update accounts set access_until=now()+interval '30 days',status='active'`); await open(n); await open(d); ok('nach der Zahlung geht es von selbst weiter', await n.evaluate(() => S.f.name === 'Mailtest'));
  await d.evaluate(() => { closeSheet(); show('mehr') }); await d.waitForSelector('#mh-konto [data-k=pw]'); await d.click('#mh-konto [data-k=pw]'); await d.fill('#kg-p', PW + PW); await d.click('.kg [type=submit]'); await d.waitForSelector('.kg', { state: 'detached' }); ok('Passwort in der App ändern', true);
  await d.click('#mh-konto [data-k=del]'); await d.fill('#kg-x', 'ja'); await d.click('.kg [type=submit]'); ok('Löschen braucht das Wort LÖSCHEN', /LÖSCHEN/.test(await err(d)) && (await E.db.query('select 1 from auth.users')).rows.length === 1); await shot(d, 'loeschen');
  await d.fill('#kg-x', 'löschen'); await d.click('.kg [type=submit]'); await d.waitForSelector('#kg-m'); ok('Konto gelöscht, Gerät leer', !(await E.db.query('select 1 from auth.users')).rows.length && await d.evaluate(() => !/Mailtest/.test(JSON.stringify(localStorage))));
  await n.waitForSelector('#kg-m', { timeout: 15000 }); ok('anderes Gerät wird von selbst abgemeldet und geleert', await n.evaluate(() => !/Mailtest/.test(JSON.stringify(localStorage))));
});
