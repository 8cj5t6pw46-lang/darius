import { json, readJson, route, HttpError, hashPassword, newId, rateLimit, clientIp } from '../../_lib/util.js';
import { createSession, checkNewPassword } from '../../_lib/auth.js';
import { mailReady, makeToken, sendLinkMail, appUrl } from '../../_lib/mail.js';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const onRequestPost = route(async ({ request, env, waitUntil }) => {
  const b = await readJson(request);
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const lang = b.lang === 'de' ? 'de' : 'en';
  if (!EMAIL.test(email)) throw new HttpError(400, 'bad_email', 'Please enter a valid email address.');
  checkNewPassword(password);
  if (b.terms !== true) throw new HttpError(400, 'terms', 'Please accept the terms and the privacy policy.');
  if (!(await rateLimit(env, 'signup:' + clientIp(request), Number(env.SIGNUPS_PER_HOUR) || 5, 3600))) throw new HttpError(429, 'slow_down', 'Too many sign-ups from this network. Try again in an hour.');
  const exists = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
  if (exists) throw new HttpError(409, 'email_taken', 'There is already an account with this email. Log in instead.');
  const { hash, salt } = await hashPassword(password);
  const id = newId('u'), now = new Date().toISOString();
  await env.DB.prepare('INSERT INTO users (id, email, name, pass_hash, pass_salt, lang, terms_accepted_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, email, name, hash, salt, lang, now, now).run();
  if (mailReady(env)) {
    const link = `${appUrl(env, request)}/#verify=${await makeToken(env, id, 'verify')}`;
    waitUntil(sendLinkMail(env, { to: email, lang, kind: 'verify', link }));
  }
  return json({ ok: true }, 201, { 'set-cookie': await createSession(env, id) });
});
