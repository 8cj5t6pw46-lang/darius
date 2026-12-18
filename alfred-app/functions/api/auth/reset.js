// POST /api/auth/reset { token, password }  →  sets the new password, logs out every device, logs this one in.
import { json, readJson, route, HttpError, hashPassword, rateLimit, clientIp } from '../../_lib/util.js';
import { createSession, endAllSessions, checkNewPassword } from '../../_lib/auth.js';
import { useToken } from '../../_lib/mail.js';

export const onRequestPost = route(async ({ request, env }) => {
  const b = await readJson(request);
  checkNewPassword(b.password);
  if (!(await rateLimit(env, 'reset-ip:' + clientIp(request), 20, 3600))) throw new HttpError(429, 'slow_down', 'Too many attempts. Try again in an hour.');
  const userId = await useToken(env, b.token, 'reset');
  if (!userId) throw new HttpError(400, 'bad_link', 'This link is invalid or has expired. Ask for a new one.');
  const u = await env.DB.prepare('SELECT id, disabled_at FROM users WHERE id = ?').bind(userId).first();
  if (!u) throw new HttpError(400, 'bad_link', 'This link is invalid or has expired. Ask for a new one.');
  if (u.disabled_at) throw new HttpError(403, 'blocked', 'This account is blocked. Contact support.');
  const { hash, salt } = await hashPassword(b.password);
  // Opening the link proves the email belongs to this person, so it also counts as confirmed.
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(hash, salt, new Date().toISOString(), u.id),
    endAllSessions(env, u.id),
    env.DB.prepare("DELETE FROM tokens WHERE user_id = ? AND kind = 'reset'").bind(u.id),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': await createSession(env, u.id) });
});
