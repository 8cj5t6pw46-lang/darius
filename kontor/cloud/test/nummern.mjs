// Zwei Geräte ohne Netz schreiben gleichzeitig Rechnungen: keine Nummer darf doppelt vorkommen, die Hauptreihe bleibt ohne Lücke.
import { start } from './browser.mjs';
const T = await start(5949, false), { ok, dev, login, saved } = T;
T.run(async () => {
  const y = new Date().getFullYear(), p = await dev(); await login(p, 'n@x.de'); await p.click('[data-ty="handwerk"]'); await p.fill('#ob-n', 'Nummern GmbH'); await p.click('#ob-go'); await saved(p);
  await p.evaluate(() => { closeSheet(); S.invoices = []; S.nr.r = 1; persist() }); await p.waitForTimeout(1200); await saved(p);
  const neu = (x, k) => x.evaluate(async k => { invoiceForm(null, { k, pos: [{ t: 'Arbeit', q: 1, e: 'Std.', p: 50 }] }); const b = [...document.querySelectorAll('#sheet button')].find(b => /speichern/i.test(b.textContent) && b.classList.contains('p')); b.click(); const r = S.invoices.find(r => r.k === k); await new Promise(z => setTimeout(z, 800)); closeSheet(); document.activeElement.blur(); lastInput = 0; return r && r.nr }, k);
  const netz = async (x, an) => { await x.context().setOffline(!an); await x.evaluate(an => dispatchEvent(new Event(an ? 'online' : 'offline')), an) };
  await netz(p, false); const a0 = await neu(p, 'Allein'); ok('ein Gerät allein: ohne Netz normale Nummer', a0 === `R-${y}-0001`, a0); await netz(p, true); await saved(p);
  const p2 = await dev(); await login(p2, 'n@x.de'); await p2.evaluate(() => closeSheet());
  await p.waitForFunction(() => Object.keys(S.ger || {}).length === 2); await p2.waitForFunction(() => Object.keys(S.ger || {}).length === 2); await saved(p); await saved(p2);
  const g = await p2.evaluate(() => Object.values(S.ger).sort()); ok('jedes Gerät hat seinen Buchstaben', g.join() === 'A,B', g);
  const a1 = await neu(p2, 'Online'); ok('mit Netz normale Nummer', a1 === `R-${y}-0002`, a1); await saved(p2); await p.waitForFunction(() => S.invoices.length === 2);
  await netz(p, false); await netz(p2, false);
  const off = [await neu(p, 'P1'), await neu(p2, 'Q1'), await neu(p, 'P2'), await neu(p2, 'Q2')];
  ok('ohne Netz eigene Reihen', new Set(off).size === 4 && off.every(n => /^R-\d{4}-[AB]-000[12]$/.test(n)), off);
  const st = await p.evaluate(() => { const r = S.invoices.find(x => x.k === 'P1'); r.locked = true; mkStorno(r); return S.invoices.find(x => x.kind === 'storno').nr }); await p.evaluate(() => persist()); ok('Storno ohne Netz in derselben Reihe', st === off[0].replace('0001', '0003'), st);
  await netz(p, true); await netz(p2, true); await p.waitForFunction(() => S.invoices.length === 7, null, { timeout: 15000 }); await p2.waitForFunction(() => S.invoices.length === 7, null, { timeout: 15000 }); await saved(p); await saved(p2);
  const d = await p.evaluate(() => ({ nr: S.invoices.map(r => r.nr).sort(), dup: dupNr() })); ok('nach dem Abgleich nichts doppelt', !d.dup.length && new Set(d.nr).size === 7, d);
  const a2 = await neu(p, 'Danach'); ok('danach weiter ohne Lücke in der Hauptreihe', a2 === `R-${y}-0003`, a2);
  await saved(p); await p2.waitForFunction(() => S.invoices.length === 8);
  await p.evaluate(() => invoiceForm(null, { k: 'Offenes Formular', pos: [{ t: 'Arbeit', q: 1, e: 'Std.', p: 50 }] })); const b1 = await neu(p2, 'Dazwischen'); await saved(p2); await p.waitForFunction(() => !!CLOUD.remote, null, { timeout: 15000 });
  const b2 = await p.evaluate(async () => { [...document.querySelectorAll('#sheet button')].find(b => /speichern/i.test(b.textContent) && b.classList.contains('p')).click(); const n = S.invoices.find(r => r.k === 'Offenes Formular').nr; await new Promise(z => setTimeout(z, 800)); closeSheet(); document.activeElement.blur(); lastInput = 0; return n });
  ok('offenes Formular nimmt keine inzwischen vergebene Nummer', b1 === `R-${y}-0004` && b2 === `R-${y}-0005`, [b1, b2]); await p.waitForFunction(() => S.invoices.length === 10, null, { timeout: 15000 }); await saved(p);
  await p.reload(); await p.waitForFunction(() => { try { return loaded && S.invoices.length === 10 } catch (e) { return false } }); ok('Neustart: kein neues Gerät', await p.evaluate(() => Object.keys(S.ger).length) === 2);
  const t = await p.evaluate(() => { const o = S.ger; S.ger = { ...o, '000000': o[GER] }; const alt = o[GER]; gerSet(S); const v = Object.values(S.ger); return [new Set(v).size === v.length, S.ger[GER] !== alt] }); ok('gleicher Buchstabe wird aufgelöst', t[0] && t[1], t);
});
