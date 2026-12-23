// Zwei Geräte speichern gleichzeitig, ein Gerät speichert doppelt, Daten sind kurz nicht lesbar: keine Änderung darf verloren gehen.
import { start } from './browser.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms));
const T = await start(5989, false), { E, ok, dev, login, saved } = T;
T.run(async () => {
  const p = await dev(); await login(p, 'a@x.de'); await p.click('[data-ty="beauty"]'); await p.fill('#ob-n', 'X'); await p.click('#ob-go'); await saved(p); await p.evaluate(() => closeSheet()); await saved(p);
  const p2 = await dev(); await login(p2, 'a@x.de');
  for (let r = 0; r < 6; r++) {
    const now = Date.now() + 50; const ts = await Promise.all([p, p2].map((x, i) => x.evaluate(([i, r, ms]) => { lastInput = 0; const D = Date.now; Date.now = () => ms; S.todos.push({ id: 'g' + r + i, t: 'T' + r + i, due: '', prio: 'mittel', done: false }); persist(); Date.now = D; const t = ROOT.ts; clearTimeout(rT); cloudSave(); return t }, [i, r, now])));
    const both = r => S.todos.filter(t => t.id.startsWith('g' + r)).length === 2;
    const res = await Promise.all([p, p2].map(x => x.waitForFunction(both, r, { timeout: 6000 }).then(() => 1, () => 0)));
    const st = x => x.evaluate(r => ({ ts: ROOT.ts, base: BASE && BASE.ts, st: CLOUD.st, err: CLOUD.err, busy: CLOUD.busy, remote: !!CLOUD.remote, ui: uiBusy(), g: S.todos.filter(t => t.id.startsWith('g' + r)).map(t => t.id) }), r);
    ok(`Runde ${r}: beide Änderungen da`, res[0] && res[1], { ts, res, a: await st(p), b: await st(p2), cloud: (await E.db.query(`select data->'ts' ts from docs where id='kontor_v3'`)).rows });
  }

  // Zweimal in derselben Millisekunde auf einem Gerät, dazwischen fertig hochgeladen, dann kommt etwas vom anderen Gerät
  const add = (x, id, how) => x.evaluate(([id, how]) => { lastInput = 0; S.todos.push({ id, t: id, due: '', prio: 'mittel', done: false }); persist(); clearTimeout(rT); if (how) return cloudSave() }, [id, how]);
  const has = (x, ids) => x.waitForFunction(ids => ids.every(i => S.todos.some(t => t.id === i)), ids, { timeout: 9000 }).then(() => true, () => false);
  await wait(1500); await saved(p); await saved(p2);
  await p.evaluate(async () => { lastInput = 0; const D = Date.now, t = D() + 5; Date.now = () => t; const a = id => { S.todos.push({ id, t: id, due: '', prio: 'mittel', done: false }); persist(); clearTimeout(rT) }; a('d1'); await cloudSave(); a('d2'); Date.now = D });
  await add(p2, 'd3', true); await wait(2500); await p.evaluate(() => cloudSave()); ok('zweimal in derselben Millisekunde: beides bleibt', await has(p, ['d1', 'd2', 'd3']) && await has(p2, ['d1', 'd2', 'd3']));

  // Dieselbe Cloud-Fassung kommt ein zweites Mal an, während das Zusammengeführte noch hochlädt
  await wait(1500); await saved(p); await saved(p2); await add(p, 'z1', true);
  const zwei = await p2.evaluate(async () => { const o = integrate; let n = 0; window.integrate = r => { const w = o(r); if (!n++) setTimeout(() => { CLOUD.remote = r; lastInput = 0; remoteMaybe() }, 0); return w }; CLOUD.remote = null; lastInput = 0; S.todos.push({ id: 'z2', t: 'z2', due: '', prio: 'mittel', done: false }); persist(); clearTimeout(rT); await cloudSave(); await new Promise(r => setTimeout(r, 400)); window.integrate = o; return n });
  await p.evaluate(() => cloudSave()); ok('gleiche Fassung kommt doppelt an: nichts geht verloren', zwei > 0 && await has(p, ['z1', 'z2']) && await has(p2, ['z1', 'z2']), zwei);

  // Während dieses Gerät beim Speichern die Cloud liest, trifft dieselbe (oder schon eine neuere) Fassung auch über die Live-Verbindung ein
  for (const [name, neuer] of [['dieselbe', 0], ['eine neuere', 1]]) {
    const a = 'w' + neuer; await wait(1500); await saved(p); await saved(p2); await p2.evaluate(() => { CLOUD.unsub && CLOUD.unsub(); CLOUD.unsub = () => {} }); await add(p, a + '1', true); await saved(p);
    await p2.evaluate(() => { const o = cloudRead; window.__alt = null; window.cloudRead = async m => { const r = await o(m); if (!window.__alt) { window.__alt = 1; window.__da = 1; await new Promise(z => { window.__weiter = z }) } return r }; window.__o = o; lastInput = 0 });
    const s2 = p2.evaluate(a => { S.todos.push({ id: a + '2', t: a, due: '', prio: 'mittel', done: false }); persist(); clearTimeout(rT); return cloudSave() }, a);
    await p2.waitForFunction(() => window.__da);
    if (neuer) { await add(p, a + '3', true); await saved(p) }
    await p2.evaluate(async () => { window.cloudRead = window.__o; const m = (await cDoc('kontor_v3').get()).data(); const r = await cloudRead(m); CLOUD.remote = null; integrate(r); window.__da = 0; window.__weiter() }); await s2;
    await p2.evaluate(() => { CLOUD.unsub = null; cloudWatch(); return cloudSave() });
    const L = [a + '1', a + '2', ...(neuer ? [a + '3'] : [])]; ok(`beim Speichern trifft ${name} Fassung ein: nichts geht verloren`, await has(p, L) && await has(p2, L), L);
  }

  // Datenteil des anderen Geräts fehlt für einen Moment: warten statt überschreiben
  await wait(1500); await saved(p); await saved(p2); await p2.evaluate(() => { CLOUD.unsub(); }); await add(p, 'l1', true); await p.evaluate(() => { CLOUD.unsub(); });
  const teil = (await E.db.query("delete from docs where id like 'kc_%' returning *")).rows; const l2 = add(p2, 'l2', true); await wait(900);
  for (const z of teil) await E.db.query('insert into docs(user_id,id,data) values($1,$2,$3) on conflict do nothing', [z.user_id, z.id, z.data]);
  await l2; const neu = await dev(); await login(neu, 'a@x.de'); ok('kurz nicht lesbar: nichts überschrieben', await has(neu, ['l1', 'l2']));

  // Für immer unlesbar: das Gerät mit den Daten repariert die Cloud
  await neu.close(); await p2.evaluate(() => { BASE = { ...BASE, ts: 1 } }); await E.db.query("delete from docs where id like 'kc_%'"); await add(p2, 'h1', true); const heil = await dev(); await login(heil, 'a@x.de'); ok('dauerhaft unlesbar: Cloud wird neu geschrieben', await has(heil, ['l1', 'l2', 'h1']));
});
