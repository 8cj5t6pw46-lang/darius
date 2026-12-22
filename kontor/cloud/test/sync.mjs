// Zwei Geräte speichern in exakt derselben Millisekunde: beide Änderungen müssen überleben.
import { start } from './browser.mjs';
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
});
