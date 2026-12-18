// POST /api/chat  { chat_id?, message }  →  text/event-stream
// Events: meta, text, sources, remembered, notice, done, error
import Anthropic from '@anthropic-ai/sdk';
import { json, readJson, route, HttpError, berlinDay, newId, rateLimit } from '../_lib/util.js';
import { requireUser } from '../_lib/auth.js';
import { plans, planOf } from '../_lib/plans.js';
import { systemPrompt, MEMORY_MAX } from '../_lib/persona.js';
import { runTurn } from '../_lib/ai.js';

const MAX_MESSAGE = 8000;          // characters per user message
const MAX_ROWS = 120;              // stored messages per chat
const MAX_BYTES = 700 * 1024;      // stored size per chat (web search results are large)

export const onRequestPost = route(async ({ request, env, waitUntil }) => {
  const user = await requireUser(env, request);
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'ai_not_ready', 'Alfred is not connected to the AI yet.');
  const b = await readJson(request);
  const text = String(b.message || '').replace(/\r/g, '').trim();
  if (!text) throw new HttpError(400, 'empty', 'Write a message first.');
  if (text.length > MAX_MESSAGE) throw new HttpError(400, 'too_long', `Messages can be up to ${MAX_MESSAGE} characters.`);
  if (!(await rateLimit(env, 'chat:' + user.id, 12, 60))) throw new HttpError(429, 'slow_down', 'One moment, please: too many messages in a minute.');

  const userPlan = planOf(env, user);
  // Load or prepare the chat. A chat keeps the model, tools and instructions it started with,
  // so its history stays valid for the API (append-only) and the prompt cache keeps working.
  let chat = null, history = [];
  if (b.chat_id) {
    chat = await env.DB.prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?').bind(String(b.chat_id), user.id).first();
    if (!chat) throw new HttpError(404, 'not_found', 'Chat not found.');
    if (chat.plan === 'pro' && userPlan.id !== 'pro') throw new HttpError(409, 'plan_changed', 'This chat was started with Pro. Start a new chat to continue on Free.');
    const rows = (await env.DB.prepare('SELECT role, content FROM messages WHERE chat_id = ? ORDER BY id').bind(chat.id).all()).results;
    if (rows.length >= MAX_ROWS || chat.bytes >= MAX_BYTES) throw new HttpError(409, 'chat_full', 'This chat is full. Start a new chat; Alfred still remembers what you saved.');
    history = rows.map(r => ({ role: r.role, content: JSON.parse(r.content) }));
  }
  const plan = chat ? plans(env)[chat.plan] : userPlan;
  const system = chat ? chat.system : systemPrompt({ name: user.name, memory: user.memory, lang: user.lang, web: plan.web, day: berlinDay() });
  const chatId = chat ? chat.id : newId('c');
  const title = chat ? chat.title : text.replace(/\s+/g, ' ').slice(0, 60);

  // Reserve one message of today's allowance (atomic, so parallel requests cannot go over the limit).
  const day = berlinDay();
  const res = await env.DB.prepare(
    'INSERT INTO usage (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1 WHERE count < ?'
  ).bind(user.id, day, userPlan.daily).run();
  if (!res.meta || !res.meta.changes) {
    return json({ error: { code: 'limit_reached', message: 'Daily limit reached.', plan: userPlan.id, limit: userPlan.daily } }, 429);
  }

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  let open = true;
  const send = (event, data) => {
    if (!open) return;
    writer.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => { open = false; });
  };

  const work = (async () => {
    send('meta', { chat_id: chatId, title, new: !chat, plan: plan.id });
    const userMsg = { role: 'user', content: [{ type: 'text', text }] };
    let memoryLen = (user.memory || '').length;
    const remember = async fact => {
      const line = `- ${fact}`;
      const cur = (await env.DB.prepare('SELECT memory FROM users WHERE id = ?').bind(user.id).first()).memory || '';
      if (cur.includes(fact)) return cur.length;
      const next = cur ? cur + '\n' + line : line;
      if (next.length > MEMORY_MAX) throw new Error('Memory is full. Ask the user to tidy it up in Settings → Memory.');
      await env.DB.prepare('UPDATE users SET memory = ? WHERE id = ?').bind(next, user.id).run();
      memoryLen = next.length; return memoryLen;
    };
    try {
      const out = await runTurn({ env, plan, system, history: [...history, userMsg], send, remember });
      const now = new Date().toISOString();
      const rows = [userMsg, ...out.added].map(m => ({ role: m.role, content: JSON.stringify(m.content) }));
      const bytes = rows.reduce((n, r) => n + r.content.length, 0);
      const stmts = [];
      if (!chat) stmts.push(env.DB.prepare('INSERT INTO chats (id, user_id, title, plan, model, system, bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(chatId, user.id, title, plan.id, plan.model, system, bytes, now, now));
      else stmts.push(env.DB.prepare('UPDATE chats SET updated_at = ?, bytes = bytes + ? WHERE id = ?').bind(now, bytes, chatId));
      for (const r of rows) stmts.push(env.DB.prepare('INSERT INTO messages (chat_id, role, content, created_at) VALUES (?, ?, ?, ?)').bind(chatId, r.role, r.content, now));
      await env.DB.batch(stmts);
      // Token counts for the cost estimate in the admin view (best effort).
      await env.DB.batch(Object.entries(out.byModel).map(([model, n]) => env.DB.prepare(
        `INSERT INTO ai_usage (day, model, requests, input, output, cache_read, cache_write, searches) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(day, model) DO UPDATE SET requests = requests + excluded.requests, input = input + excluded.input, output = output + excluded.output,
         cache_read = cache_read + excluded.cache_read, cache_write = cache_write + excluded.cache_write, searches = searches + excluded.searches`
      ).bind(day, model, n.requests, n.input, n.output, n.cache_read, n.cache_write, n.searches))).catch(e => console.error('usage log', e && e.message));
      const used = (await env.DB.prepare('SELECT count FROM usage WHERE user_id = ? AND day = ?').bind(user.id, day).first()).count;
      console.log(JSON.stringify({ evt: 'turn', plan: plan.id, model: out.model, ...out.usage }));
      send('done', { usage: { used, limit: userPlan.daily }, memory_chars: memoryLen });
    } catch (e) {
      // Give the message back: a failed answer does not count.
      await env.DB.prepare('UPDATE usage SET count = MAX(0, count - 1) WHERE user_id = ? AND day = ?').bind(user.id, day).run().catch(() => {});
      let code = 'server_error', message = 'Something went wrong. Please try again.';
      if (e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 503))) { code = 'busy'; message = 'Alfred is very busy right now. Try again in a minute.'; }
      else if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) { code = 'ai_not_ready'; message = 'Alfred cannot reach the AI service (key or account problem).'; }
      else if (e instanceof Anthropic.APIError) { code = 'ai_error'; message = 'The AI service could not answer this message. Please try again.'; }
      console.error('chat error', e && (e.status || ''), e && e.message);
      send('error', { code, message });
    } finally {
      open = false;
      await writer.close().catch(() => {});
    }
  })();
  waitUntil(work);
  return new Response(readable, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
});
