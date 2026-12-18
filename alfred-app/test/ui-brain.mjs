// Browser test of the chat's newer parts: tables and quotes, chat titles, photos, status line, Stop.
// Needs `npm run dev` + `npm run mock`.
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const B = 'http://127.0.0.1:8788', M = 'http://127.0.0.1:8790', OUT = process.env.OUT || 'test/out';
let fails = 0, passes = 0; const ok = (c, n, x) => { if (c) passes++; else { fails++; console.log('FAIL', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const mlog = async () => (await fetch(M + '/__log')).json();
const b = await chromium.launch();
for (const [tag, opts] of [['d', { viewport: { width: 1100, height: 800 } }], ['p', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  const ctx = await b.newContext({ ...opts, locale: 'en-US', baseURL: B });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/40[01379]|429/.test(m.text())) errs.push(m.text()); });
  // a small test photo: a screenshot of a coloured box
  await p.setContent('<meta name=viewport content="width=device-width"><body style="margin:0"><div style="width:300px;height:200px;background:linear-gradient(90deg,#1F4D3F,#9C7631)"></div>');
  const png = await p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } });
  await p.goto('/'); await p.waitForSelector('#landing:not([hidden])');
  await p.click('.hero [data-go=signup]'); await p.waitForSelector('#auth:not([hidden])');
  await p.fill('[name=name]', 'Lea'); await p.fill('[name=email]', `uib${tag}${Date.now()}@example.com`); await p.fill('[name=password]', 'a good long password');
  await p.check('[name=terms]'); await p.click('#authBtn'); await p.waitForSelector('#app:not([hidden])');
  const answers = () => p.$$eval('.m.ai .tools', x => x.length);

  // 1. table and quote, then the chat gets its title
  await p.fill('#input', 'table-please'); await p.click('#send'); await p.waitForSelector('.m.ai .tools');
  ok((await p.$$eval('.m.ai .b table th', x => x.map(e => e.textContent))).join() === 'Package,Price', tag + ' table header');
  ok((await p.$$eval('.m.ai .b table tbody tr', x => x.length)) === 2 && (await p.$$eval('.m.ai .b td strong', x => x.length)) === 1, tag + ' table rows with bold');
  ok((await p.textContent('.m.ai .b blockquote')).includes('VAT'), tag + ' quote');
  await p.waitForFunction(() => document.querySelector('#chatTitle').textContent === 'Mock chat title');
  ok((await p.textContent('#chatList .ci.on')).includes('Mock chat title'), tag + ' chat titled in list');
  await p.screenshot({ path: `${OUT}/${tag}-table.png` });

  // 2. a photo with a question
  await p.setInputFiles('#photoFile', { name: 'car.png', mimeType: 'image/png', buffer: png });
  await p.waitForSelector('#attach:not([hidden])'); ok(await p.isVisible('#attachImg'), tag + ' photo preview');
  await p.screenshot({ path: `${OUT}/${tag}-photo-preview.png` });
  await p.click('#attachX'); ok(await p.isHidden('#attach'), tag + ' photo removed');
  await p.setInputFiles('#photoFile', { name: 'car.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('#attach:not([hidden])');
  await p.fill('#input', 'What colour is this?'); await p.click('#send'); await p.waitForFunction(() => document.querySelectorAll('.m.ai .tools').length === 2);
  ok(await p.isHidden('#attach'), tag + ' preview cleared after sending');
  ok((await p.$$eval('.m.user img.ph', x => x.length)) === 1, tag + ' photo in my bubble');
  const sent = (await mlog()).filter(x => x.body && x.body.messages).at(-1).body.messages.at(-1).content;
  ok(sent[1].type === 'image' && sent[1].source.media_type === 'image/jpeg' && sent[1].source.data.length > 500 && sent[2].text === 'What colour is this?', tag + ' photo sent as JPEG', sent.map(x => x.type));
  await p.screenshot({ path: `${OUT}/${tag}-photo.png` });
  const chatId = await p.evaluate(() => document.querySelector('#chatList .ci.on [data-open]').dataset.open);

  // 3. Stop: nothing is saved, the message does not count, the new chat leaves the list
  const usageBefore = await p.textContent('#usage');
  if (tag === 'p') { await p.click('#openSide'); await p.waitForTimeout(300); }
  await p.click('#newChat');
  await p.fill('#input', 'slow-please'); await p.click('#send');
  await p.waitForFunction(() => { const b = [...document.querySelectorAll('.m.ai .b')].at(-1); return b && b.textContent.length > 10; });
  ok((await p.textContent('#send')) === 'Stop', tag + ' send turns into Stop');
  await p.screenshot({ path: `${OUT}/${tag}-streaming.png` });
  await p.click('#send'); await p.waitForSelector('.note');
  ok((await p.textContent('.note')).includes('not saved'), tag + ' stopped note');
  ok((await p.textContent('#send')) === 'Send', tag + ' button back to Send');
  ok((await p.$$eval('#chatList .ci', x => x.length)) === 1, tag + ' stopped new chat not listed');
  await p.waitForTimeout(2200);
  ok((await p.textContent('#usage')) === usageBefore, tag + ' stopped message given back', [usageBefore, await p.textContent('#usage')]);
  await p.screenshot({ path: `${OUT}/${tag}-stopped.png` });
  await p.click('.note button'); ok((await p.inputValue('#input')) === 'slow-please', tag + ' edit and send again');
  await p.fill('#input', '');

  // 4. status line while a tool runs
  await p.evaluate(() => { window.__st = []; new MutationObserver(() => { const s = document.querySelector('.st'); if (s) window.__st.push(s.textContent); }).observe(document.querySelector('#msgs'), { subtree: true, childList: true, characterData: true }); });
  await p.fill('#input', 'calc-me'); await p.click('#send'); await p.waitForSelector('.m.ai .tools');
  ok((await p.evaluate(() => window.__st)).some(x => x.includes('Calculating')), tag + ' status line shown', await p.evaluate(() => window.__st));
  ok(!(await p.$('.st')), tag + ' status line gone at the end');
  ok((await p.textContent('#msgs')).includes('296.31'), tag + ' calculator answer');

  // 5. reopen the photo chat
  if (tag === 'p') { await p.click('#openSide'); await p.waitForTimeout(300); }
  await p.click(`[data-open="${chatId}"]`); await p.waitForSelector('.m.user img.ph');
  ok((await p.$$eval('.m.user img.ph', x => x.length)) === 1 && (await p.$$eval('.m.ai .b table', x => x.length)) === 1, tag + ' reopened chat shows photo and table');
  ok(errs.length === 0, tag + ' no page errors', errs);
  await ctx.close();
}
await b.close();
console.log(`UI-BRAIN: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
