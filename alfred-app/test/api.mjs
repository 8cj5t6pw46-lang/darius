// End-to-end API test against `wrangler pages dev` (port 8788) + test/mock.mjs (port 8790).
import crypto from 'node:crypto';
const B = 'http://127.0.0.1:8788', M = 'http://127.0.0.1:8790';
let cookie = '', fails = 0, passes = 0;
const ok = (cond, name, extra) => { if (cond) passes++; else { fails++; console.log('FAIL', name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); } };
async function call(method, path, body, { origin = true, headers = {} } = {}) {
  const r = await fetch(B + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(origin ? { origin: B } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined, redirect: 'manual' });
  const sc = r.headers.get('set-cookie'); if (sc) { const v = sc.split(';')[0]; cookie = v.endsWith('=') ? '' : v; }
  const ct = r.headers.get('content-type') || '';
  if (ct.includes('event-stream')) {
    const text = await r.text(); const events = [];
    for (const chunk of text.split('\n\n')) { const m = chunk.match(/^event: (\w+)\ndata: (.*)$/s); if (m) events.push([m[1], JSON.parse(m[2])]); }
    return { status: r.status, events, text: events.filter(e => e[0] === 'text').map(e => e[1].t).join('') };
  }
  return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text() };
}
const mlog = async () => (await fetch(M + '/__log')).json();
const mreset = () => fetch(M + '/__reset');
const sign = (payload, secret = 'whsec_test') => { const t = Math.floor(Date.now() / 1000); const h = crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex'); return `t=${t},v1=${h}`; };
async function webhook(evt, secret) { const raw = JSON.stringify(evt); return call('POST', '/api/billing/webhook', raw, { origin: false, headers: { 'stripe-signature': sign(raw, secret), 'content-type': 'application/json' } }); }

const email = `t${Date.now()}@example.com`, pw = 'correct horse battery';
let r = await call('GET', '/api/status'); ok(r.status === 200 && r.body.ai && r.body.billing && r.body.limits.free === 3, 'status', r.body);
r = await call('POST', '/api/auth/signup', { email: 'nope', password: pw, terms: true }); ok(r.status === 400 && r.body.error.code === 'bad_email', 'bad email');
r = await call('POST', '/api/auth/signup', { email, password: 'short', terms: true }); ok(r.body.error && r.body.error.code === 'weak_password', 'weak pw');
r = await call('POST', '/api/auth/signup', { email, password: pw }); ok(r.body.error && r.body.error.code === 'terms', 'terms required');
r = await call('POST', '/api/auth/signup', { email, password: pw, terms: true, name: 'Darius', lang: 'en' }, { origin: false }); ok(r.status === 403, 'origin check');
r = await call('POST', '/api/auth/signup', { email, password: pw, terms: true, name: 'Darius', lang: 'en' }); ok(r.status === 201 && cookie.startsWith('alfred_s='), 'signup', r);
const myCookie = cookie;
r = await call('POST', '/api/auth/signup', { email, password: pw, terms: true }); ok(r.status === 409, 'duplicate email'); cookie = myCookie;
r = await call('GET', '/api/me'); ok(r.status === 200 && r.body.plan === 'free' && r.body.usage.used === 0 && r.body.usage.limit === 3 && !('pass_hash' in r.body), 'me', r.body);

await mreset();
r = await call('POST', '/api/chat', { message: 'Hello Alfred' });
ok(r.status === 200 && r.events[0][0] === 'meta' && r.text.includes('Hello Alfred') && r.events.find(e => e[0] === 'done')?.[1].usage.used === 1, 'chat 1', r.events);
const chatId = r.events[0][1].chat_id;
let L = await mlog(); let q = L[0].body;
const ctx0 = q.messages[0].content[0].text;
ok(q.model === 'claude-haiku-5-5' && !L[0].headers.beta && q.max_tokens === 2048 && q.output_config.effort === 'medium' && q.cache_control.type === 'ephemeral' && q.tools.map(t => t.name).join() === 'remember,forget,search_chats,calculate' && q.tools.every(t => t.eager_input_streaming === true) && !q.system.includes('Darius') && ctx0.startsWith('<alfred-context>') && ctx0.includes('Darius') && /Now: \w+day/.test(ctx0) && ctx0.includes('do not remember anything') && q.messages[0].content.at(-1).text === 'Hello Alfred' && !('fallbacks' in q), 'free request shape', { model: q.model, beta: L[0].headers.beta, tools: q.tools.map(t => t.name || t.type) });

await mreset();
r = await call('POST', '/api/chat', { chat_id: chatId, message: 'Second message' });
L = await mlog(); q = L[0].body;
ok(r.events.some(e => e[0] === 'done') && q.messages.length === 3 && q.messages[0].content.at(-1).text === 'Hello Alfred' && q.messages[0].content[0].text === ctx0 && q.messages[1].role === 'assistant' && q.system === (await mlog())[0].body.system, 'history replayed unchanged', q.messages.map(m => m.role));
ok(q.messages[2].content[0].text.includes('Now:') && !q.messages[2].content[0].text.includes('remember anything'), 'memory not repeated when unchanged', q.messages[2].content[0].text);

r = await call('POST', '/api/chat', { chat_id: chatId, message: 'fail-now please' });
ok(r.events.at(-1)[0] === 'error' && r.events.at(-1)[1].code === 'ai_error', 'api error event', r.events);
r = await call('GET', '/api/me'); ok(r.body.usage.used === 2, 'failed message refunded', r.body.usage);

await mreset();
r = await call('POST', '/api/chat', { message: 'Please remember that I like short answers' });
L = await mlog();
ok(r.events.some(e => e[0] === 'remembered') && L.length === 2 && L[1].body.messages.at(-1).content[0].type === 'tool_result' && r.text.includes('Noted'), 'remember tool loop', r.events.map(e => e[0]));
r = await call('GET', '/api/memory'); ok(r.body.memory === '- Prefers short answers', 'memory saved', r.body);
r = await call('POST', '/api/chat', { message: 'remember my card' });
ok(r.status === 429 && r.body.error.code === 'limit_reached', 'daily limit', r.body);

r = await call('GET', '/api/chats'); ok(r.body.chats.length === 2, 'chat list', r.body);
r = await call('GET', '/api/chats/' + chatId); ok(r.body.messages.length === 4 && r.body.messages[0].role === 'user' && r.body.messages[1].text.includes('Hello Alfred'), 'chat history view', r.body.messages);
r = await call('PUT', '/api/memory', { memory: 'x'.repeat(4001) }); ok(r.status === 400, 'memory too long');
r = await call('PUT', '/api/memory', { memory: '- Lives in Kaiserslautern\n- Prefers short answers' }); ok(r.body.ok, 'memory edit');

// Billing
r = await call('POST', '/api/billing/checkout', {}); ok(r.status === 400 && r.body.error.code === 'consent', 'checkout needs consent');
await mreset();
r = await call('POST', '/api/billing/checkout', { start_now: true }); L = await mlog();
ok(r.body.url && L[0].form.includes('mode=subscription') && L[0].form.includes('price_test') && L[0].form.includes('client_reference_id=u_'), 'checkout session', L[0]);
const uid = decodeURIComponent(L[0].form.match(/client_reference_id=([^&]+)/)[1]);
r = await webhook({ id: 'evt_bad_' + Date.now(), type: 'checkout.session.completed', data: { object: {} } }, 'whsec_wrong'); ok(r.status === 400, 'webhook bad signature');
const done = { id: 'evt_1_' + Date.now(), type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: uid, customer: 'cus_1', subscription: 'sub_1' } } };
r = await webhook(done); ok(r.status === 200, 'webhook ok', r.body);
r = await webhook(done); ok(r.body.duplicate === true, 'webhook idempotent', r.body);
r = await call('GET', '/api/me'); ok(r.body.plan === 'pro' && r.body.usage.limit === 200 && r.body.has_billing, 'now pro', r.body);
r = await call('POST', '/api/billing/portal', {}); ok(r.body.url && r.body.url.includes('portal'), 'portal');
r = await call('POST', '/api/billing/checkout', { start_now: true }); ok(r.status === 409, 'already pro');

await mreset();
r = await call('POST', '/api/chat', { message: 'search the price of a ceramic coating' }); L = await mlog(); q = L[0].body;
ok(q.model === 'claude-sonnet-5-5' && L[0].headers.beta === 'server-side-fallback-2026-07-01' && q.fallbacks === 'default' && q.tools.some(t => t.type === 'web_search_20260318') && q.tools.some(t => t.type === 'web_fetch_20260318') && q.output_config.effort === 'medium' && q.max_tokens === 8192 && q.messages.at(-1).content[0].text.includes('Kaiserslautern') && q.system.includes('web_fetch'), 'pro request shape', { model: q.model, beta: L[0].headers.beta, fb: q.fallbacks });
ok(r.events.some(e => e[0] === 'sources' && e[1].list[0].url === 'https://example.com/price'), 'sources event', r.events.map(e => e[0]));
const proChat = r.events[0][1].chat_id;
await mreset();
r = await call('POST', '/api/chat', { message: 'pause-me and look this up' }); L = await mlog();
ok(L.length === 2 && L[1].body.container === 'cont_1' && L[1].body.messages.at(-1).role === 'assistant' && r.events.some(e => e[0] === 'done'), 'pause_turn resumed with container', L.map(x => x.body.container));
r = await call('POST', '/api/chat', { message: 'refuse-me' }); ok(r.events.some(e => e[0] === 'notice' && e[1].code === 'refusal'), 'refusal notice');
r = await call('POST', '/api/chat', { message: 'remember my card number' }); r = await call('GET', '/api/memory');
ok(!r.body.memory.includes('4111'), 'sensitive fact not saved', r.body);
await mreset();
r = await call('POST', '/api/chat', { chat_id: chatId, message: 'Free chat continued on Pro' }); L = await mlog();
ok(r.events.some(e => e[0] === 'done') && L[0].body.model === 'claude-haiku-5-5', 'old free chat keeps its model', L[0] && L[0].body.model);

r = await call('DELETE', '/api/me', { password: pw }); ok(r.status === 409 && r.body.error.code === 'cancel_first', 'delete blocked while pro');
r = await webhook({ id: 'evt_2_' + Date.now(), type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: { user_id: uid } } } });
r = await call('GET', '/api/me'); ok(r.body.plan === 'free' && r.body.subscription === 'canceled', 'back to free', r.body);
r = await call('POST', '/api/chat', { chat_id: proChat, message: 'hi' }); ok(r.status === 409 && r.body.error.code === 'plan_changed', 'pro chat blocked on free');

r = await call('GET', '/api/me/export'); ok(r.status === 200 && r.body.chats.length >= 4 && r.body.memory.includes('Kaiserslautern') && !JSON.stringify(r.body).includes('pass_hash'), 'export', Object.keys(r.body));
r = await call('DELETE', '/api/chats/' + proChat); ok(r.body.ok, 'delete chat');
r = await call('GET', '/api/chats/' + proChat); ok(r.status === 404, 'chat gone');

r = await call('POST', '/api/auth/logout', {}); r = await call('GET', '/api/me'); ok(r.status === 401, 'logged out');
r = await call('POST', '/api/auth/login', { email, password: 'wrong password!' }); ok(r.status === 401 && r.body.error.code === 'wrong_login', 'wrong login');
r = await call('POST', '/api/auth/login', { email: email.toUpperCase(), password: pw }); ok(r.status === 200, 'login (email case-insensitive)');
r = await call('DELETE', '/api/me', { password: 'nope nope nope' }); ok(r.status === 401, 'delete needs password');
r = await call('DELETE', '/api/me', { password: pw }); ok(r.status === 200, 'account deleted');
r = await call('POST', '/api/auth/login', { email, password: pw }); ok(r.status === 401, 'deleted account cannot log in');

const e2 = `rl${Date.now()}@example.com`; let last;
for (let i = 0; i < 9; i++) last = await call('POST', '/api/auth/login', { email: e2, password: 'whatever123' });
ok(last.status === 429, 'login rate limit', last.status);

console.log(`API: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
