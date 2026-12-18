import { json, readJson, route, HttpError, hashPassword, timingSafeEqual, berlinDay } from '../../_lib/util.js';
import { requireUser, publicUser, clearCookie } from '../../_lib/auth.js';
import { planOf } from '../../_lib/plans.js';

export async function usedToday(env, userId) {
  const r = await env.DB.prepare('SELECT count FROM usage WHERE user_id = ? AND day = ?').bind(userId, berlinDay()).first();
  return r ? r.count : 0;
}
export const onRequestGet = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  return json(publicUser(u, planOf(env, u), await usedToday(env, u.id)));
});
export const onRequestPatch = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const b = await readJson(request);
  const name = b.name !== undefined ? String(b.name).replace(/\s+/g, ' ').trim().slice(0, 40) : u.name;
  const lang = b.lang === 'de' || b.lang === 'en' ? b.lang : u.lang;
  await env.DB.prepare('UPDATE users SET name = ?, lang = ? WHERE id = ?').bind(name, lang, u.id).run();
  return json({ ok: true });
});
// Delete the account and everything stored for it. Needs the password; an active Pro subscription must be cancelled first.
export const onRequestDelete = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const b = await readJson(request);
  const { hash } = await hashPassword(String(b.password || '').slice(0, 200), u.pass_salt);
  if (!timingSafeEqual(hash, u.pass_hash)) throw new HttpError(401, 'wrong_password', 'The password is wrong.');
  if (u.plan === 'pro' && ['active', 'trialing', 'past_due'].includes(u.stripe_sub_status))
    throw new HttpError(409, 'cancel_first', 'Cancel your Pro subscription first (Settings → Manage subscription), then delete the account.');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM messages WHERE chat_id IN (SELECT id FROM chats WHERE user_id = ?)').bind(u.id),
    env.DB.prepare('DELETE FROM chats WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM usage WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
});
