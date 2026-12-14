import { loadMemory, forget } from '../_lib/memory.js';
import { checkAuth, json } from '../_lib/auth.js';

// GET: list memory + status. DELETE ?id=…: remove one entry.
export async function onRequestGet({ request, env }) {
  const err = checkAuth(request, env);
  if (err) return json({ error: err }, 401);
  return json({
    memory: await loadMemory(env),
    status: {
      brain: !!env.ANTHROPIC_API_KEY,
      model: env.MODEL || 'claude-sonnet-5-5',
      memory: !!env.JARVIS_KV,
      shopify: !!(env.SHOPIFY_STORE && env.SHOPIFY_TOKEN),
      home: !!(env.HA_URL && env.HA_TOKEN),
    },
  });
}

export async function onRequestDelete({ request, env }) {
  const err = checkAuth(request, env);
  if (err) return json({ error: err }, 401);
  const id = new URL(request.url).searchParams.get('id') || '';
  return json(await forget(env, { id }));
}
