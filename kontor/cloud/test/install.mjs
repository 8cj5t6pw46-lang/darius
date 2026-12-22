// Kontor als App auf dem Handy: Symbole, Anleitung für iPhone und Android, Speichern in der installierten iPhone-App.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './browser.mjs';
const T = await start(5979, false), { URL0, ok, dev, login, saved, shot } = T;
const IP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', AN = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const phone = (ua, w = 390) => dev({ userAgent: ua, viewport: { width: w, height: 800 }, hasTouch: true, isMobile: true });
T.run(async () => {
  const m = JSON.parse(readFileSync(join(T.dist, 'manifest.webmanifest'), 'utf8'));
  ok('Symbole in allen Größen', m.icons.every(i => { const b = readFileSync(join(T.dist, i.src)); return i.type !== 'image/png' || b.readUInt32BE(16) === +i.sizes.split('x')[0]; }) && ['192x192', '512x512'].every(s => m.icons.some(i => i.sizes === s)) && m.icons.some(i => i.purpose === 'maskable'));
  const p = await phone(IP, 320); await p.goto(URL0); await p.waitForSelector('.kg'); ok('iPhone-Symbol eingetragen', (await (await p.request.get(URL0 + await p.getAttribute('link[rel=apple-touch-icon]', 'href'))).body()).length > 500);
  await shot(p, 'inst-start'); await p.click('[data-m=app]'); ok('iPhone: Anleitung schon vor der Anmeldung', /Zum Home-Bildschirm/.test(await p.textContent('.kg')) && !(await p.$('.kg [data-m=zu]'))); await shot(p, 'inst-iphone');
  ok('passt auf ein schmales Handy', await p.evaluate(() => document.querySelector('.kg').scrollWidth <= innerWidth));
  await p.click('.kg [data-m=start]'); await login(p, 'i@x.de'); await p.click('[data-ty="beauty"]'); await p.fill('#ob-n', 'Studio'); await p.click('#ob-go'); await saved(p); await p.waitForTimeout(2500); ok('erster Tag: kein Hinweis mitten in der Arbeit', !(await p.$('.kg')));
  await p.reload(); await p.waitForSelector('.kg-ol'); ok('zweites Öffnen: Hinweis einmal', /melde dich dort einmal an/.test(await p.textContent('.kg'))); await p.click('.kg [data-m=zu]'); await p.reload(); await p.waitForFunction(() => { try { return loaded } catch (e) { return false } }); await p.waitForTimeout(2500); ok('danach nie wieder von selbst', !(await p.$('.kg')));
  await p.evaluate(() => show('mehr')); await p.waitForSelector('#mh-konto [data-k=app]'); await p.evaluate(() => document.querySelector('#mh-konto [data-k=app]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(500); await shot(p, 'inst-konto'); await p.click('#mh-konto [data-k=app]'); ok('im Konto jederzeit zu finden', !!(await p.$('.kg-ol')));

  const a = await dev({ userAgent: IP, viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  await a.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); window.__s = []; window.__m = 'ok'; navigator.canShare = () => true; navigator.share = async o => { if (window.__m !== 'ok') throw new DOMException('x', window.__m); window.__s.push([o.files[0].name, o.files[0].type, o.files[0].size]); }; });
  await login(a, 'i@x.de'); ok('installiert: kein Installieren mehr', await a.evaluate(async () => { show('mehr'); await new Promise(r => setTimeout(r, 1500)); return !document.querySelector('[data-k=app]') }));
  await a.waitForFunction(() => !!downloads); await a.evaluate(() => quotePdf(S.quotes[0])); await a.waitForFunction(() => window.__s.length === 1); const s = await a.evaluate(() => window.__s[0]); ok('installiert: PDF über das Teilen-Menü', /\.pdf$/.test(s[0]) && s[1] === 'application/pdf' && s[2] > 2000, s);
  await a.evaluate(() => { window.__m = 'AbortError'; return saveBlob(new Blob(['x']), 'x.txt') }); await a.waitForFunction(() => /Nicht gespeichert/.test(document.body.textContent)); ok('Teilen abgebrochen: ehrlich gemeldet', true);
  const [d] = await Promise.all([a.waitForEvent('download'), a.evaluate(() => { window.__m = 'NotAllowedError'; return saveBlob(new Blob(['x']), 'y.txt') })]); ok('Teilen nicht erlaubt: normaler Download', d.suggestedFilename() === 'y.txt');

  const g = await phone(AN); await g.goto(URL0); await g.click('[data-m=app]'); ok('Android: Anleitung', /App installieren/.test(await g.textContent('.kg-ol'))); await g.click('.kg [data-m=start]');
  await g.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__p = 1 }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e) }); await g.click('[data-m=app]'); await shot(g, 'inst-android'); await g.click('#kg-ip'); await g.waitForSelector('#kg-m'); ok('Android: ein Tippen installiert', await g.evaluate(() => window.__p === 1));
  const f = await phone(IP + ' Instagram 350.0'); await f.goto(URL0); await f.click('[data-m=app]'); ok('aus Instagram: erst im Browser öffnen', /Im Browser öffnen/.test(await f.textContent('.kg-ol')));
  const c = await dev(); await c.goto(URL0); await c.waitForSelector('.kg'); ok('Computer ohne Installation: kein toter Knopf', !(await c.isVisible('[data-m=app]')));
});
