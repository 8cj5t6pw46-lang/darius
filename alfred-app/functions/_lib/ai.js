// One chat turn with Claude: streams text to the browser, runs Alfred's own tools, resumes paused turns.
import Anthropic from '@anthropic-ai/sdk';
import { MEMORY_MAX } from './persona.js';
import { calculate } from './calc.js';

// Client tools (run here). Kept in a fixed order: the tool list is part of the cached prompt.
const REMEMBER = {
  name: 'remember',
  description: 'Save one short, lasting fact about the user or their work (a preference, a project, a person, a goal) so you know it in future chats. Only when the user asks you to remember something or shares a lasting fact. Never passwords, PINs, bank, card or ID numbers, or health details.',
  eager_input_streaming: true,
  input_schema: {
    type: 'object',
    properties: { fact: { type: 'string', description: 'The fact in one short sentence, written about the user (e.g. "Prefers short answers").' } },
    required: ['fact'],
  },
};
const FORGET = {
  name: 'forget',
  description: 'Remove a saved fact from memory because it is wrong, out of date, or the user asks you to forget it. To change a fact, forget the old one, then remember the new one.',
  eager_input_streaming: true,
  input_schema: {
    type: 'object',
    properties: { fact: { type: 'string', description: 'The saved fact to remove, as written in memory (or a distinctive part of it).' } },
    required: ['fact'],
  },
};
const SEARCH_CHATS = {
  name: 'search_chats',
  description: 'Search the user’s earlier chats with you (not this one) for a word or phrase. Use it when they refer to something discussed before. Returns short excerpts with the chat title and date.',
  eager_input_streaming: true,
  input_schema: {
    type: 'object',
    properties: { query: { type: 'string', description: 'One to four distinctive words to look for, e.g. a name, product or topic.' } },
    required: ['query'],
  },
};
const CALCULATE = {
  name: 'calculate',
  description: 'Exact arithmetic. One expression with numbers, + - * / ^, parentheses, postfix % (19% = 0.19), pi, e and the functions sqrt, abs, round(x, digits), floor, ceil, min, max, pow, mod, ln, log, exp, sin, cos, tan. Example: round(249 * 1.19, 2).',
  eager_input_streaming: true,
  input_schema: {
    type: 'object',
    properties: { expression: { type: 'string', description: 'The expression, e.g. "(1200 - 150) * 12".' } },
    required: ['expression'],
  },
};
export const toolsFor = plan => plan.web
  ? [REMEMBER, FORGET, SEARCH_CHATS, CALCULATE, { type: 'web_search_20260318', name: 'web_search', max_uses: 3 }, { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 3 }]
  : [REMEMBER, FORGET, SEARCH_CHATS, CALCULATE];

export function client(env) {
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 2 });
}

// Eager input streaming means the API no longer validates tool input: check it here.
const str = (input, key, max) => {
  if (!input || typeof input !== 'object' || typeof input[key] !== 'string') return null;
  const v = input[key].replace(/\s+/g, ' ').trim();
  return v && v.length <= max ? v : null;
};
// Very small guard against obviously sensitive data ending up in memory.
export const SENSITIVE = /\b(passwor|passwort|pin\b|iban|\bbic\b|credit card|kreditkart|cvv|social security|ausweisnummer|personalausweis)\b|\b(?:\d[ -]?){13,19}\b|\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/i;

// What the browser shows while a tool runs.
const STATUS = { web_search: 'searching', web_fetch: 'reading', search_chats: 'recalling', calculate: 'calculating', remember: 'remembering', forget: 'remembering' };

/**
 * history: earlier messages of this chat, exactly as the API returned them (append-only), plus the new user turn.
 * send(event, data): writes a server-sent event to the browser.
 * tools: { remember(fact), forget(fact), searchChats(query) } – each returns a short result text or throws.
 * ctl: { aborted } – set by the caller when the browser goes away; the running request is then cancelled.
 * Returns { added: messages to store, usage, byModel, model }.
 */
export async function runTurn({ env, plan, system, history, send, tools: handlers, ctl = {} }) {
  const api = client(env);
  const tools = toolsFor(plan);
  const added = [];
  const usage = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  const byModel = {};   // the same numbers per model (a refusal fallback can answer on another model)
  let container = null, model = plan.model, last = null;

  for (let step = 0; step < 8; step++) {
    if (ctl.aborted) throw new Anthropic.APIUserAbortError();
    const params = {
      model: plan.model,
      max_tokens: plan.maxTokens,
      system,
      tools,
      messages: [...history, ...added],
      cache_control: { type: 'ephemeral' },
      output_config: { effort: plan.effort },
    };
    if (container) params.container = container;
    const stream = plan.fallbacks
      ? api.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : api.messages.stream(params);
    ctl.stream = stream;
    stream.on('text', delta => send('text', { t: delta }));
    stream.on('streamEvent', ev => {
      if (ev.type === 'content_block_start' && ev.content_block && ev.content_block.type === 'server_tool_use') send('status', { code: STATUS[ev.content_block.name] || 'working' });
    });
    const msg = await stream.finalMessage();
    ctl.stream = null;
    last = msg; model = msg.model || model;
    const u = msg.usage || {};
    usage.input += u.input_tokens || 0; usage.output += u.output_tokens || 0;
    usage.cache_read += u.cache_read_input_tokens || 0; usage.cache_write += u.cache_creation_input_tokens || 0;
    const bm = byModel[model] ||= { requests: 0, input: 0, output: 0, cache_read: 0, cache_write: 0, searches: 0 };
    bm.requests++; bm.input += u.input_tokens || 0; bm.output += u.output_tokens || 0;
    bm.cache_read += u.cache_read_input_tokens || 0; bm.cache_write += u.cache_creation_input_tokens || 0;
    bm.searches += (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
    if (msg.container && msg.container.id) container = msg.container.id;
    added.push({ role: 'assistant', content: msg.content });

    // Sources from web citations, for the browser to show under the answer.
    const src = [];
    for (const b of msg.content) if (b.type === 'text' && Array.isArray(b.citations)) for (const c of b.citations) if (c.url && !src.some(s => s.url === c.url)) src.push({ url: c.url, title: c.title || c.url });
    if (src.length) send('sources', { list: src.slice(0, 8) });

    if (msg.stop_reason === 'pause_turn') continue;            // a server tool loop paused: resume
    if (msg.stop_reason === 'refusal') { send('notice', { code: 'refusal' }); break; }
    if (msg.stop_reason === 'max_tokens') { send('notice', { code: 'max_tokens' }); break; }
    if (msg.stop_reason !== 'tool_use') break;

    const calls = msg.content.filter(b => b.type === 'tool_use');
    if (!calls.length) break;
    const results = [];
    for (const call of calls) {
      let text, isError = false;
      send('status', { code: STATUS[call.name] || 'working' });
      try {
        if (call.name === 'remember') {
          const fact = str(call.input, 'fact', 300);
          if (!fact) throw new Error('Invalid input: give one short fact (max 300 characters).');
          if (SENSITIVE.test(fact)) throw new Error('Not saved: this looks like sensitive data (passwords, bank, card or ID numbers are never stored).');
          text = await handlers.remember(fact); send('remembered', { fact });
        } else if (call.name === 'forget') {
          const fact = str(call.input, 'fact', 300);
          if (!fact) throw new Error('Invalid input: give the fact to remove.');
          const removed = await handlers.forget(fact);
          text = `Removed: ${removed.join(' | ')}`; send('forgot', { facts: removed });
        } else if (call.name === 'search_chats') {
          const q = str(call.input, 'query', 100);
          if (!q) throw new Error('Invalid input: give one to four words to search for.');
          text = await handlers.searchChats(q);
        } else if (call.name === 'calculate') {
          const e = str(call.input, 'expression', 300);
          if (!e) throw new Error('Invalid input: give one expression.');
          text = `${e} = ${calculate(e)}`;
        } else throw new Error('Unknown tool.');
      } catch (e) { text = String(e && e.message || 'The tool failed.'); isError = true; }
      results.push({ type: 'tool_result', tool_use_id: call.id, content: text, ...(isError ? { is_error: true } : {}) });
    }
    added.push({ role: 'user', content: results });
  }
  if (last && last.stop_reason === 'pause_turn') send('notice', { code: 'paused' });
  return { added, usage, byModel, model };
}

// A short title for a new chat, from its first exchange. Cheap model, no thinking; falls back to the first words.
export async function makeTitle(env, model, userText, answer) {
  const api = client(env);
  const msg = await api.messages.create({
    model, max_tokens: 30, thinking: { type: 'disabled' }, output_config: { effort: 'low' },
    system: 'Write a title of 2 to 6 words for this chat, in the language of the user’s message. Plain text: no quotes, no full stop, no emoji.',
    messages: [{ role: 'user', content: `User: ${userText.slice(0, 600)}\n\nAssistant: ${answer.slice(0, 600)}` }],
  });
  const t = msg.content.filter(b => b.type === 'text').map(b => b.text).join('').replace(/["“”„*#\n]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').trim();
  return { title: t.slice(0, 60), usage: msg.usage || {}, model: msg.model || model };
}
export { MEMORY_MAX };
