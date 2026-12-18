// What Alfred remembers about the user: visible and editable by the user at any time.
import { json, readJson, route, HttpError } from '../_lib/util.js';
import { requireUser } from '../_lib/auth.js';
import { MEMORY_MAX } from '../_lib/persona.js';
export const onRequestGet = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  return json({ memory: u.memory || '', max: MEMORY_MAX });
});
export const onRequestPut = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const b = await readJson(request);
  const memory = String(b.memory || '').replace(/\r/g, '').trim();
  if (memory.length > MEMORY_MAX) throw new HttpError(400, 'too_long', `Memory can hold up to ${MEMORY_MAX} characters.`);
  await env.DB.prepare('UPDATE users SET memory = ? WHERE id = ?').bind(memory, u.id).run();
  return json({ ok: true, memory });
});
