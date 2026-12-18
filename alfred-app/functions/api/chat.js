// POST /api/chat  { chat_id?, message, image?: { media_type, data } }  →  text/event-stream
// Events: meta, status, text, sources, remembered, forgot, notice, done, title, error
import Anthropic from '@anthropic-ai/sdk';
import { json, readJson, route, HttpError, berlinDay, newId, rateLimit, sha256Hex } from '../_lib/util.js';
import { requireUser } from '../_lib/auth.js';
import { plans, planOf } from '../_lib/plans.js';
import { systemPrompt, contextBlock, MEMORY_MAX } from '../_lib/persona.js';
import { runTurn, makeTitle } from '../_lib/ai.js';
import { textOf } from '../_lib/text.js';

const MAX_MESSAGE = 8000;              // characters per user message
const MAX_ROWS = 120;                  // stored messages per chat
const MAX_BYTES = 1500 * 1024;         // stored size per chat (photos and web results are large)
const MAX_IMAGE = 1200 * 1024;         // bytes per photo (the app shrinks photos before sending)
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function readImage(img) {
  if (img === undefined || img === null) return null;
  if (typeof img !== 'object' || !IMAGE_TYPES.includes(img.media_type) || typeof img.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(img.data))
    throw new HttpError(400, 'bad_image', 'This photo could not be read. Try a JPEG or PNG.');
  if (img.data.length * 3 / 4 > MAX_IMAGE) throw new HttpError(413, 'image_too_large', 'This photo is too large.');
  return { type: 'image', source: { type: 'base64', media_type: img.media_type, data: img.data } };
}
const escLike = s => s.replace(/[\\%_]/g, m => '\\' + m);

export const onRequestPost = route(async ({ request, env, waitUntil }) => {
  const user = await requireUser(env, request);
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'ai_not_ready', 'Alfred is not connected to the AI yet.');
  const b = await readJson(request, 2 * 1024 * 1024);
  const text = String(b.message || '').replace(/\r/g, '').trim();
  const image = readImage(b.image);
  if (!text && !image) throw new HttpError(400, 'empty', 'Write a message first.');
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
  const system = chat ? chat.system : systemPrompt({ web: plan.web });
  const chatId = chat ? chat.id : newId('c');
  let title = chat ? chat.title : (text || (user.lang === 'de' ? 'Foto' : 'Photo')).replace(/\s+/g, ' ').slice(0, 60);

  // Reserve one message of today's allowance (atomic, so parallel requests cannot go over the limit).
  const day = berlinDay();
  const res = await env.DB.prepare(
    'INSERT INTO usage (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1 WHERE count < ?'
  ).bind(user.id, day, userPlan.daily).run();
  if (!res.meta || !res.meta.changes) {
    return json({ error: { code: 'limit_reached', message: 'Daily limit reached.', plan: userPlan.id, limit: userPlan.daily } }, 429);
  }

  // The user turn: the app's context block (time, name, language, memory when it changed), the photo, the text.
  const ctxSig = async memory => sha256Hex(`${user.name}\n${user.lang}\n${memory}`);
  const memNow = user.memory || '';
  const showMemory = !chat || chat.ctx_sig !== await ctxSig(memNow);
  const userMsg = { role: 'user', content: [
    { type: 'text', text: contextBlock({ now: new Date(), name: user.name, lang: user.lang, memory: memNow, includeMemory: showMemory }) },
    ...(image ? [image] : []),
    ...(text ? [{ type: 'text', text }] : []),
  ] };

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  const ctl = { aborted: false, stream: null };
  let open = true;
  // When the browser stops reading (Stop button, closed tab), cancel the AI request so it costs nothing more.
  const stop = () => { if (!open) return; open = false; ctl.aborted = true; try { ctl.stream && ctl.stream.abort(); } catch { } };
  const send = (event, data) => {
    if (!open) return;
    writer.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(stop);
  };

  const readMemory = async () => (await env.DB.prepare('SELECT memory FROM users WHERE id = ?').bind(user.id).first()).memory || '';
  const tools = {
    async remember(fact) {
      const cur = await readMemory();
      if (cur.split('\n').some(l => l.replace(/^-\s*/, '').trim().toLowerCase() === fact.toLowerCase())) return 'Already saved.';
      const next = cur ? `${cur}\n- ${fact}` : `- ${fact}`;
      if (next.length > MEMORY_MAX) throw new Error('Memory is full. Ask the user to tidy it up in Settings → Memory, or forget something old.');
      await env.DB.prepare('UPDATE users SET memory = ? WHERE id = ?').bind(next, user.id).run();
      return 'Saved.';
    },
    async forget(fact) {
      const cur = await readMemory(), f = fact.toLowerCase().replace(/^-\s*/, '');
      const lines = cur.split('\n');
      const gone = lines.filter(l => l.trim() && l.toLowerCase().includes(f));
      if (!gone.length) throw new Error(`No saved fact contains "${fact}". Saved facts:\n${cur || '(none)'}`);
      if (gone.length > 3) throw new Error(`"${fact}" matches ${gone.length} facts. Be more specific.`);
      await env.DB.prepare('UPDATE users SET memory = ? WHERE id = ?').bind(lines.filter(l => !gone.includes(l)).join('\n').trim(), user.id).run();
      return gone.map(l => l.replace(/^-\s*/, '').trim());
    },
    async searchChats(query) {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4);
      const key = words.slice().sort((a, b) => b.length - a.length)[0];
      const rows = (await env.DB.prepare(
        `SELECT m.role, m.content, c.title, c.updated_at FROM messages m JOIN chats c ON c.id = m.chat_id
         WHERE c.user_id = ? AND c.id != ? AND m.content LIKE ? ESCAPE '\\' ORDER BY m.id DESC LIMIT 60`
      ).bind(user.id, chatId, '%' + escLike(key) + '%').all()).results;
      const hits = [];
      for (const r of rows) {
        const t = textOf(r), low = t.toLowerCase();
        if (!t || !words.every(w => low.includes(w))) continue;
        const at = Math.max(0, low.indexOf(key) - 160);
        hits.push(`[${r.updated_at.slice(0, 10)} · "${r.title}" · ${r.role === 'user' ? 'they wrote' : 'you wrote'}] …${t.slice(at, at + 360).replace(/\s+/g, ' ')}…`);
        if (hits.length >= 6) break;
      }
      return hits.length ? hits.join('\n\n') : `Nothing found for "${query}" in earlier chats.`;
    },
  };

  const work = (async () => {
    send('meta', { chat_id: chatId, title, new: !chat, plan: plan.id });
    try {
      const out = await runTurn({ env, plan, system, history: [...history, userMsg], send, tools, ctl });
      const now = new Date().toISOString();
      const memEnd = await readMemory();
      const sig = await ctxSig(memEnd);
      const rows = [userMsg, ...out.added].map(m => ({ role: m.role, content: JSON.stringify(m.content) }));
      const bytes = rows.reduce((n, r) => n + r.content.length, 0);
      const stmts = [];
      if (!chat) stmts.push(env.DB.prepare('INSERT INTO chats (id, user_id, title, plan, model, system, bytes, ctx_sig, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(chatId, user.id, title, plan.id, plan.model, system, bytes, sig, now, now));
      else stmts.push(env.DB.prepare('UPDATE chats SET updated_at = ?, bytes = bytes + ?, ctx_sig = ? WHERE id = ?').bind(now, bytes, sig, chatId));
      for (const r of rows) stmts.push(env.DB.prepare('INSERT INTO messages (chat_id, role, content, created_at) VALUES (?, ?, ?, ?)').bind(chatId, r.role, r.content, now));
      await env.DB.batch(stmts);
      const logUsage = byModel => env.DB.batch(Object.entries(byModel).map(([model, n]) => env.DB.prepare(
        `INSERT INTO ai_usage (day, model, requests, input, output, cache_read, cache_write, searches) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(day, model) DO UPDATE SET requests = requests + excluded.requests, input = input + excluded.input, output = output + excluded.output,
         cache_read = cache_read + excluded.cache_read, cache_write = cache_write + excluded.cache_write, searches = searches + excluded.searches`
      ).bind(day, model, n.requests, n.input, n.output, n.cache_read, n.cache_write, n.searches || 0))).catch(e => console.error('usage log', e && e.message));
      await logUsage(out.byModel);
      const used = (await env.DB.prepare('SELECT count FROM usage WHERE user_id = ? AND day = ?').bind(user.id, day).first()).count;
      send('done', { usage: { used, limit: userPlan.daily }, memory_chars: memEnd.length });
      // A new chat gets a short title written by the small model (best effort).
      if (!chat) {
        const answer = out.added.filter(m => m.role === 'assistant').map(m => m.content.filter(x => x.type === 'text').map(x => x.text).join('')).join(' ');
        try {
          const t = await makeTitle(env, plans(env).free.model, text || '(a photo)', answer);
          if (t.title && t.title.length > 1) {
            title = t.title;
            await env.DB.prepare('UPDATE chats SET title = ? WHERE id = ?').bind(title, chatId).run();
            send('title', { chat_id: chatId, title });
          }
          const u = t.usage;
          await logUsage({ [t.model]: { requests: 1, input: u.input_tokens || 0, output: u.output_tokens || 0, cache_read: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0 } });
        } catch (e) { console.error('title', e && e.message); }
      }
    } catch (e) {
      // Give the message back: a failed or stopped answer does not count, and nothing of it is stored
      // (a finished answer is always stored, even if the browser left just before the end).
      await env.DB.prepare('UPDATE usage SET count = MAX(0, count - 1) WHERE user_id = ? AND day = ?').bind(user.id, day).run().catch(() => {});
      if (ctl.aborted || e instanceof Anthropic.APIUserAbortError) { console.log(JSON.stringify({ evt: 'stopped', chat: chatId })); return; }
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
