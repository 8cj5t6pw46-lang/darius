// Backup mit Belegfotos aus der Cloud: speichern, in einem anderen Konto zurückholen, tägliche Kopien, Abmelden räumt auf.
import { readFileSync } from 'node:fs';
import { start } from './browser.mjs';
const T = await start(5759), { URL0, ok, dev, login, saved } = T;
T.run(async () => {
  const p = await dev(); await p.goto(URL0); await login(p, 'a@x.de');
  await p.click('[data-ty="handwerk"]'); ok('Einrichtung fragt nach der Umsatzsteuer', await p.evaluate(() => document.querySelector('#ob-u [data-ku="1"]').getAttribute('aria-checked') === 'true'));
  await p.fill('#ob-n', 'Backup Test'); await p.click('#ob-u [data-ku="0"]'); await p.click('#ob-go'); await saved(p); ok('mit Umsatzsteuer übernommen', await p.evaluate(() => S.f.klein === false));
  const g = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 40; const bl = await new Promise(z => c.toBlob(z, 'image/jpeg')); const x = await fileKeep(bl, 'image/jpeg', 'b.jpg'); S.exp.unshift({ id: 'bk1', date: today(), cat: 'Material', t: 'Schrauben', amt: 12, bel: [x.e] }); persist(); return { id: x.e.id, s: bl.size } }); await saved(p); ok('Beleg liegt in der Cloud', !!g.id, g);
  await p.evaluate(() => show('set')); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#st-exp')]), f = await d.path(), J = JSON.parse(readFileSync(f, 'utf8'));
  ok('Backup enthält das Foto', Object.keys(J.belege || {}).join() === 'c:' + g.id, Object.keys(J.belege || {}));
  await p.evaluate(() => stdKeep()); ok('tägliche Kopie angelegt', (await p.evaluate(async () => (await stdAlle()).length)) === 1);

  // Anderes Konto, leeres Gerät
  const q = await dev(); await login(q, 'b@x.de'); await q.waitForSelector('#ob-bk');
  const [w] = await Promise.all([q.waitForEvent('filechooser'), q.click('#ob-bk')]); await w.setFiles(f); await q.waitForSelector('#bk-ok'); await q.click('#bk-ok');
  await q.waitForFunction(i => S.exp && S.exp.some(x => x.id === 'bk1' && x.bel[0].id && x.bel[0].id !== i), g.id); await saved(q);
  ok('Foto ist im neuen Konto', await q.evaluate(async () => (await belBlob(S.exp.find(x => x.id === 'bk1').bel[0]) || {}).size) === g.s);
  ok('Betrieb ist da', await q.evaluate(() => S.f.name === 'Backup Test' && S.f.klein === false));

  // Abmelden: auch die Kopien sind weg
  await p.evaluate(() => show('set')); await p.waitForSelector('#mh-konto [data-k=out]'); await p.click('#mh-konto [data-k=out]'); await p.waitForSelector('#kg-m');
  ok('Abmelden löscht die Kopien', await p.evaluate(async () => !(await indexedDB.databases()).some(x => x.name === 'kontor_staende')));
});
