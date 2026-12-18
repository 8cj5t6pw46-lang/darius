// Browser test of the public app (phone + desktop) against the local dev server and mocks.
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const B = 'http://127.0.0.1:8788', OUT = process.env.OUT || 'test/out';
let fails = 0, passes = 0; const ok = (c, n, x) => { if (c) passes++; else { fails++; console.log('FAIL', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const sign = raw => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${crypto.createHmac('sha256', 'whsec_test').update(`${t}.${raw}`).digest('hex')}`; };
const b = await chromium.launch();
for (const [tag, opts] of [['d', { viewport: { width: 1100, height: 800 } }], ['p', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  const ctx = await b.newContext({ ...opts, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], baseURL: B });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/40[01379]|429/.test(m.text())) errs.push(m.text()); });
  await p.goto('/'); await p.waitForSelector('#landing:not([hidden])');
  ok((await p.textContent('h1')).includes('butler'), tag + ' landing');
  await p.screenshot({ path: `${OUT}/${tag}-landing.png`, fullPage: true });
  await p.click('.hero [data-go=signup]'); await p.waitForSelector('#auth:not([hidden])');
  const email = `ui${tag}${Date.now()}@example.com`;
  await p.fill('[name=name]', 'Sam'); await p.fill('[name=email]', email); await p.fill('[name=password]', 'a good long password');
  await p.click('#authBtn'); await p.waitForFunction(() => document.querySelector('#authErr').textContent.length > 5).catch(() => {}); ok((await p.textContent('#authErr')).length > 5, tag + ' terms error shown');
  await p.check('[name=terms]'); await p.screenshot({ path: `${OUT}/${tag}-signup.png` });
  await p.click('#authBtn'); await p.waitForSelector('#app:not([hidden])', { timeout: 8000 }).catch(async () => { console.log('auth stuck:', await p.textContent('#authErr'), errs); throw new Error('signup failed'); });
  ok((await p.textContent('#hello h2')).includes('Sam'), tag + ' greeting');
  await p.screenshot({ path: `${OUT}/${tag}-empty.png` });
  await p.fill('#input', 'Hello there'); await p.click('#send');
  await p.waitForSelector('.m.ai .tools'); ok((await p.textContent('.m.ai .b')).includes('Hello there'), tag + ' answer streamed');
  ok((await p.textContent('#usage')).includes('2 of 3'), tag + ' usage line', await p.textContent('#usage'));
  ok((await p.$$eval('#chatList .ci', x => x.length)) === 1, tag + ' chat listed');
  await p.fill('#input', 'Please remember I like short answers'); await p.click('#send');
  await p.waitForFunction(() => document.querySelectorAll('.m.ai .tools').length === 2);
  ok((await p.textContent('#msgs')).includes('Saved to memory'), tag + ' remembered note');
  await p.click('.m.ai .tools button'); ok((await p.evaluate(() => navigator.clipboard.readText())).includes('Hello there'), tag + ' copy');
  await p.screenshot({ path: `${OUT}/${tag}-chat.png` });
  const chatId = await p.evaluate(() => document.querySelector('#chatList [data-open]').dataset.open);
  if (tag === 'p') { await p.click('#openSide'); await p.waitForTimeout(300); }
  await p.click('#newChat'); ok(!(await p.isHidden('#hello')), tag + ' new chat shows hello');
  if (tag === 'p') { await p.click('#openSide'); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/${tag}-menu.png` }); }
  await p.click(`[data-open="${chatId}"]`); await p.waitForTimeout(500);
  ok((await p.$$eval('.m.user', x => x.length)) === 2, tag + ' old chat restored');
  // third message uses the last free one, fourth hits the limit
  await p.fill('#input', 'One more'); await p.click('#send'); await p.waitForFunction(() => document.querySelectorAll('.m.ai .tools').length === 3);
  await p.fill('#input', 'And another'); await p.click('#send'); await p.waitForSelector('.limit');
  ok((await p.textContent('.limit')).includes('today'), tag + ' limit card');
  await p.screenshot({ path: `${OUT}/${tag}-limit.png` });
  await p.click('.limit [data-upgrade]'); await p.waitForSelector('#upgrade[open]');
  ok((await p.textContent('#upgrade .proPrice')) === '9,99 €', tag + ' price in dialog');
  await p.click('#checkoutBtn'); ok((await p.textContent('#upErr')).length > 5, tag + ' consent required');
  await p.screenshot({ path: `${OUT}/${tag}-upgrade.png` });
  await p.check('#startNow'); await p.click('#checkoutBtn');
  await p.waitForURL(/billing=success/); await p.waitForSelector('#app:not([hidden])');
  // Stripe would now call the webhook; simulate it.
  const uid = await (await fetch('http://127.0.0.1:8790/__log')).json().then(l => decodeURIComponent(l.filter(x => x.form).at(-1).form.match(/client_reference_id=([^&]+)/)[1]));
  const raw = JSON.stringify({ id: 'evt_ui_' + tag + Date.now(), type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: uid, customer: 'cus_' + tag, subscription: 'sub_' + tag } } });
  await fetch(B + '/api/billing/webhook', { method: 'POST', body: raw, headers: { 'stripe-signature': sign(raw) } });
  await p.waitForFunction(() => document.querySelector('#planBox b')?.textContent.includes('Pro'), null, { timeout: 15000 });
  ok((await p.textContent('#usage')).includes('of 200'), tag + ' pro limits', await p.textContent('#usage'));
  await p.fill('#input', 'search coating prices'); await p.click('#send'); await p.waitForSelector('.src a');
  ok((await p.getAttribute('.src a', 'href')) === 'https://example.com/price', tag + ' sources shown');
  if (tag === 'p') { await p.click('#openSide'); await p.waitForTimeout(300); }
  await p.click('#openSettings'); await p.waitForSelector('#settings[open]');
  await p.waitForFunction(() => document.querySelector('#memoryBox').value.length > 0);
  ok((await p.inputValue('#memoryBox')).includes('Prefers short answers'), tag + ' memory in settings');
  ok(!!(await p.$('#planDetail [data-portal]')), tag + ' manage subscription button');
  await p.screenshot({ path: `${OUT}/${tag}-settings.png` });
  await p.selectOption('#setLang', 'de'); await p.click('#saveProfile'); await p.waitForTimeout(300);
  ok((await p.textContent('#settings h2')) === 'Einstellungen', tag + ' German UI');
  await p.click('#settings [value=close]');
  ok((await p.textContent('#newChat')) === 'Neuer Chat', tag + ' German sidebar');
  await p.screenshot({ path: `${OUT}/${tag}-de.png` });
  ok(errs.length === 0, tag + ' no page errors', errs);
  await ctx.close();
}
// legal pages render
const ctx = await b.newContext(); const p = await ctx.newPage();
for (const page of ['impressum', 'datenschutz', 'agb']) { await p.goto(B + '/' + page + '.html'); ok((await p.textContent('h1')).length > 4, page); }
await b.close();
console.log(`UI: ${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
