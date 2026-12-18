// POST /api/auth/verify { token }  →  confirms the email address (works without being logged in).
import { json, readJson, route, HttpError, rateLimit, clientIp } from '../../_lib/util.js';
import { useToken } from '../../_lib/mail.js';

export const onRequestPost = route(async ({ request, env }) => {
  const b = await readJson(request);
  if (!(await rateLimit(env, 'verify-ip:' + clientIp(request), 30, 3600))) throw new HttpError(429, 'slow_down', 'Too many attempts. Try again in an hour.');
  const userId = await useToken(env, b.token, 'verify');
  if (!userId) throw new HttpError(400, 'bad_link', 'This link is invalid or has expired. Send a new one from Settings.');
  await env.DB.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(new Date().toISOString(), userId).run();
  return json({ ok: true });
});
