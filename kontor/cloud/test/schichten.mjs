// Betrieb und Mitarbeiter verbinden: Zugriffsregeln, Code, Mitteilung und der ganze Weg mit zwei Konten in der App.
import { start } from './browser.mjs';
const T = await start(6179), { E, ok, dev, login, saved, URL0 } = T;
const code = async f => { try { await f(); return ''; } catch (e) { return e.message; } };
T.run(async () => {
  const db = E.db, A = await db.newUser('chef@x.de'), B = await db.newUser('arb@x.de'), C = await db.newUser('fremd@x.de'), D = await db.newUser('raten@x.de');
  const as = u => async (s, p) => (await db.as('authenticated', u, s, p)).rows[0], a = as(A), b = as(B), c = as(C), d = as(D);
  const plan = (n = '') => [{ id: 's1', date: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), from: '08:00', to: '12:00', pause: 15, n, wage: 99, k: 'Kundin' }], put = (w, L, f = 'Glanzwerk') => w('select shift_put($1,$2,$3,$4) r', ['biz1', 'p1', f, JSON.stringify(L)]).then(x => x.r);
  const mine = w => w('select shift_mine() r').then(x => x.r), neu = w => w(`select shift_new('biz1','p1','Glanzwerk') r`).then(x => x.r), join = (w, k) => w('select shift_join($1) r', [k]).then(x => x.r);
  for (const t of ['shift_links', 'shift_tries']) { ok(t + ' nicht direkt lesbar', /denied/.test(await code(() => a('select * from ' + t)))); ok(t + ' ohne Anmeldung gesperrt', /denied/.test(await code(() => db.as('anon', null, 'select * from ' + t)))); }
  for (const f of [`shift_new('b','p','f')`, `shift_join('AAAAAAAA')`, 'shift_mine()', `shift_put('b','p','f','[]')`, `shift_state('b')`]) ok('ohne Anmeldung gesperrt: ' + f, /denied/.test(await code(() => db.as('anon', null, 'select ' + f))));
  ok('ohne Code keine Verbindung', await put(a, plan()) === false);
  const k0 = (await neu(a)).code, k = (await neu(a)).code; ok('Code ohne verwechselbare Zeichen', /^[A-HJ-NP-Z2-9]{8}$/.test(k) && k !== k0, k);
  ok('alter Code gilt nicht mehr', (await join(c, k0)).error === 'not_found'); ok('Plan vorher schon abgelegt', await put(a, plan()) === true && (await mine(b)).length === 0);
  const j = await join(b, k.toLowerCase()); ok('Code eingelöst', j.firma === 'Glanzwerk' && !!j.id, j); ok('Code gilt nur einmal', (await join(c, k)).error === 'not_found');
  const m = await mine(b); ok('Mitarbeiter sieht nur Schichtdaten', m.length === 1 && Object.keys(m[0].data[0]).sort().join() === 'date,from,id,n,pause,to' && !/99|Kundin/.test(JSON.stringify(m)), m);
  ok('Fremde sehen nichts', !(await mine(c)).length && !(await mine(a)).length); const st = (await a(`select shift_state('biz1') r`)).r; ok('Betrieb erfährt nur, dass es klappt', JSON.stringify(st) === JSON.stringify([{ ok: true, who: 'p1' }]), st);
  ok('fremder Betrieb mit gleicher Kennung ändert nichts', await put(c, []) === false && (await mine(b))[0].data.length === 1); ok('verbunden: kein zweiter Code', /invalid/.test(await code(() => neu(a))));
  for (const x of [{}, 'x', [{ id: 'x' }], [{ ...plan()[0], from: 'abc' }], [{ ...plan()[0], id: '<b>' }], Array.from({ length: 201 }, (_, i) => ({ ...plan()[0], id: 's' + i }))]) ok('kaputter Plan abgelehnt', /invalid/.test(await code(() => put(a, x))));
  for (let i = 0; i < 10; i++) await join(d, 'AAAAAAA' + (i % 8 + 2)); ok('Raten wird gebremst', (await join(d, 'BBBBBBBB')).error === 'rate_limited');
  // Mitteilung nur, wenn gewünscht, und für viele Änderungen nur eine
  const pp = async () => (await db.query(`select id,at>now()+interval '90 seconds' spaet,t,d from push_plan where user_id=$1`, [B])).rows;
  await put(a, plan('x')); ok('ohne Gerät keine Mitteilung', !(await pp()).length);
  await b('select push_on($1,$2,$3)', ['https://web.push.apple.com/z', 'B'.repeat(87), 'A'.repeat(22)]); await put(a, plan('y')); ok('abgeschaltet: keine Mitteilung', !(await pp()).length);
  await b('select push_set($1,$2)', ['[]', JSON.stringify([j.id])]); await put(a, plan('z')); await put(a, plan('zz')); await put(a, plan('zz')); let P = await pp(); ok('mehrere Änderungen, eine Mitteilung, ohne Details', P.length === 1 && P[0].spaet && !/08:00|Glanz/.test(P[0].t + P[0].d), P);
  { const alt = { ...plan('zz')[0], id: 'alt', date: '2026-01-01' }; await db.query('delete from push_plan'); await put(a, [alt, ...plan('zz')]); await put(a, plan('zz')); ok('vergangener Tag fällt weg: keine Mitteilung', !(await pp()).length); await put(a, plan('neu')); }
  await b('select push_set($1,$2)', ['[]', JSON.stringify([j.id])]); ok('neuer eigener Plan lässt sie stehen', (await pp()).length === 1);
  // Trennen
  await c('select shift_leave($1)', [j.id]); await c(`select shift_off('biz1','p1')`); ok('Fremde können nicht trennen', (await mine(b)).length === 1);
  await b('select shift_leave($1)', [j.id]); ok('Mitarbeiter trennt', !(await mine(b)).length && await put(a, plan()) === false);
  const k2 = (await neu(a)).code; await db.query(`update shift_links set code_exp=now()-interval '1 minute'`); ok('abgelaufener Code', (await join(b, k2)).error === 'not_found');
  const k3 = (await neu(a)).code; ok('neuer Code geht wieder', !!(await join(b, k3)).id); await db.query(`update accounts set access_until=now()-interval '1 day' where user_id=$1`, [A]);
  ok('Abo abgelaufen: nichts schicken, trennen geht', /not_granted/.test(await code(() => put(a, plan()))) && (await a(`select shift_off('biz1','p1')`), !(await mine(b)).length));
  await db.query(`update accounts set access_until=now()+interval '9 days' where user_id=$1`, [A]); await join(b, (await neu(a)).code); await db.query('delete from auth.users where id=$1', [B]); ok('Konto weg: Verbindung weg', !(await db.query('select 1 from shift_links')).rows.length);

  // In der App mit zwei Konten
  const p = await dev(); await login(p, 'boss@x.de'); await p.click('[data-ty="detailing"]'); await p.fill('#ob-n', 'Glanzwerk Autopflege'); await p.click('#ob-go'); await saved(p);
  const morgen = await p.evaluate(() => { S.tourDone = 1; const t = today(); S.team = [{ id: 'lisa', n: 'Lisa Muster', wage: 17.5, c: 0 }, { id: 'tom', n: 'Tom Beispiel', wage: 20, c: 1 }]; S.shifts = [{ id: 'x1', who: 'lisa', date: addDays(t, 1), from: '09:00', to: '13:00', pause: 0, note: 'Halle 2' }, { id: 'x2', who: 'tom', date: addDays(t, 1), from: '10:00', to: '14:00', pause: 0, note: 'nur Tom' }]; persist(); render(); return addDays(t, 1); });
  await p.evaluate(() => arbSheet('lisa')); await p.click('#ar-v'); await p.waitForSelector('.jbc'); await T.shot(p, 'chef-code'); const key = (await p.textContent('.jbc')).trim(); ok('Chef bekommt Code', /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(key), key); await p.click('#jc-x');
  const w = await dev(); await w.addInitScript(() => { window.__wahl = 1; }); await login(w, 'lisa@x.de'); await w.click('[data-wa=j]'); await w.click('#ob-we'); await w.fill('#js-n', 'Glanzwerk'); await w.fill('#js-w', '17,50'); await w.click('#jo-go'); await saved(w);
  await w.click('.tabs [data-v=mehr]'); await w.click('[data-jba=verb]'); await w.fill('#jv-c', 'AAAA-AAAA'); await w.click('#jv-s'); await w.waitForFunction(() => /gibt es nicht/.test(document.querySelector('#toast').textContent)); ok('falscher Code: klare Meldung', true); await T.shot(w, 'mitarbeiter-code');
  await w.fill('#jv-c', key); await w.click('#jv-s'); await w.waitForFunction(() => S.sch.length === 1, null, { timeout: 15000 }); const s = await w.evaluate(() => S.sch[0]); ok('Schicht ist da, nur die eigene', s.date === morgen && s.from === '09:00' && s.t === 'Halle 2' && s.r === 17.5 && !await w.evaluate(() => mtList().some(x => x.k === 'plan')), s);
  await w.click('.tabs [data-v=start]'); await w.click('[data-jbs]'); await w.waitForSelector('#jf-z'); await T.shot(w, 'mitarbeiter-schicht'); await w.click('#jf-z'); ok('geplante Schicht nicht änderbar', await w.evaluate(() => { jbWeg(S.sch[0].id); return S.sch.length === 1 && !S.sch[0].x; }));
  await p.evaluate(() => { S.shifts.find(x => x.id === 'x1').from = '08:00'; S.shifts.push({ id: 'x3', who: 'lisa', date: addDays(today(), 3), from: '09:00', to: '13:00', pause: 0, note: '' }); persist(); });
  await p.waitForFunction(() => jbSV === [ROOT.ts, today()].join('|'), null, { timeout: 15000 }); await w.evaluate(() => jbHol()); await w.waitForFunction(() => S.sch.length === 2, null, { timeout: 15000 });
  ok('Änderung und neue Schicht kommen an, mit Mitteilung', await w.evaluate(() => S.sch.some(x => x.from === '08:00') && mtList().filter(x => x.k === 'plan').map(x => x.t).sort().join() === 'Neue Schicht,Schicht geändert'), await w.evaluate(() => mtList().map(x => x.t))); await T.shot(w, 'mitarbeiter-start'); await saved(w);
  await p.evaluate(() => { S.shifts = S.shifts.filter(x => x.id !== 'x3'); persist(); }); await p.waitForFunction(() => jbSV === [ROOT.ts, today()].join('|'), null, { timeout: 15000 }); await w.evaluate(() => jbHol()); await w.waitForFunction(() => S.sch.length === 1, null, { timeout: 15000 }); ok('gestrichene Schicht verschwindet', true);
  await p.evaluate(() => arbSheet('lisa')); await p.click('#ar-v'); await p.waitForSelector('#jc-w'); await T.shot(p, 'chef-verbunden'); await p.click('#jc-w'); await p.waitForFunction(() => !S.team[0].lnk); await w.evaluate(() => jbHol()); await w.waitForFunction(() => !S.jb.lid); ok('Chef trennt: Schichten bleiben beim Mitarbeiter', await w.evaluate(() => S.sch.length === 1));
  // Person ausgeschieden: Verbindung endet nach kurzer Bedenkzeit von selbst
  await p.evaluate(() => jbCode('lisa')); await p.waitForSelector('.jbc'); const k9 = (await p.textContent('.jbc')).trim(); await p.evaluate(() => closeSheet()); await w.evaluate(() => jbVerb()); await w.fill('#jv-c', k9); await w.click('#jv-s'); await w.waitForFunction(() => !!S.jb.lid); ok('neu verbunden', true);
  await p.waitForTimeout(4500); await p.evaluate(() => { S.team[0].off = 1; persist(); }); await p.waitForFunction(() => !S.team[0].lnk, null, { timeout: 30000 }); await w.evaluate(() => jbHol()); await w.waitForFunction(() => !S.jb.lid); ok('ausgeschieden: getrennt', true);
  ok('Chef hat nie etwas vom Mitarbeiter gespeichert', !/lisa@x/.test(await p.evaluate(() => JSON.stringify(ROOT))));
});
