// GET /api/admin/users?q=&filter=all|pro|free|blocked|unverified&page=1  →  50 users a page, newest first.
// Account data and message counts only: no chats, no memory.
import { json, route, berlinDay } from '../../../_lib/util.js';
import { requireAdmin, isAdmin } from '../../../_lib/admin.js';

const PAGE = 50;
const FILTERS = {
  all: '1 = 1', pro: "u.plan = 'pro'", free: "u.plan != 'pro'",
  blocked: 'u.disabled_at IS NOT NULL', unverified: 'u.email_verified_at IS NULL',
};
export const onRequestGet = route(async ({ request, env }) => {
  await requireAdmin(env, request);
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 100);
  const where = FILTERS[url.searchParams.get('filter')] || FILTERS.all;
  const page = Math.max(1, Math.min(1000, Number(url.searchParams.get('page')) || 1));
  const like = '%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%';
  const rows = (await env.DB.prepare(`SELECT u.id, u.email, u.name, u.plan, u.stripe_sub_status, u.email_verified_at, u.disabled_at, u.created_at,
      (SELECT count FROM usage WHERE user_id = u.id AND day = ?) today,
      (SELECT COALESCE(SUM(count), 0) FROM usage WHERE user_id = u.id) total,
      (SELECT MAX(day) FROM usage WHERE user_id = u.id AND count > 0) last_day,
      (SELECT COUNT(*) FROM chats WHERE user_id = u.id) chats
    FROM users u WHERE ${where} AND (? = '' OR lower(u.email) LIKE ? ESCAPE '\\' OR lower(u.name) LIKE ? ESCAPE '\\')
    ORDER BY u.created_at DESC LIMIT ? OFFSET ?`).bind(berlinDay(), q, like, like, PAGE + 1, (page - 1) * PAGE).all()).results;
  return json({
    page, more: rows.length > PAGE,
    users: rows.slice(0, PAGE).map(r => ({
      id: r.id, email: r.email, name: r.name, plan: r.plan === 'pro' ? 'pro' : 'free', subscription: r.stripe_sub_status || null,
      verified: !!r.email_verified_at, blocked: !!r.disabled_at, admin: isAdmin(env, r), created_at: r.created_at,
      today: r.today || 0, total: r.total, last_day: r.last_day, chats: r.chats,
    })),
  });
});
