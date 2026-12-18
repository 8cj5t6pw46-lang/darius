// Small helpers shared by all API routes. No secrets are ever returned to the browser.
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
export const fail = (status, code, message) => json({ error: { code, message } }, status);

export async function readJson(request, max = 64 * 1024) {
  const text = await request.text();
  if (text.length > max) throw new HttpError(413, 'too_large', 'Request is too large.');
  try { return text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, 'bad_json', 'Invalid JSON.'); }
}
export class HttpError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
export const route = handler => async ctx => {
  try { return await handler(ctx); }
  catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.code, e.message);
    console.error('route error', e && e.stack || e);
    return fail(500, 'server_error', 'Something went wrong on our side. Please try again.');
  }
};

const enc = new TextEncoder();
export const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export const newId = prefix => prefix + '_' + randomToken(12);
export async function sha256Hex(s) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Password hashing: PBKDF2-SHA256, 100,000 iterations (the most Cloudflare Workers allow), 16-byte salt.
const PBKDF2_ITER = 100000;
export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), c => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITER }, key, 256);
  return { hash: btoa(String.fromCharCode(...new Uint8Array(bits))), salt: btoa(String.fromCharCode(...salt)) };
}

// "Today" in Germany, so daily limits reset at midnight Berlin time.
export const berlinDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

export function getCookie(request, name) {
  const h = request.headers.get('cookie') || '';
  for (const part of h.split(/;\s*/)) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1)); }
  return null;
}

// Fixed-window rate limit stored in D1. Returns true when the call is allowed.
export async function rateLimit(env, key, limit, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?').bind(key).first();
  if (!row || row.reset_at <= now) {
    await env.DB.prepare('INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at').bind(key, now + windowSec).run();
    return true;
  }
  if (row.count >= limit) return false;
  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
  return true;
}
export const clientIp = request => request.headers.get('cf-connecting-ip') || 'local';
