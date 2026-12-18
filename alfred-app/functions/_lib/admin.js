// The owner's admin view. Admins are the emails in ADMIN_EMAILS (comma-separated), and only once that
// email is confirmed, so nobody can become admin by signing up with the owner's address first.
import { HttpError } from './util.js';
import { requireUser } from './auth.js';

export function isAdmin(env, u) {
  if (!u || !u.email_verified_at) return false;
  const list = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  return list.includes(String(u.email).toLowerCase());
}
export async function requireAdmin(env, request) {
  const u = await requireUser(env, request);
  if (!isAdmin(env, u)) throw new HttpError(403, 'not_admin', 'Admins only.');
  return u;
}
export const logAdmin = (env, admin, action, target = '', detail = '') =>
  env.DB.prepare('INSERT INTO admin_log (admin_email, action, target_email, detail, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(admin.email, action, target, String(detail).slice(0, 200), new Date().toISOString()).run();
