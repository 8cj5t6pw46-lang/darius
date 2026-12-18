import { json, route, HttpError } from '../../_lib/util.js';
import { requireUser } from '../../_lib/auth.js';
import { textOf, imagesOf } from '../../_lib/text.js';

async function ownChat(env, u, id) {
  const c = await env.DB.prepare('SELECT id, title, plan, created_at FROM chats WHERE id = ? AND user_id = ?').bind(String(id), u.id).first();
  if (!c) throw new HttpError(404, 'not_found', 'Chat not found.');
  return c;
}
export const onRequestGet = route(async ({ request, env, params }) => {
  const u = await requireUser(env, request);
  const c = await ownChat(env, u, params.id);
  const rows = (await env.DB.prepare('SELECT role, content, created_at FROM messages WHERE chat_id = ? ORDER BY id').bind(c.id).all()).results;
  // Merge consecutive assistant parts (tool steps, resumed turns) into one bubble.
  const out = [];
  for (const r of rows) {
    const text = textOf(r), images = r.role === 'user' ? imagesOf(r) : [];
    if (r.role === 'user' && !text && !images.length) continue;   // tool results
    const prev = out[out.length - 1];
    if (r.role === 'assistant' && prev && prev.role === 'assistant') prev.text += text;
    else out.push({ role: r.role, text, images, at: r.created_at });
  }
  return json({ chat: c, messages: out.filter(m => m.text || m.images.length) });
});
export const onRequestDelete = route(async ({ request, env, params }) => {
  const u = await requireUser(env, request);
  const c = await ownChat(env, u, params.id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM messages WHERE chat_id = ?').bind(c.id),
    env.DB.prepare('DELETE FROM chats WHERE id = ?').bind(c.id),
  ]);
  return json({ ok: true });
});
