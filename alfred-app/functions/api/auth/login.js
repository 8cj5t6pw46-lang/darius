import { json, readJson, route, HttpError, hashPassword, timingSafeEqual, rateLimit, clientIp } from '../../_lib/util.js';
import { createSession } from '../../_lib/auth.js';

export const onRequestPost = route(async ({ request, env }) => {
  const b = await readJson(request);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 260);
  const password = String(b.password || '').slice(0, 200);
  const okIp = await rateLimit(env, 'login-ip:' + clientIp(request), 30, 900);
  const okMail = await rateLimit(env, 'login:' + email, 8, 900);
  if (!okIp || !okMail) throw new HttpError(429, 'slow_down', 'Too many attempts. Wait 15 minutes and try again.');
  const u = await env.DB.prepare('SELECT id, pass_hash, pass_salt, disabled_at FROM users WHERE email = ?').bind(email).first();
  // Hash even when the account does not exist, so both cases take the same time.
  const { hash } = await hashPassword(password, u ? u.pass_salt : 'AAAAAAAAAAAAAAAAAAAAAA==');
  if (!u || !timingSafeEqual(hash, u.pass_hash)) throw new HttpError(401, 'wrong_login', 'Email or password is wrong.');
  if (u.disabled_at) throw new HttpError(403, 'blocked', 'This account is blocked. Contact support.');
  return json({ ok: true }, 200, { 'set-cookie': await createSession(env, u.id) });
});
