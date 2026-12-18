import { json, route } from '../../_lib/util.js';
import { requireUser } from '../../_lib/auth.js';
export const onRequestGet = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const r = await env.DB.prepare('SELECT id, title, plan, updated_at FROM chats WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100').bind(u.id).all();
  return json({ chats: r.results });
});
