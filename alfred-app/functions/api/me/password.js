// POST /api/me/password { current, password }  →  changes the password and logs out all other devices.
import { json, readJson, route, HttpError, hashPassword, timingSafeEqual, rateLimit } from '../../_lib/util.js';
import { requireUser, createSession, endAllSessions, checkNewPassword } from '../../_lib/auth.js';

export const onRequestPost = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const b = await readJson(request);
  if (!(await rateLimit(env, 'pwchange:' + u.id, 8, 900))) throw new HttpError(429, 'slow_down', 'Too many attempts. Wait 15 minutes.');
  const { hash: cur } = await hashPassword(String(b.current || '').slice(0, 200), u.pass_salt);
  if (!timingSafeEqual(cur, u.pass_hash)) throw new HttpError(401, 'wrong_password', 'Your current password is wrong.');
  checkNewPassword(b.password);
  const { hash, salt } = await hashPassword(b.password);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(hash, salt, u.id),
    endAllSessions(env, u.id),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': await createSession(env, u.id) });
});
