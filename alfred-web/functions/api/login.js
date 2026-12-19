// POST {password} → sets the login cookie. At most 8 wrong tries per address in 15 minutes.
import { body, json, fail } from '../_lib/util.js';
import { samePassword, makeCookie } from '../_lib/auth.js';

const WINDOW = 15 * 60, MAX_FAILS = 8;

export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_fails WHERE ip = ? AND at > ?').bind(ip, now - WINDOW).first();
  if (row && row.n >= MAX_FAILS) return fail(429, 'rate_limited', 'Too many wrong tries. Wait 15 minutes.');
  const b = await body(request, 10_000);
  if (!b || !(await samePassword(env, b.password))) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO login_fails (ip, at) VALUES (?, ?)').bind(ip, now),
      env.DB.prepare('DELETE FROM login_fails WHERE at < ?').bind(now - WINDOW),
    ]);
    return fail(401, 'wrong_password', 'Wrong password.');
  }
  await env.DB.prepare('DELETE FROM login_fails WHERE ip = ?').bind(ip).run();
  const secure = new URL(request.url).protocol === 'https:';
  return json({ ok: true }, 200, { 'set-cookie': await makeCookie(env, secure) });
}
