// Emails to users (password reset, email confirmation) through Resend (resend.com).
// Needs RESEND_API_KEY (secret) and MAIL_FROM, e.g. "Alfred <hallo@deine-domain.de>" on a domain verified in Resend.
// Without them the app still runs; reset links can then be made in the admin view.
import { randomToken, sha256Hex } from './util.js';

export const mailReady = env => !!(env.RESEND_API_KEY && env.MAIL_FROM);
export const appUrl = (env, request) => (env.APP_URL || new URL(request.url).origin).replace(/\/+$/, '');

const TTL = { reset: 3600, verify: 7 * 86400 };   // seconds a link stays valid

// Makes a single-use link token. Only its SHA-256 hash is stored; older tokens of the same kind stop working.
export async function makeToken(env, userId, kind) {
  const token = randomToken(32);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tokens WHERE user_id = ? AND kind = ?').bind(userId, kind),
    env.DB.prepare('INSERT INTO tokens (token_hash, user_id, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256Hex(token), userId, kind, Math.floor(Date.now() / 1000) + TTL[kind], new Date().toISOString()),
  ]);
  return token;
}
// Uses up a token: returns the user id, or null when it is wrong, used or expired.
export async function useToken(env, token, kind) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const row = await env.DB.prepare('DELETE FROM tokens WHERE token_hash = ? AND kind = ? RETURNING user_id, expires_at')
    .bind(await sha256Hex(token), kind).first();
  if (!row || row.expires_at < Math.floor(Date.now() / 1000)) return null;
  return row.user_id;
}

const TEXTS = {
  reset: {
    en: { subject: 'Reset your Alfred password', body: 'Someone (hopefully you) asked to reset the password for your Alfred account.\n\nChoose a new password here (the link works for 1 hour, once):\n{link}\n\nIf this wasn’t you, ignore this email; your password stays the same.' },
    de: { subject: 'Dein Alfred-Passwort zurücksetzen', body: 'Jemand (hoffentlich du) möchte das Passwort für dein Alfred-Konto zurücksetzen.\n\nHier wählst du ein neues Passwort (der Link gilt 1 Stunde, einmal):\n{link}\n\nWarst du das nicht, ignoriere diese E-Mail; dein Passwort bleibt gleich.' },
  },
  verify: {
    en: { subject: 'Confirm your email for Alfred', body: 'Welcome to Alfred.\n\nPlease confirm your email address so you can always get back into your account:\n{link}\n\nThe link works for 7 days. If you didn’t create an account, ignore this email.' },
    de: { subject: 'Bestätige deine E-Mail für Alfred', body: 'Willkommen bei Alfred.\n\nBitte bestätige deine E-Mail-Adresse, damit du immer wieder in dein Konto kommst:\n{link}\n\nDer Link gilt 7 Tage. Hast du kein Konto erstellt, ignoriere diese E-Mail.' },
  },
};
const escHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Sends a reset or confirmation email. Returns true when the mail service accepted it.
export async function sendLinkMail(env, { to, lang, kind, link }) {
  if (!mailReady(env)) return false;
  const t = (TEXTS[kind] || TEXTS.reset)[lang === 'de' ? 'de' : 'en'];
  const text = t.body.replace('{link}', link);
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:16px;line-height:1.5;color:#15201B;max-width:520px">`
    + t.body.split('\n\n').map(p => p.includes('{link}')
      ? `<p>${escHtml(p.replace('{link}', '').trim())}</p><p><a href="${escHtml(link)}" style="display:inline-block;background:#1F4D3F;color:#fff;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:600">${kind === 'verify' ? (lang === 'de' ? 'E-Mail bestätigen' : 'Confirm email') : (lang === 'de' ? 'Neues Passwort wählen' : 'Choose a new password')}</a></p><p style="font-size:13px;color:#56655E;word-break:break-all">${escHtml(link)}</p>`
      : `<p>${escHtml(p)}</p>`).join('') + '</div>';
  try {
    const r = await fetch((env.RESEND_API_BASE || 'https://api.resend.com') + '/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: t.subject, text, html }),
    });
    if (!r.ok) console.error('mail failed', r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error('mail error', e && e.message); return false; }
}
