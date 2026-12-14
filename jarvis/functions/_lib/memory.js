// Long-term memory in Cloudflare KV (binding: JARVIS_KV). Falls back to "no memory" if not bound.
const KEY = 'memory:v1';

export async function loadMemory(env) {
  if (!env.JARVIS_KV) return [];
  try { return JSON.parse((await env.JARVIS_KV.get(KEY)) || '[]'); } catch { return []; }
}

export async function saveMemory(env, list) {
  if (!env.JARVIS_KV) return false;
  await env.JARVIS_KV.put(KEY, JSON.stringify(list.slice(-300)));
  return true;
}

const SECRET = /\b(DE\d{2}[\s\d]{18,}|IBAN|passwor|kennwort|\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b)/i;

export async function remember(env, { fact, topic }) {
  const f = String(fact || '').trim().slice(0, 500);
  if (!f) return { error: 'empty fact' };
  if (SECRET.test(f)) return { error: 'Not saved: looks like a password, bank or card number.' };
  const list = await loadMemory(env);
  const item = { id: Math.random().toString(36).slice(2, 8), fact: f, topic: String(topic || 'general').slice(0, 30),
    date: new Date().toISOString().slice(0, 10) };
  list.push(item);
  const ok = await saveMemory(env, list);
  return ok ? { saved: item } : { error: 'Memory storage (JARVIS_KV) is not set up yet.' };
}

export async function forget(env, { id }) {
  const list = await loadMemory(env);
  const next = list.filter(m => m.id !== id);
  if (next.length === list.length) return { error: 'No memory with that id.' };
  await saveMemory(env, next);
  return { deleted: id };
}
