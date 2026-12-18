// Browser test: forgot password, reset link, email confirmation link, password change, admin view (desktop + phone).
// Run after test/account.mjs on the same database (it creates owner@example.com).
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const B = 'http://127.0.0.1:8788', M = 'http://127.0.0.1:8790', OUT = process.env.OUT || 'test/out';
let fails = 0, passes = 0; const ok = (c, n, x) => { if (c) passes++; else { fails++; console.log('FAIL', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const mails = async to => (await (await fetch(M + '/__log')).json()).filter(e => e.path === '/emails' && e.body.to[0] === to);
const token = (m, kind) => m.body.text.match(new RegExp(`#${kind}=([A-Za-z0-9_-]+)`))[1];
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch();

for (const [tag, opts] of [['d', { viewport: { width: 1100, height: 800 } }], ['p', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  const ctx = await b.newContext({ ...opts, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], baseURL: B });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/40[01379]|429/.test(m.text())) errs.push(m.text()); });
  const menu = async () => { if (tag === 'p') { await p.click('#app:not([hidden]) main:not([hidden]) .chathead .only-m'); await p.waitForTimeout(300); } };

  // sign up a new person
  const email = `uia${tag}${Date.now()}@example.com`;
  await p.goto('/#signup'); await p.waitForSelector('#auth:not([hidden])');
  await p.fill('[name=name]', 'Lena'); await p.fill('#authForm [name=email]', email); await p.fill('#authForm [name=password]', 'first long password'); await p.check('[name=terms]');
  await p.click('#authBtn'); await p.waitForSelector('#app:not([hidden])');
  ok(await p.isHidden('#openAdmin'), tag + ' no admin button for normal users');
  await menu(); await p.click('#openSettings'); await p.waitForSelector('#settings[open]');
  ok((await p.textContent('#verifyLine')).includes('not confirmed'), tag + ' settings: email not confirmed');
  await p.click('#sendConfirm'); await p.waitForSelector('#toast:not([hidden])'); ok((await p.textContent('#toast')).includes('Sent'), tag + ' resend confirmation');
  await p.fill('#curPw', 'first long password'); await p.fill('#newPw', 'second long password'); await p.click('#changePw');
  await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('Password changed') || document.querySelector('#setErr').textContent, null, { timeout: 8000 }).catch(() => {});
  ok((await p.textContent('#toast')).includes('Password changed'), tag + ' password changed in settings', await p.textContent('#setErr'));
  await p.screenshot({ path: `${OUT}/${tag}-settings-pw.png` });
  await p.click('#logoutBtn'); await p.waitForSelector('#landing:not([hidden])');

  // confirmation link
  await wait(200);
  const vm = (await mails(email)).at(-1);
  await p.goto('/#verify=' + token(vm, 'verify')); await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('Email confirmed'));
  ok(!p.url().includes('#verify'), tag + ' verify link removed from address bar');

  // forgot password
  await p.goto('/#login'); await p.waitForSelector('#auth:not([hidden])');
  await p.fill('#authForm [name=email]', email);
  await p.click('#forgotLink'); ok(await p.isVisible('#forgotForm') && await p.isHidden('#authForm') && await p.isHidden('.tabs'), tag + ' forgot form');
  ok((await p.inputValue('#forgotForm [name=email]')) === email, tag + ' email carried over');
  await p.click('#forgotBtn'); await p.waitForFunction(() => document.querySelector('#forgotOk').textContent.length > 10);
  ok((await p.textContent('#forgotOk')).includes(email), tag + ' forgot confirmation text');
  await p.screenshot({ path: `${OUT}/${tag}-forgot.png` });
  await p.click('#forgotForm .back'); ok(await p.isVisible('#authForm'), tag + ' back to log in');
  await wait(200);
  const rm = (await mails(email)).find(m => /Reset/.test(m.body.subject));
  await p.goto('/#reset=' + token(rm, 'reset')); await p.waitForSelector('#resetForm:not([hidden])');
  ok(!p.url().includes('#reset'), tag + ' reset token removed from address bar');
  await p.fill('#resetForm [name=password]', 'third long password'); await p.fill('#resetForm [name=password2]', 'third long passwort');
  await p.click('#resetBtn'); ok((await p.textContent('#resetErr')).includes('not the same'), tag + ' mismatch caught');
  await p.screenshot({ path: `${OUT}/${tag}-reset.png` });
  await p.fill('#resetForm [name=password2]', 'third long password'); await p.click('#resetBtn');
  await p.waitForSelector('#app:not([hidden])'); ok((await p.textContent('#toast')).includes('Password changed'), tag + ' reset logs in');
  await ctx.close().catch(() => {});

  // admin
  const ac = await b.newContext({ ...opts, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], baseURL: B });
  const q = await ac.newPage();
  q.on('pageerror', e => errs.push(e.message)); q.on('console', m => { if (m.type() === 'error' && !/40[01379]|429/.test(m.text())) errs.push(m.text()); });
  await q.goto('/#login'); await q.waitForSelector('#auth:not([hidden])');
  await q.fill('#authForm [name=email]', 'owner@example.com'); await q.fill('#authForm [name=password]', 'correct horse battery'); await q.click('#authBtn');
  await q.waitForSelector('#app:not([hidden])');
  await q.fill('#input', 'Hello from the owner'); await q.click('#send'); await q.waitForSelector('.m.ai .tools');
  if (tag === 'p') { await q.click('#openSide'); await q.waitForTimeout(300); }
  ok(await q.isVisible('#openAdmin'), tag + ' admin button for owner');
  await q.click('#openAdmin'); await q.waitForSelector('#admFigs .fig');
  ok(await q.isHidden('#chat') && (await q.$$eval('#admFigs .fig', x => x.length)) === 4, tag + ' admin figures');
  ok((await q.textContent('#admFigs')).includes('Paying for Pro'), tag + ' paying figure');
  ok((await q.$$eval('#admChart .bar', x => x.length)) >= 1 && (await q.$$eval('#admChart .hit', x => x.length)) === 30, tag + ' chart bars');
  const hit = await q.$('#admChart .hit:last-of-type'); const bb = await hit.boundingBox();
  await q.mouse.move(bb.x + bb.width / 2, bb.y + bb.height - 10); await q.waitForTimeout(100);
  ok((await q.textContent('#admChart .charttip')).includes('Today'), tag + ' chart tooltip', await q.textContent('#admChart .charttip'));
  ok((await q.textContent('#admModels')).includes('Haiku 5.5'), tag + ' cost by model');
  ok((await q.textContent('#admSetup')) === '', tag + ' no setup warnings when all set');
  await q.waitForSelector('#admUsers .utable');
  await q.screenshot({ path: `${OUT}/${tag}-admin.png`, fullPage: false });
  await q.fill('#admQ', email); await q.waitForFunction(e => document.querySelectorAll('#admUsers [data-manage]').length === 1 && document.querySelector('#admUsers').textContent.includes(e), email);
  await q.click('#admUsers [data-manage]'); await q.waitForSelector('#admUsers .acts');
  await q.click('[data-act=set_plan]'); await q.waitForFunction(() => document.querySelector('#admUsers').textContent.includes('Pro · free'));
  ok(true, tag + ' give Pro from admin');
  await q.click('[data-act=block]'); ok((await q.textContent('[data-act=block]')).includes('confirm'), tag + ' block asks to confirm');
  await q.click('[data-act=block]'); await q.waitForFunction(() => document.querySelector('#admUsers .badge.bad'));
  ok(true, tag + ' blocked');
  await q.click('[data-act=unblock]'); await q.waitForFunction(() => !document.querySelector('#admUsers .badge.bad'));
  await q.click('[data-act=reset_link]'); await q.waitForSelector('.linkout input');
  ok((await q.inputValue('.linkout input')).includes('#reset='), tag + ' reset link shown');
  ok((await q.evaluate(() => navigator.clipboard.readText())).includes('#reset='), tag + ' reset link copied');
  await q.screenshot({ path: `${OUT}/${tag}-admin-user.png` });
  await q.fill('#admQ', ''); await q.selectOption('#admFilter', 'blocked'); await q.waitForFunction(() => document.querySelector('#admUsers').textContent.includes('No users match'));
  ok(true, tag + ' filter');
  ok((await q.textContent('#admLog')).includes('gave Pro to'), tag + ' admin log shown');
  await q.evaluate(() => { const a = document.querySelector('.adm'); a.scrollTop = a.scrollHeight; }); await q.screenshot({ path: `${OUT}/${tag}-admin-bottom.png` });
  await q.click('#adminBack'); ok(await q.isVisible('#chat') && await q.isHidden('#admin'), tag + ' back to chat');
  ok(errs.length === 0, tag + ' no page errors', errs);
  await ac.close();
}
await b.close();
console.log(`UI-ACCOUNT: ${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
