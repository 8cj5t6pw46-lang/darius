// Installierte App ohne Netz starten, weiterarbeiten und später abgleichen; neue Version kommt beim nächsten Start an.
import { start } from './browser.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const T = await start(5899, false), { E, URL0, ok, dev, saved, shot } = T;
T.run(async () => {
  const p = await dev({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' }); await p.goto(URL0); await p.waitForSelector('.kg'); await shot(p, 'klein-dunkel');
  await p.click('[data-m=neukonto]'); await shot(p, 'klein-neu'); ok('schmales Handy: nichts ragt heraus', await p.evaluate(() => { const g = document.querySelector('.kg'); return g.scrollWidth <= g.clientWidth }));
  await p.fill('#kg-m', 'o@x.de'); await p.fill('#kg-p', 'ein langer satz 1'); await p.check('#kg-ok'); await p.click('.kg [type=submit]'); await p.waitForSelector('.kg', { state: 'detached' });
  await p.click('[data-ty="trainer"]'); await p.fill('#ob-n', 'Offline GmbH'); await p.click('#ob-go'); await saved(p);
  await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready }); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.reload(); await p.waitForFunction(() => S.f.name === 'Offline GmbH');
  await p.context().setOffline(true); await p.reload(); await p.waitForFunction(() => { try { return S.f.name === 'Offline GmbH' } catch (e) { return false } }); ok('startet ohne Netz mit allen Daten', !(await p.$('.kg')));
  await p.evaluate(() => { closeSheet(); S.todos.push({ id: 'o1', t: 'Ohne Netz notiert', due: '', prio: 'mittel', done: false }); persist() }); await p.waitForTimeout(1500); await p.reload(); await p.waitForFunction(() => { try { return S.todos.some(t => t.id === 'o1') } catch (e) { return false } }); ok('Notiz übersteht Neustart ohne Netz', true);
  await p.context().setOffline(false); await p.evaluate(() => dispatchEvent(new Event('online'))); await saved(p); ok('danach in der Cloud', (await E.db.query(`select 1 from docs where data::text like '%Ohne Netz notiert%'`)).rows.length === 1);
  const f = join(T.dist, 'index.html'); writeFileSync(f, readFileSync(f, 'utf8').replace('</head>', '<meta name="neu" content="1"></head>')); await p.reload(); ok('neue Version kommt sofort an', !!(await p.$('meta[name=neu]')));
});
