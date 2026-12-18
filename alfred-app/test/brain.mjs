// End-to-end test of Alfred's brain: context per message, memory changes, forget, past-chat search,
// calculator, photos, chat titles and stopping an answer. Needs `npm run dev` + `npm run mock`.
const B = 'http://127.0.0.1:8788', M = 'http://127.0.0.1:8790';
let fails = 0, passes = 0;
const ok = (cond, name, extra) => { if (cond) passes++; else { fails++; console.log('FAIL', name, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ''); } };
function person() {
  const p = { cookie: '' };
  p.call = async (method, path, body) => {
    const r = await fetch(B + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: B, ...(p.cookie ? { cookie: p.cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) p.cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    if (ct.includes('event-stream')) {
      const text = await r.text(), events = [];
      for (const chunk of text.split('\n\n')) { const m = chunk.match(/^event: (\w+)\ndata: (.*)$/s); if (m) events.push([m[1], JSON.parse(m[2])]); }
      return { status: r.status, events, text: events.filter(e => e[0] === 'text').map(e => e[1].t).join('') };
    }
    return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text() };
  };
  return p;
}
const mlog = async () => (await fetch(M + '/__log')).json();
const extra = async () => (await fetch(M + '/__extra')).json();
const mreset = () => fetch(M + '/__reset');
const wait = ms => new Promise(r => setTimeout(r, ms));
const lastTool = L => L.at(-1).body.messages.at(-1).content.find(b => b.type === 'tool_result');

const u = person(), v = person(), run = Date.now();
let r = await u.call('POST', '/api/auth/signup', { email: `brain${run}@example.com`, password: 'correct horse battery', terms: true, name: 'Mia' });
ok(r.status === 201, 'signup');
await v.call('POST', '/api/auth/signup', { email: `brain2${run}@example.com`, password: 'correct horse battery', terms: true, name: 'Ben' });

// Chat titles and the shared system prompt
await mreset();
r = await u.call('POST', '/api/chat', { message: 'My dog is called Bruno and he loves the park' });
const c1 = r.events[0][1].chat_id;
ok(r.events.some(e => e[0] === 'title' && e[1].title === 'Mock chat title' && e[1].chat_id === c1), 'new chat gets a title (quotes and full stop removed)', r.events.map(e => e[0]));
const X = await extra(); ok(X.titles.length === 1 && X.titles[0].model === 'claude-haiku-5-5' && X.titles[0].thinking.type === 'disabled' && X.titles[0].max_tokens === 30, 'title uses the small model', X.titles[0]);
r = await u.call('GET', '/api/chats'); ok(r.body.chats[0].title === 'Mock chat title', 'title stored');
const sysU = (await mlog())[0].body.system;
await mreset(); await v.call('POST', '/api/chat', { message: 'Hi' });
ok((await mlog())[0].body.system === sysU, 'same system prompt for every user (cache can be shared)');
await mreset(); r = await u.call('POST', '/api/chat', { chat_id: c1, message: 'And one more' });
ok(!r.events.some(e => e[0] === 'title') && (await extra()).titles.length === 0, 'no new title for an existing chat');

// Tests allow 3 free messages a day: the owner (created by test/account.mjs) gives Mia Pro.
const owner = person();
r = await owner.call('POST', '/api/auth/login', { email: 'owner@example.com', password: 'correct horse battery' });
ok(r.status === 200, 'owner login (run test/account.mjs first)', r.body);
const miaId = (await owner.call('GET', '/api/admin/users?q=' + encodeURIComponent(`brain${run}@`))).body.users[0].id;
r = await owner.call('POST', '/api/admin/users/' + miaId, { action: 'set_plan', plan: 'pro' }); ok(r.status === 200, 'Mia gets Pro');

// Memory: shown again when it changes mid-chat
await u.call('PUT', '/api/memory', { memory: '- Likes tea\n- Lives in Berlin' });
await mreset(); await u.call('POST', '/api/chat', { chat_id: c1, message: 'What do you know about me?' });
let ctx = (await mlog())[0].body.messages.at(-1).content[0].text;
ok(ctx.includes('Likes tea') && ctx.includes('Mia'), 'changed memory reaches the open chat', ctx);

// forget
await mreset(); r = await u.call('POST', '/api/chat', { message: 'forget-tea please' });
ok(r.events.some(e => e[0] === 'status' && e[1].code === 'remembering') && r.events.some(e => e[0] === 'forgot' && e[1].facts[0] === 'Likes tea'), 'forget tool events', r.events.map(e => e[0]));
r = await u.call('GET', '/api/memory'); ok(r.body.memory === '- Lives in Berlin', 'fact forgotten', r.body.memory);
const c2 = (await u.call('GET', '/api/chats')).body.chats[0].id;
await mreset(); await u.call('POST', '/api/chat', { chat_id: c2, message: 'ok' });
ctx = (await mlog())[0].body.messages.at(-1).content[0].text;
ok(!ctx.includes('<memory>'), 'own memory change does not repeat the memory', ctx);

// search_chats
await mreset(); r = await u.call('POST', '/api/chat', { message: 'search-chats Bruno' });
let tr = lastTool(await mlog());
ok(r.events.some(e => e[0] === 'status' && e[1].code === 'recalling') && tr.content.includes('Bruno') && tr.content.includes('Mock chat title') && !tr.content.includes('alfred-context'), 'search_chats finds the earlier chat', tr && tr.content);
await mreset(); await u.call('POST', '/api/chat', { message: 'search-chats zebra' });
ok(lastTool(await mlog()).content.includes('Nothing found'), 'search_chats with no result');
await mreset(); await v.call('POST', '/api/chat', { message: 'search-chats Bruno' });
ok(lastTool(await mlog()).content.includes('Nothing found'), 'search_chats never shows other people’s chats');

// calculate (Ben is free: 3 messages a day in tests, so he goes last for limits)
await mreset(); r = await u.call('POST', '/api/chat', { message: 'calc-me' });
tr = lastTool(await mlog());
ok(r.events.some(e => e[0] === 'status' && e[1].code === 'calculating') && tr.content === 'round(249 * 1.19, 2) = 296.31' && !tr.is_error, 'calculator', tr);

const w = person();
await w.call('POST', '/api/auth/signup', { email: `brain3${run}@example.com`, password: 'correct horse battery', terms: true, name: 'Ola' });
await mreset(); r = await w.call('POST', '/api/chat', { message: 'calc-bad' });
tr = lastTool(await mlog()); ok(tr.is_error === true && /Unknown/.test(tr.content), 'calculator refuses code', tr);

// Photos
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
await mreset(); r = await w.call('POST', '/api/chat', { image: { media_type: 'image/png', data: png } });
let q = (await mlog())[0].body.messages.at(-1);
ok(r.events.some(e => e[0] === 'done'), 'photo-only message answered', r.events.map(e => e[0]));
ok(q.content.length === 2 && q.content[1].type === 'image' && q.content[1].source.data === png, 'photo sent to the model after the context', q.content.map(b => b.type));
const pc = r.events[0][1].chat_id;
r = await w.call('GET', '/api/chats/' + pc);
ok(r.body.messages[0].images[0] === 'data:image/png;base64,' + png && r.body.messages[0].text === '', 'photo shown in chat history', r.body.messages[0]);
r = await w.call('POST', '/api/chat', { message: 'x', image: { media_type: 'image/svg+xml', data: png } }); ok(r.status === 400 && r.body.error.code === 'bad_image', 'svg refused');
r = await w.call('POST', '/api/chat', { message: 'x', image: { media_type: 'image/png', data: 'not base64!' } }); ok(r.status === 400, 'bad base64 refused');
r = await w.call('POST', '/api/chat', { message: 'x', image: { media_type: 'image/jpeg', data: 'A'.repeat(1700000) } }); ok(r.status === 413, 'huge photo refused');

// Stop: the browser goes away mid-answer → nothing stored, message not counted, AI request cancelled
const before = (await w.call('GET', '/api/me')).body.usage.used, chatsBefore = (await w.call('GET', '/api/chats')).body.chats.length;
await mreset();
const ac = new AbortController();
const res = await fetch(B + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', origin: B, cookie: w.cookie }, body: JSON.stringify({ message: 'slow-please' }), signal: ac.signal });
const rd = res.body.getReader(); let got = '';
while (!got.includes('event: text')) got += new TextDecoder().decode((await rd.read()).value);
ac.abort(); await wait(2500);
r = await w.call('GET', '/api/me'); ok(r.body.usage.used === before, 'stopped answer is not counted', [before, r.body.usage.used]);
r = await w.call('GET', '/api/chats'); ok(r.body.chats.length === chatsBefore, 'stopped answer is not stored');
ok((await extra()).aborted.length === 1, 'AI request was cancelled', await extra());

console.log(`BRAIN: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
