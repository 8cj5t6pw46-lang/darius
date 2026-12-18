// End-to-end test: email confirmation, password reset, password change, admin view and its actions.
// Runs against `wrangler pages dev` (port 8788) + test/mock.mjs (port 8790), on a fresh local database.
import crypto from 'node:crypto';
const B = 'http://127.0.0.1:8788', M = 'http://127.0.0.1:8790';
let fails = 0, passes = 0;
const ok = (cond, name, extra) => { if (cond) passes++; else { fails++; console.log('FAIL', name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); } };

// A tiny browser: each "person" keeps their own cookie.
function person() {
  const p = { cookie: '' };
  p.call = async (method, path, body, { origin = true, headers = {} } = {}) => {
    const r = await fetch(B + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(origin ? { origin: B } : {}), ...(p.cookie ? { cookie: p.cookie } : {}), ...headers }, body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) { const v = sc.split(';')[0]; p.cookie = v.endsWith('=') ? '' : v; }
    const ct = r.headers.get('content-type') || '';
    if (ct.includes('event-stream')) { await r.text(); return { status: r.status }; }
    return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text() };
  };
  return p;
}
const mlog = async () => (await fetch(M + '/__log')).json();
const mreset = () => fetch(M + '/__reset');
const mails = async to => (await mlog()).filter(e => e.path === '/emails' && (!to || e.body.to[0] === to));
const tokenOf = (mail, kind) => { const m = mail.body.text.match(new RegExp(`#${kind}=([A-Za-z0-9_-]+)`)); return m && m[1]; };
const sign = raw => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${crypto.createHmac('sha256', 'whsec_test').update(`${t}.${raw}`).digest('hex')}`; };

const run = Date.now(), pw = 'correct horse battery', pw2 = 'a brand new password';
const aEmail = `a${run}@example.com`;
const anon = person(), a = person(), a2 = person(), owner = person(), owner2 = person();

let r = await anon.call('GET', '/api/status'); ok(r.body.mail === true, 'status says mail is set up', r.body);

// --- email confirmation ---
await mreset();
r = await a.call('POST', '/api/auth/signup', { email: aEmail, password: pw, terms: true, name: 'Anna', lang: 'de' }); ok(r.status === 201, 'signup A', r);
await new Promise(res => setTimeout(res, 300));
let mm = await mails(aEmail);
ok(mm.length === 1 && mm[0].auth === 'set' && mm[0].body.from.includes('test@example.com') && /Bestätige/.test(mm[0].body.subject) && mm[0].body.html.includes('#verify='), 'confirmation mail sent in German', mm.map(x => x.body.subject));
const vTok = tokenOf(mm[0], 'verify');
r = await a.call('GET', '/api/me'); ok(r.body.verified === false && r.body.admin === false && !r.body.admin_pending, 'A not verified yet', r.body);
r = await anon.call('POST', '/api/auth/verify', { token: 'x'.repeat(43) }); ok(r.status === 400 && r.body.error.code === 'bad_link', 'bad verify token');
r = await anon.call('POST', '/api/auth/verify', { token: vTok }); ok(r.status === 200, 'verify works without login');
r = await a.call('GET', '/api/me'); ok(r.body.verified === true, 'A verified');
r = await anon.call('POST', '/api/auth/verify', { token: vTok }); ok(r.status === 400, 'verify token works once');
r = await a.call('POST', '/api/auth/send-verify', {}); ok(r.body.already === true, 'resend when already verified');

// --- forgot / reset ---
await mreset();
r = await anon.call('POST', '/api/auth/forgot', { email: `nobody${run}@example.com` }); ok(r.status === 200 && r.body.ok, 'forgot unknown email answers ok');
r = await anon.call('POST', '/api/auth/forgot', { email: aEmail.toUpperCase() }); ok(r.status === 200, 'forgot A');
await new Promise(res => setTimeout(res, 300));
mm = await mails();
ok(mm.length === 1 && mm[0].body.to[0] === aEmail && /zurücksetzen/.test(mm[0].body.subject), 'one reset mail, only to A', mm.map(x => x.body.to));
const rTok = tokenOf(mm[0], 'reset');
const oldCookie = a.cookie;
r = await anon.call('POST', '/api/auth/reset', { token: rTok, password: 'short' }); ok(r.status === 400 && r.body.error.code === 'weak_password', 'reset needs a strong password');
r = await anon.call('POST', '/api/auth/reset', { token: 'y'.repeat(43), password: pw2 }); ok(r.status === 400 && r.body.error.code === 'bad_link', 'reset bad token');
r = await a2.call('POST', '/api/auth/reset', { token: rTok, password: pw2 }); ok(r.status === 200 && a2.cookie.startsWith('alfred_s='), 'reset works and logs in', r);
r = await a2.call('GET', '/api/me'); ok(r.status === 200 && r.body.email === aEmail, 'new session is A');
a.cookie = oldCookie; r = await a.call('GET', '/api/me'); ok(r.status === 401, 'old sessions end after reset');
r = await anon.call('POST', '/api/auth/reset', { token: rTok, password: pw2 }); ok(r.status === 400, 'reset token works once');
r = await a.call('POST', '/api/auth/login', { email: aEmail, password: pw }); ok(r.status === 401, 'old password refused');
r = await a.call('POST', '/api/auth/login', { email: aEmail, password: pw2 }); ok(r.status === 200, 'new password works');
// per-email limit: 3 mails an hour, then silently no more
for (let i = 0; i < 3; i++) await anon.call('POST', '/api/auth/forgot', { email: aEmail });
await new Promise(res => setTimeout(res, 300));
ok((await mails(aEmail)).length === 3, 'at most 3 reset mails an hour per email', (await mails(aEmail)).length);

// --- change password ---
r = await a.call('POST', '/api/me/password', { current: 'wrong password!', password: pw }); ok(r.status === 401, 'change pw needs current');
r = await a.call('POST', '/api/me/password', { current: pw2, password: 'short' }); ok(r.status === 400, 'change pw needs strong new one');
r = await a.call('POST', '/api/me/password', { current: pw2, password: pw }); ok(r.status === 200, 'change pw');
r = await a2.call('GET', '/api/me'); ok(r.status === 401, 'other devices logged out after change');
r = await a.call('GET', '/api/me'); ok(r.status === 200, 'this device stays logged in');

// --- admin access ---
r = await a.call('GET', '/api/admin/stats'); ok(r.status === 403, 'non-admin gets 403');
r = await anon.call('GET', '/api/admin/stats'); ok(r.status === 401, 'logged out gets 401');
r = await a.call('POST', '/api/admin/claim', { code: 'test-admin-code-123' }); ok(r.status === 403, 'claim refused for an email not in ADMIN_EMAILS');
await mreset();
r = await owner.call('POST', '/api/auth/signup', { email: 'owner@example.com', password: pw, terms: true, name: 'Darius' }); ok(r.status === 201, 'owner signup (fresh database)', r);
r = await owner.call('GET', '/api/me'); ok(r.body.admin === false && r.body.admin_pending && r.body.admin_pending.code === true, 'owner is admin-pending until confirmed', r.body);
r = await owner.call('GET', '/api/admin/stats'); ok(r.status === 403, 'unconfirmed owner cannot open admin');
await new Promise(res => setTimeout(res, 300));
await anon.call('POST', '/api/auth/verify', { token: tokenOf((await mails('owner@example.com'))[0], 'verify') });
r = await owner.call('GET', '/api/me'); ok(r.body.admin === true, 'confirmed owner is admin');

// some AI use by A, for the numbers
await mreset();
await a.call('POST', '/api/chat', { message: 'Hello' });
await a.call('POST', '/api/chat', { message: 'search the price' });
r = await owner.call('GET', '/api/admin/stats');
const st = r.body;
ok(r.status === 200 && st.users.total >= 2 && st.setup.mail && st.today.messages >= 2 && st.days.length === 30 && st.days.at(-1).messages >= 2, 'stats numbers', st && { users: st.users, today: st.today });
const haiku = (st.cost.models || []).find(m => m.model === 'claude-haiku-5-5');
ok(haiku && haiku.requests >= 2 && haiku.searches >= 1 && haiku.usd > 0 && st.cost.month_usd > 0 && st.today.usd > 0, 'AI cost tracked per model', st.cost);
ok(!JSON.stringify(st).includes('Hello'), 'stats contain no chat text');

r = await owner.call('GET', '/api/admin/users?q=' + encodeURIComponent(aEmail));
const ua = r.body.users && r.body.users[0];
ok(r.status === 200 && r.body.users.length === 1 && ua.today >= 2 && ua.verified && ua.chats >= 2 && ua.name === 'Anna', 'user list search', r.body);
ok(ua && !('pass_hash' in ua) && !('memory' in ua) && !('stripe_customer_id' in ua), 'user list hides secrets and memory');
r = await owner.call('GET', '/api/admin/users?filter=unverified&q=' + encodeURIComponent(aEmail)); ok(r.body.users.length === 0, 'filter unverified');
r = await owner.call('GET', '/api/admin/users?q=%25'); ok(r.status === 200 && r.body.users.length === 0, 'search escapes % wildcard');

// --- admin actions ---
const act = (action, extra = {}, who = owner, id = ua.id) => who.call('POST', '/api/admin/users/' + id, { action, ...extra });
r = await act('set_plan', { plan: 'pro' }, a); ok(r.status === 403, 'actions need admin');
r = await act('set_plan', { plan: 'pro' }); ok(r.status === 200, 'give Pro');
r = await a.call('GET', '/api/me'); ok(r.body.plan === 'pro' && r.body.usage.limit === 200, 'A is Pro now', r.body);
r = await act('set_plan', { plan: 'free' }); r = await a.call('GET', '/api/me'); ok(r.body.plan === 'free', 'remove Pro');
r = await act('reset_usage'); r = await a.call('GET', '/api/me'); ok(r.body.usage.used === 0, 'give back today’s messages');
r = await act('block'); ok(r.status === 200, 'block');
r = await a.call('GET', '/api/me'); ok(r.status === 401, 'blocked user is logged out');
r = await a.call('POST', '/api/auth/login', { email: aEmail, password: pw }); ok(r.status === 403 && r.body.error.code === 'blocked', 'blocked user cannot log in');
await mreset(); await anon.call('POST', '/api/auth/forgot', { email: `x${run}@example.com` });
r = await act('reset_link'); ok(r.status === 409, 'no reset link while blocked');
r = await act('unblock'); r = await a.call('POST', '/api/auth/login', { email: aEmail, password: pw }); ok(r.status === 200, 'unblock');
r = await act('reset_link'); ok(r.status === 200 && /\/#reset=[A-Za-z0-9_-]{40,}$/.test(r.body.link), 'reset link for support', r.body);
const link = r.body.link.split('#reset=')[1];
r = await anon.call('POST', '/api/auth/reset', { token: link, password: pw2 }); ok(r.status === 200, 'support reset link works');
await mreset(); r = await act('send_reset'); await new Promise(res => setTimeout(res, 100));
ok(r.status === 200 && (await mails(aEmail)).length === 1, 'email reset link from admin');
r = await act('block', {}, owner, (await owner.call('GET', '/api/admin/users?q=owner%40example.com')).body.users[0].id); ok(r.status === 400, 'cannot block yourself');
r = await act('fly'); ok(r.status === 400, 'unknown action');
r = await act('block', {}, owner, 'u_nope'); ok(r.status === 404, 'unknown user');
// a paying user cannot be set to Free by hand
const evt = { id: 'evt_adm_' + run, type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: ua.id, customer: 'cus_adm' + run, subscription: 'sub_adm' + run } } };
const raw = JSON.stringify(evt);
await anon.call('POST', '/api/billing/webhook', raw, { origin: false, headers: { 'stripe-signature': sign(raw), 'content-type': 'application/json' } });
r = await act('set_plan', { plan: 'free' }); ok(r.status === 409 && r.body.error.code === 'paid_sub', 'paid Pro is managed in Stripe', r.body);
r = await owner.call('GET', '/api/admin/stats');
ok(r.body.users.paying >= 1 && r.body.income.monthly_eur >= 9.99, 'income estimate counts paying Pro', r.body.income);
const actions = r.body.log.map(l => l.action);
ok(['set_plan', 'block', 'unblock', 'reset_link', 'send_reset', 'reset_usage'].every(x => actions.includes(x)) && r.body.log[0].admin_email === 'owner@example.com', 'admin log', actions);

// --- admin via code (no email) ---
r = await owner2.call('POST', '/api/auth/signup', { email: 'owner2@example.com', password: pw, terms: true }); ok(r.status === 201, 'owner2 signup');
r = await owner2.call('POST', '/api/admin/claim', { code: 'wrong-code-000000' }); ok(r.status === 401, 'wrong admin code');
r = await owner2.call('POST', '/api/admin/claim', { code: 'test-admin-code-123' }); ok(r.status === 200, 'admin code unlocks');
r = await owner2.call('GET', '/api/me'); ok(r.body.admin === true && r.body.verified === true, 'owner2 is admin');

// deleting an account removes its email from the admin log
r = await a.call('POST', '/api/auth/login', { email: aEmail, password: pw2 });
const cancel = JSON.stringify({ id: 'evt_cx_' + run, type: 'customer.subscription.deleted', data: { object: { id: 'sub_adm' + run, customer: 'cus_adm' + run, status: 'canceled' } } });
await anon.call('POST', '/api/billing/webhook', cancel, { origin: false, headers: { 'stripe-signature': sign(cancel), 'content-type': 'application/json' } });
r = await a.call('DELETE', '/api/me', { password: pw2 }); ok(r.status === 200, 'A deletes account', r.body);
r = await owner.call('GET', '/api/admin/stats'); ok(!JSON.stringify(r.body.log).includes(aEmail) && JSON.stringify(r.body.log).includes('(deleted account)'), 'admin log forgets deleted email');

console.log(`ACCOUNT: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
