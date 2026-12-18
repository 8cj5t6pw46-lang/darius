// Data export (GDPR art. 20): account, memory and all chats as readable JSON.
import { json, route } from '../../_lib/util.js';
import { requireUser } from '../../_lib/auth.js';
import { textOf } from '../../_lib/text.js';
export const onRequestGet = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const chats = (await env.DB.prepare('SELECT id, title, created_at, updated_at FROM chats WHERE user_id = ? ORDER BY created_at').bind(u.id).all()).results;
  for (const c of chats) {
    const rows = (await env.DB.prepare('SELECT role, content, created_at FROM messages WHERE chat_id = ? ORDER BY id').bind(c.id).all()).results;
    c.messages = rows.map(r => ({ role: r.role, text: textOf(r), at: r.created_at })).filter(m => m.text);
  }
  const body = { exported_at: new Date().toISOString(), account: { email: u.email, name: u.name, plan: u.plan, language: u.lang, created_at: u.created_at, terms_accepted_at: u.terms_accepted_at }, memory: u.memory, chats };
  return json(body, 200, { 'content-disposition': 'attachment; filename="alfred-export.json"' });
});
