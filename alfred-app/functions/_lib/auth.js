import { getCookie, randomToken, sha256Hex, HttpError } from './util.js';

export const COOKIE = 'alfred_s';
const DAYS = 30;

export async function createSession(env, userId) {
  const token = randomToken(32);
  const expires = Math.floor(Date.now() / 1000) + DAYS * 86400;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256Hex(token), userId, expires).run();
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DAYS * 86400}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function currentUser(env, request) {
  const token = getCookie(request, COOKIE);
  if (!token || token.length > 100) return null;
  const now = Math.floor(Date.now() / 1000);
  return await env.DB.prepare(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled_at IS NULL'
  ).bind(await sha256Hex(token), now).first();
}
export async function requireUser(env, request) {
  const u = await currentUser(env, request);
  if (!u) throw new HttpError(401, 'not_logged_in', 'Please log in.');
  return u;
}
export async function endSession(env, request) {
  const token = getCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
}
export const endAllSessions = (env, userId) => env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId);
export function checkNewPassword(password) {
  if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw new HttpError(400, 'weak_password', 'Use a password with at least 10 characters.');
}
// What the browser may see about a user (never hashes or Stripe ids).
export const publicUser = (u, plan, used, admin = false) => ({
  name: u.name, email: u.email, plan: u.plan === 'pro' ? 'pro' : 'free', lang: u.lang,
  verified: !!u.email_verified_at, admin,
  subscription: u.stripe_sub_status || null, has_billing: !!u.stripe_customer_id,
  usage: { used, limit: plan.daily }, memory_chars: (u.memory || '').length,
});
