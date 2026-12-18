// POST /api/auth/send-verify  →  sends a new confirmation email to the logged-in user.
import { json, route, HttpError, rateLimit } from '../../_lib/util.js';
import { requireUser } from '../../_lib/auth.js';
import { mailReady, makeToken, sendLinkMail, appUrl } from '../../_lib/mail.js';

export const onRequestPost = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  if (u.email_verified_at) return json({ ok: true, already: true });
  if (!mailReady(env)) throw new HttpError(503, 'mail_not_ready', 'Emails are not set up yet.');
  if (!(await rateLimit(env, 'send-verify:' + u.id, 3, 3600))) throw new HttpError(429, 'slow_down', 'We just sent one. Check your inbox and spam folder, or try again in an hour.');
  const link = `${appUrl(env, request)}/#verify=${await makeToken(env, u.id, 'verify')}`;
  if (!(await sendLinkMail(env, { to: u.email, lang: u.lang, kind: 'verify', link }))) throw new HttpError(502, 'mail_failed', 'The email could not be sent. Try again later.');
  return json({ ok: true });
});
