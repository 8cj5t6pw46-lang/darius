// POST /api/admin/claim { code }  →  unlocks the admin view without email, using the ADMIN_CODE secret.
// Only for an email listed in ADMIN_EMAILS. Marks that email as confirmed.
import { json, readJson, route, HttpError, rateLimit, timingSafeEqual, sha256Hex } from '../../_lib/util.js';
import { requireUser } from '../../_lib/auth.js';
import { logAdmin } from '../../_lib/admin.js';

export const onRequestPost = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const list = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim());
  if (!list.includes(u.email.toLowerCase()) || !env.ADMIN_CODE || String(env.ADMIN_CODE).length < 12) throw new HttpError(403, 'not_admin', 'Admins only.');
  if (!(await rateLimit(env, 'claim:' + u.id, 5, 3600))) throw new HttpError(429, 'slow_down', 'Too many attempts. Try again in an hour.');
  const b = await readJson(request);
  if (!timingSafeEqual(await sha256Hex(String(b.code || '')), await sha256Hex(String(env.ADMIN_CODE)))) throw new HttpError(401, 'wrong_code', 'The code is wrong.');
  await env.DB.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(new Date().toISOString(), u.id).run();
  await logAdmin(env, u, 'claim_admin', u.email);
  return json({ ok: true });
});
