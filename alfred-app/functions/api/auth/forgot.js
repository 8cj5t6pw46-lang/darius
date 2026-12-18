// POST /api/auth/forgot { email }  →  always { ok: true }, so nobody can test which emails have accounts.
import { json, readJson, route, HttpError, rateLimit, clientIp } from '../../_lib/util.js';
import { mailReady, makeToken, sendLinkMail, appUrl } from '../../_lib/mail.js';

export const onRequestPost = route(async ({ request, env, waitUntil }) => {
  const b = await readJson(request);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 260);
  if (!mailReady(env)) throw new HttpError(503, 'mail_not_ready', 'Password reset by email is not set up yet. Please contact support.');
  if (!(await rateLimit(env, 'forgot-ip:' + clientIp(request), 10, 3600))) throw new HttpError(429, 'slow_down', 'Too many requests. Try again in an hour.');
  // Per email: at most 3 mails an hour. Answered the same way whether or not the account exists.
  if (email && (await rateLimit(env, 'forgot:' + email, 3, 3600))) {
    const u = await env.DB.prepare('SELECT id, email, lang FROM users WHERE email = ? AND disabled_at IS NULL').bind(email).first();
    if (u) {
      const link = `${appUrl(env, request)}/#reset=${await makeToken(env, u.id, 'reset')}`;
      waitUntil(sendLinkMail(env, { to: u.email, lang: u.lang, kind: 'reset', link }));
    }
  }
  return json({ ok: true });
});
