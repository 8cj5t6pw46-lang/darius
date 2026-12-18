// One chat turn with Claude: streams text to the browser, runs the remember tool, resumes paused turns.
import Anthropic from '@anthropic-ai/sdk';
import { MEMORY_MAX } from './persona.js';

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
export const toolsFor = plan => plan.web
  ? [REMEMBER, { type: 'web_search_20260318', name: 'web_search', max_uses: 3 }]
  : [REMEMBER];

export function client(env) {
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 2 });
}

// Checks a tool input against the schema (eager input streaming means the server no longer validates it).
function validFact(input) {
  if (!input || typeof input !== 'object' || typeof input.fact !== 'string') return null;
  const f = input.fact.replace(/\s+/g, ' ').trim();
  return f && f.length <= 300 ? f : null;
}
// Very small guard against obviously sensitive data ending up in memory.
const SENSITIVE = /\b(passwor|passwort|pin\b|iban|\bbic\b|credit card|kreditkart|cvv|social security|ausweisnummer|personalausweis)\b|\b(?:\d[ -]?){13,19}\b|\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/i;

/**
 * history: earlier messages of this chat, exactly as the API returned them (append-only).
 * send(event, data): writes a server-sent event to the browser.
 * remember(fact): saves a fact; returns the new memory length or throws.
 * Returns { added: messages to store, usage, model }.
 */
export async function runTurn({ env, plan, system, history, send, remember }) {
  const api = client(env);
  const tools = toolsFor(plan);
  const added = [];
  const usage = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  const byModel = {};   // the same numbers per model (a refusal fallback can answer on another model)
  let container = null, model = plan.model, last = null;

  for (let step = 0; step < 6; step++) {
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
    stream.on('text', delta => send('text', { t: delta }));
    const msg = await stream.finalMessage();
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

    // Sources from web search citations, for the browser to show under the answer.
    const src = [];
    for (const b of msg.content) if (b.type === 'text' && Array.isArray(b.citations)) for (const c of b.citations) if (c.url && !src.some(s => s.url === c.url)) src.push({ url: c.url, title: c.title || c.url });
    if (src.length) send('sources', { list: src.slice(0, 8) });

    if (msg.stop_reason === 'pause_turn') continue;            // server-side search loop paused: resume
    if (msg.stop_reason === 'refusal') { send('notice', { code: 'refusal' }); break; }
    if (msg.stop_reason === 'max_tokens') { send('notice', { code: 'max_tokens' }); break; }
    if (msg.stop_reason !== 'tool_use') break;

    const calls = msg.content.filter(b => b.type === 'tool_use');
    if (!calls.length) break;
    const results = [];
    for (const call of calls) {
      let text, isError = false;
      if (call.name !== 'remember') { text = 'Unknown tool.'; isError = true; }
      else {
        const fact = validFact(call.input);
        if (!fact) { text = 'Invalid input: give one short fact (max 300 characters).'; isError = true; }
        else if (SENSITIVE.test(fact)) { text = 'Not saved: this looks like sensitive data (passwords, bank, card or ID numbers are never stored).'; isError = true; }
        else {
          try { await remember(fact); text = 'Saved.'; send('remembered', { fact }); }
          catch (e) { text = String(e && e.message || 'Could not save.'); isError = true; }
        }
      }
      results.push({ type: 'tool_result', tool_use_id: call.id, content: text, ...(isError ? { is_error: true } : {}) });
    }
    added.push({ role: 'user', content: results });
  }
  if (last && last.stop_reason === 'pause_turn') send('notice', { code: 'paused' });
  return { added, usage, byModel, model };
}
export { MEMORY_MAX };
