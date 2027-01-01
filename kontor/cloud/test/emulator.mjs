// Kleiner Nachbau von Supabase (Anmeldung, Daten, Belege) über der echten Testdatenbank, dazu nachgebaute KI und Stripe.
// Die Server-Funktionen laufen echt in Deno. Nur für Tests.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, generateKeyPairSync, randomUUID } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDb } from './pg.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const read = q => new Promise(r => { const c = []; q.on('data', d => c.push(d)); q.on('end', () => r(Buffer.concat(c))); });
const QI = s => { if (!/^[a-z_]+$/.test(s)) throw Error('name ' + s); return '"' + s + '"'; };

export async function emulator({ port = 5499, app = 5500, dist, fns = true } = {}) {
  const db = await makeDb(), SECRET = 'geheim', E = { db, port, ai: { mode: 'ok', reply: '{"antwort":"Hallo vom Test.","aktionen":[]}', calls: [] }, stripe: { subs: {}, calls: [] }, vapid: JSON.stringify(generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })), offline: false, codes: {}, mails: [], meta: {}, procs: [] };
  const jwt = (sub, exp = 3600) => { const p = b64({ alg: 'HS256' }) + '.' + b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + exp }); return p + '.' + createHmac('sha256', SECRET).update(p).digest('base64url'); };
  const who = t => { const [h, p, s] = String(t).split('.'); if (!s || createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url') !== s) return null; const o = JSON.parse(Buffer.from(p, 'base64url')); return o.exp * 1000 > Date.now() ? o.sub : null; };
  const refresh = new Map();
  const userO = u => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: E.meta[u.email] || {}, created_at: u.created_at });
  const session = u => { const r = randomUUID(); refresh.set(r, u.id); return { access_token: jwt(u.id), refresh_token: r, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: userO(u) }; };
  const byId = async id => (await db.query('select * from auth.users where id=$1', [id])).rows[0];

  async function rest(q, url, role, uid, body) {
    const t = url.pathname.split('/').slice(3), P = [], par = v => '$' + P.push(v);
    if (t[0] === 'rpc') { const a = JSON.parse(body || '{}'), k = Object.keys(a); const r = await db.as(role, uid, `select public.${QI(t[1])}(${k.map(x => QI(x) + '=>' + par(a[x] && typeof a[x] === 'object' ? JSON.stringify(a[x]) : a[x])).join(',')}) v`, P); const v = r.rows[0].v; return [200, v === '' ? null : v]; }
    const tb = 'public.' + QI(t[0]), S = url.searchParams, wh = []; let tail = '';
    const col = c => c.includes('->>') ? QI(c.split('->>')[0]) + `->>'${c.split('->>')[1].replace(/\W/g, '')}'` : QI(c);
    const cols = (S.get('select') || '*').split(',').map(c => c === '*' ? '*' : QI(c)).join(',');
    for (const [k, v] of S) {
      if (['select', 'on_conflict', 'columns'].includes(k)) continue;
      if (k === 'order') { tail += ' order by ' + v.split(',').map(o => QI(o.split('.')[0]) + (o.includes('.desc') ? ' desc' : '')).join(','); continue; }
      if (k === 'limit') { tail += ' limit ' + parseInt(v); continue; }
      const i = v.indexOf('.'), op = v.slice(0, i), val = v.slice(i + 1);
      if (op === 'in') wh.push(`${col(k)} in (${val.slice(1, -1).split(',').map(x => par(x.replace(/^"|"$/g, ''))).join(',')})`);
      else wh.push(`${col(k)} ${{ eq: '=', lt: '<', gte: '>=', like: 'like' }[op]} ${par(op === 'like' ? val.replace(/\*/g, '%') : val)}`);
    }
    const W = wh.length ? ' where ' + wh.join(' and ') : '', rep = String(q.headers.prefer || '').includes('representation');
    const v = x => par(x && typeof x === 'object' ? JSON.stringify(x) : x);
    if (q.method === 'GET') { const r = await db.as(role, uid, `select ${cols} from ${tb}${W}${tail}`, P); return [200, r.rows]; }
    if (q.method === 'DELETE') { await db.as(role, uid, `delete from ${tb}${W}`, P); return [204, null]; }
    const d = JSON.parse(body), row = Array.isArray(d) ? d[0] : d, k = Object.keys(row);
    if (q.method === 'PATCH') { const set = k.map(c => QI(c) + '=' + v(row[c])).join(','); const r = await db.as(role, uid, `update ${tb} set ${set}${W}${rep ? ' returning ' + cols : ''}`, P); return [200, rep ? r.rows : null]; }
    const up = String(q.headers.prefer || '').includes('merge-duplicates'), pk = { docs: 'user_id,id', pub: 'biz_id' }[t[0]];
    await db.as(role, uid, `insert into ${tb}(${k.map(QI).join(',')}) values(${k.map(c => v(row[c])).join(',')})${up ? ` on conflict(${pk}) do update set ${k.map(c => QI(c) + '=excluded.' + QI(c)).join(',')}` : ''}`, P); return [201, null];
  }
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const FP = { kora: port + 11, abo: port + 12, 'stripe-webhook': port + 13, konto: port + 14, push: port + 15 };
  const srv = http.createServer(async (q, r) => {
    const send = (s, o, h = {}) => { r.writeHead(s, { ...cors, 'content-type': 'application/json', ...h }); r.end(o == null ? '' : Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
    if (q.method === 'OPTIONS') { r.writeHead(204, { ...cors, 'access-control-allow-headers': q.headers['access-control-request-headers'] || '*' }); r.end(); return; }
    if (E.offline) { r.destroy(); return; }
    const url = new URL(q.url, 'http://x'), body = await read(q), p = url.pathname, tok = String(q.headers.authorization || '').replace('Bearer ', '');
    try {
      const role = tok === 'test-service' ? 'service_role' : who(tok) ? 'authenticated' : 'anon', uid = role === 'authenticated' ? who(tok) : null;
      if (p.startsWith('/functions/v1/')) {
        const n = p.split('/')[3]; // keine Vorprüfung: die Funktion muss die Anmeldung selbst prüfen
        const f = http.request({ port: FP[n], method: q.method, headers: { ...q.headers, host: 'x' } }, z => { r.writeHead(z.statusCode, { ...z.headers, ...cors }); z.pipe(r); }); f.on('error', () => send(502, {})); r.on('close', () => f.destroy()); f.end(body); return;
      }
      if (tok && tok !== 'test-anon' && role === 'anon') return send(401, { code: 'PGRST301', message: 'JWT expired' });
      if (p.startsWith('/rest/v1/')) { const [s, o] = await rest(q, url, role, uid, body.toString()); if (Array.isArray(o) && /pgrst\.object/.test(q.headers.accept || '')) return o.length === 1 ? send(200, o[0]) : send(406, { code: 'PGRST116', message: 'rows' }); return send(s, o); }
      const mailUser = async m => (await db.query('select * from auth.users where email=$1', [m])).rows[0];
      if (p === '/auth/v1/otp') { const d = JSON.parse(body); if (E.mailLimit) return send(429, { error_code: 'over_email_send_rate_limit', code: 429, msg: 'x' }); if (!await mailUser(d.email)) { await db.newUser(d.email, null); E.meta[d.email] = d.data; } E.codes[d.email] = String(100000 + Math.floor(Math.random() * 9e5)); E.mails.push(d.email); return send(200, {}); }
      if (p === '/auth/v1/verify') { const d = JSON.parse(body); if (d.type !== 'email' || !d.token || E.codes[d.email] !== d.token) return send(403, { error_code: 'otp_expired', code: 403, msg: 'x' }); delete E.codes[d.email]; return send(200, session(await mailUser(d.email))); }
      if (p === '/auth/v1/authorize') { const S = url.searchParams, m = S.get('provider') + '@x.de'; if (E.oauthFail) { r.writeHead(302, { location: S.get('redirect_to') + '#error=access_denied&error_code=x' }); r.end(); return; } if (!await mailUser(m)) await db.newUser(m, null); const s = session(await mailUser(m)); r.writeHead(302, { location: S.get('redirect_to') + `#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=3600&refresh_token=${s.refresh_token}&token_type=bearer` }); r.end(); return; }
      if (p === '/auth/v1/token') {
        const d = JSON.parse(body); if (url.searchParams.get('grant_type') === 'refresh_token') { const u = refresh.get(d.refresh_token), x = u && await byId(u); return x ? send(200, session(x)) : send(400, { error_code: 'refresh_token_not_found', code: 400, msg: 'x' }); }
        const u = (await db.query('select * from auth.users where email=$1 and pw=$2', [d.email, d.password])).rows[0]; return u ? send(200, session(u)) : send(400, { error_code: 'invalid_credentials', code: 400, msg: 'x' });
      }
      if (p === '/auth/v1/user') { if (!uid || !await byId(uid)) return send(403, { error_code: 'user_not_found', code: 403, msg: 'x' }); if (q.method === 'PUT') { const d = JSON.parse(body); if (d.data) { const u = await byId(uid); E.meta[u.email] = { ...E.meta[u.email], ...d.data }; } if (d.password) await db.query('update auth.users set pw=$1 where id=$2', [d.password, uid]); } return send(200, userO(await byId(uid))); }
      if (p === '/auth/v1/logout') return send(204, null);
      if (p.startsWith('/auth/v1/admin/users/') && role === 'service_role') { await db.query('delete from auth.users where id=$1', [p.split('/').pop()]); return send(200, {}); }
      if (p.startsWith('/storage/v1/object')) {
        const s = p.split('/').slice(4), list = s[0] === 'list', name = s.slice(1).filter((x, i) => !(i === 0 && x === 'belege')).join('/');
        if (list) { const d = JSON.parse(body), rs = await db.as(role, uid, `select id,name from storage.objects where bucket_id='belege' and name like $1 limit ${Math.min(1000, Number(d.limit) || 100)}`, [d.prefix + '/%']); return send(200, rs.rows.map(x => ({ id: x.id, name: x.name.split('/').pop() }))); }
        if (q.method === 'POST') { let buf = body, mime = q.headers['content-type']; const m = /boundary=(.+)$/.exec(mime || ''); if (m) { const f = await new Response(body, { headers: { 'content-type': mime } }).formData(); for (const x of f.values()) if (typeof x === 'object') { buf = Buffer.from(await x.arrayBuffer()); mime = x.type; } } const nm = s[0] === 'belege' ? s.slice(1).join('/') : name; await db.as(role, uid, `insert into storage.objects(bucket_id,name,body,mime) values('belege',$1,$2,$3)`, [nm, buf, mime]); return send(200, { Key: nm, Id: randomUUID() }); }
        if (q.method === 'DELETE') { const d = JSON.parse(body); for (const n of d.prefixes) await db.as(role, uid, `delete from storage.objects where name=$1`, [n]); return send(200, []); }
        const nm = p.slice(p.indexOf('/belege/') + 8), x = (await db.as(role, uid, 'select body,mime from storage.objects where name=$1', [nm])).rows[0]; return x ? send(200, Buffer.from(x.body), { 'content-type': x.mime }) : send(400, { statusCode: '404', error: 'not_found', message: 'x' });
      }
      send(404, { message: p });
    } catch (e) { send(e.code === '42501' ? 403 : e.code === '23505' ? 409 : 400, { code: e.code, message: e.message }); }
  });
  // ---------- nachgebaute KI ----------
  const ai = http.createServer(async (q, r) => {
    const d = JSON.parse((await read(q)).toString() || '{}'), A = E.ai; A.calls.push({ d, beta: q.headers['anthropic-beta'], url: q.url });
    if (A.mode === '429') { r.writeHead(429, { 'content-type': 'application/json', 'x-should-retry': 'false' }); r.end('{"type":"error","error":{"type":"rate_limit_error","message":"x"}}'); return; }
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (t, o) => r.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...o })}\n\n`);
    ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: d.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 } } });
    if (A.mode !== 'leer') { ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); for (const c of A.reply.match(/[\s\S]{1,12}/g)) { ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: c } }); await new Promise(z => setTimeout(z, 8)); if (A.mode === 'abriss') { r.destroy(); return; } } ev('content_block_stop', { index: 0 }); }
    ev('message_delta', { delta: { stop_reason: A.mode === 'refusal' ? 'refusal' : 'end_turn', stop_sequence: null }, usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 } }); ev('message_stop', {}); r.end();
  });
  // ---------- nachgebautes Stripe ----------
  const st = http.createServer(async (q, r) => {
    const f = Object.fromEntries(new URLSearchParams((await read(q)).toString())), p = q.url; E.stripe.calls.push({ m: q.method, p, f }); const s = o => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (p === '/v1/customers') return s({ id: 'cus_1', object: 'customer' });
    const u = new URL(p, 'http://x'), C = E.stripe.sessions ||= [], idem = E.stripe.idem ||= {};
    if (u.pathname === '/v1/checkout/sessions' && q.method === 'GET') return s({ object: 'list', has_more: false, data: C.filter(x => x.customer === u.searchParams.get('customer') && (!u.searchParams.get('status') || x.status === u.searchParams.get('status'))).slice().reverse() });
    if (p === '/v1/checkout/sessions') { const k = q.headers['idempotency-key']; if (k && idem[k]) return s(idem[k]); const x = { id: 'cs_' + (C.length + 1), object: 'checkout.session', status: 'open', customer: f.customer, metadata: { plan: f['metadata[plan]'], price: f['metadata[price]'] }, url: `http://127.0.0.1:${app}/?abo=ok` }; C.push(x); if (k) idem[k] = x; return s(x); }
    const ex = /^\/v1\/checkout\/sessions\/(\w+)\/expire/.exec(p); if (ex) { const x = C.find(c => c.id === ex[1]); x.status = 'expired'; return s(x); }
    if (u.pathname === '/v1/subscriptions' && q.method === 'GET') return s({ object: 'list', has_more: false, data: Object.values(E.stripe.subs).filter(x => x.customer === u.searchParams.get('customer')) });
    if (p === '/v1/billing_portal/sessions') return s({ id: 'bps_1', object: 'billing_portal.session', url: `http://127.0.0.1:${app}/?portal=1` });
    const m = /^\/v1\/subscriptions\/(\w+)/.exec(p); if (m) { const x = E.stripe.subs[m[1]]; if (q.method === 'DELETE') { x.status = 'canceled'; x.ended_at = Math.floor(Date.now() / 1000); } return s(x); }
    r.writeHead(404); r.end('{}');
  });
  E.sub = (id, o = {}) => { const n = Math.floor(Date.now() / 1000); return E.stripe.subs[id] = { id, object: 'subscription', customer: 'cus_1', status: 'active', cancel_at_period_end: false, cancel_at: null, ended_at: null, items: { data: [{ current_period_start: n, current_period_end: n + 30 * 86400, price: { id: 'price_pro' } }] }, ...o }; };
  E.hook = async (id, type = 'customer.subscription.updated', created = Math.floor(Date.now() / 1000), secret = 'whsec_test') => { const b = JSON.stringify({ id: 'evt_' + randomUUID(), object: 'event', type, created, data: { object: { id } } }), t = Math.floor(Date.now() / 1000); return fetch(`http://127.0.0.1:${port}/functions/v1/stripe-webhook`, { method: 'POST', body: b, headers: { 'stripe-signature': `t=${t},v1=${createHmac('sha256', secret).update(t + '.' + b).digest('hex')}` } }); };
  const MT = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  const csp = dist && existsSync(join(dist, '_headers')) ? /Content-Security-Policy: (.+)/.exec(readFileSync(join(dist, '_headers'), 'utf8'))[1] : '';
  const web = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(dist, p === '/' ? 'index.html' : p); if (!f.startsWith(dist) || !existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MT[extname(f)] || 'application/octet-stream', 'content-security-policy': csp }); r.end(readFileSync(f)); });
  // ---------- nachgebauter Push-Dienst ----------
  E.push = { mode: {}, got: [] };
  const pu = http.createServer(async (q, r) => { const body = await read(q), m = E.push.mode[q.url]; E.push.got.push({ url: q.url, h: q.headers, body }); r.writeHead(Array.isArray(m) ? m.shift() || 201 : m || 201); r.end(); });
  const lis = (s, p) => new Promise(z => s.listen(p, '127.0.0.1', z)); await lis(srv, port); await lis(ai, port + 21); await lis(st, port + 22); await lis(pu, port + 23); if (dist) await lis(web, app);
  process.on('exit', () => E.procs.forEach(c => c.kill('SIGKILL')));
  if (fns) {
    const env = { ...process.env, NO_COLOR: '1', APP_URL: `http://127.0.0.1:${app}`, SUPABASE_URL: `http://127.0.0.1:${port}`, SUPABASE_SERVICE_ROLE_KEY: 'test-service', ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: `http://127.0.0.1:${port + 21}`, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test', VAPID_JWK: E.vapid, PUSH_KEY: 'pk_test', PUSH_TEST: `http://127.0.0.1:${port + 23}`, STRIPE_API_BASE: `http://127.0.0.1:${port + 22}`, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    for (const [n, p] of Object.entries(FP)) { const c = spawn(join(root, 'node_modules/.bin/deno'), ['run', '--no-prompt', '--allow-net', '--allow-env', '--config', join(root, 'supabase/functions/deno.json'), join(root, 'supabase/functions', n, 'index.ts')], { env: { ...env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${p}`, DENO_NO_UPDATE_CHECK: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }); c.log = ''; c.stderr.on('data', d => { c.log += d; }); c.stdout.on('data', d => { c.log += d; }); E.procs.push(c); c.fn = n; }
    const t0 = Date.now(); for (const [n, p] of Object.entries(FP)) while (true) { try { await fetch(`http://127.0.0.1:${p}/`, { method: 'OPTIONS' }); break; } catch { if (Date.now() - t0 > 25000) throw Error('Funktion startet nicht: ' + n + '\n' + E.procs.find(c => c.fn === n).log); await new Promise(z => setTimeout(z, 200)); } }
  }
  await db.query(`update public.plans set stripe_price='price_'||id where active`);
  E.close = () => { E.procs.forEach(c => c.kill()); for (const s of [srv, ai, st, pu, web]) s.close(); };
  E.jwt = jwt; return E;
}
