import { systemPrompt, toolDefs, ccdQuote } from '../_lib/brain.js';
import { loadMemory, remember, forget } from '../_lib/memory.js';
import { checkAuth, json } from '../_lib/auth.js';

const API = 'https://api.anthropic.com/v1/messages';
const MAX_STEPS = 8;

async function callClaude(env, body) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data.error && data.error.message) || `Claude API error ${r.status}`);
  return data;
}

async function runTool(env, name, input) {
  try {
    if (name === 'ccd_quote') return ccdQuote(input);
    if (name === 'remember') return await remember(env, input);
    if (name === 'forget') return await forget(env, input);
    if (name === 'shopify_query') {
      const q = String(input.query || '');
      if (/\bmutation\b/i.test(q)) return { error: 'Read-only: mutations are not allowed.' };
      const r = await fetch(`https://${env.SHOPIFY_STORE}/admin/api/2025-01/graphql.json`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-Shopify-Access-Token': env.SHOPIFY_TOKEN },
        body: JSON.stringify({ query: q }),
      });
      const t = await r.text();
      return t.length > 20000 ? t.slice(0, 20000) + '…(cut)' : t;
    }
    if (name === 'home_control') {
      const [domain, service] = String(input.service || '').split('.');
      if (!domain || !service) return { error: 'service must look like light.turn_on' };
      const r = await fetch(`${env.HA_URL.replace(/\/$/, '')}/api/services/${domain}/${service}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${env.HA_TOKEN}` },
        body: JSON.stringify({ entity_id: input.entity_id }),
      });
      return r.ok ? { ok: true, service: input.service, entity_id: input.entity_id } : { error: `Home Assistant answered ${r.status}` };
    }
    return { error: `Unknown tool ${name}` };
  } catch (e) {
    return { error: String(e.message || e) };
  }
}

export async function onRequestPost({ request, env }) {
  const authErr = checkAuth(request, env);
  if (authErr) return json({ error: authErr }, 401);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'ANTHROPIC_API_KEY is not set in Cloudflare.' }, 500);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const mode = body.mode === 'call' ? 'call' : 'chat';
  const lang = body.lang === 'en' ? 'en' : 'de';
  const history = (Array.isArray(body.messages) ? body.messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-20)
    .map(m => ({ role: m.role, content: m.content.slice(0, 8000) }));
  if (!history.length || history[history.length - 1].role !== 'user') return json({ error: 'No message' }, 400);
  while (history.length && history[0].role !== 'user') history.shift();

  const flags = { shopify: !!(env.SHOPIFY_STORE && env.SHOPIFY_TOKEN), home: !!(env.HA_URL && env.HA_TOKEN) };
  const memory = await loadMemory(env);
  const messages = history;
  const used = [];
  let res;

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      res = await callClaude(env, {
        model: env.MODEL || 'claude-sonnet-5-5',
        max_tokens: mode === 'call' ? 1024 : 4096,
        system: systemPrompt({ mode, lang, memory: step === 0 ? memory : await loadMemory(env), tools: flags }),
        tools: toolDefs(flags),
        messages,
      });
      for (const b of res.content || []) if (b.type === 'server_tool_use' || b.type === 'tool_use') used.push(b.name);

      if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue; }
      if (res.stop_reason !== 'tool_use') break;

      messages.push({ role: 'assistant', content: res.content });
      const results = [];
      for (const b of res.content) {
        if (b.type !== 'tool_use') continue;
        const out = await runTool(env, b.name, b.input || {});
        results.push({ type: 'tool_result', tool_use_id: b.id, content: typeof out === 'string' ? out : JSON.stringify(out) });
      }
      messages.push({ role: 'user', content: results });
    }
  } catch (e) {
    return json({ error: String(e.message || e) }, 502);
  }

  const text = (res && res.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  const sources = [];
  for (const b of (res && res.content) || []) for (const c of b.citations || []) {
    if (c.url && !sources.some(s => s.url === c.url)) sources.push({ url: c.url, title: c.title || c.url });
  }
  return json({ reply: text || '…', tools: [...new Set(used)], sources: sources.slice(0, 6) });
}
