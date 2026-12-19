// One Claude request for the page's bridge (shim.js), streamed back as server-sent events:
//   text {t}            a piece of the answer
//   status {code}       a web search is running
//   done {message}      the full assistant message (content blocks, stop_reason, model)
//   error {code, message}
// The bridge runs the tool loop in the browser, where Alfred's tools live, and calls this once per round.
import Anthropic from '@anthropic-ai/sdk';
import { body, fail } from '../_lib/util.js';

// Model per speed tier; each can be changed with a variable in Cloudflare without touching code.
const TIERS = {
  quick:   env => ({ model: env.MODEL_QUICK || 'claude-haiku-5-5', effort: 'low', max_tokens: 8000, thinking: { type: 'disabled' } }),
  default: env => ({ model: env.MODEL_DEFAULT || 'claude-sonnet-5-5', effort: 'medium', max_tokens: 16000 }),
  complex: env => ({ model: env.MODEL_COMPLEX || 'claude-opus-5-5', effort: 'high', max_tokens: 32000 }),
};
// These models can hand a refused request to another model on the server instead of stopping.
const FALLBACK_OK = /^claude-(opus-5|sonnet-5-5|fable-5)/;

const SYSTEM = 'You are running inside Darius\' own Alfred web app (his phone and computer), not inside the Claude app. Follow the instructions in his messages.';

function codeFor(e) {
  const s = e && e.status;
  if (s === 429) return ['rate_limited', 'Too many requests right now. Try again in a moment.'];
  if (s === 401 || s === 403) return ['upstream_error', 'The Claude API key is missing or wrong (secret ANTHROPIC_API_KEY in Cloudflare).'];
  if (s === 400 || s === 413 || s === 422) return ['invalid_request', String(e.error?.error?.message || e.message || 'Invalid request.')];
  if (s === 529 || (s >= 500 && s < 600)) return ['upstream_error', 'Claude is busy right now. Try again in a moment.'];
  return ['upstream_error', String(e && e.message || 'Claude did not answer.')];
}

function cleanTools(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 40).filter(t => t && /^[A-Za-z0-9_-]{1,64}$/.test(t.name) && t.input_schema && typeof t.input_schema === 'object')
    .map(t => ({ name: t.name, description: String(t.description || '').slice(0, 10000), input_schema: t.input_schema }));
}

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return fail(503, 'not_configured', 'Add the secret ANTHROPIC_API_KEY in Cloudflare to let Alfred think.');
  const b = await body(request, 12_000_000);
  if (!b || !Array.isArray(b.messages) || !b.messages.length || b.messages.length > 400) return fail(400, 'invalid_request', 'Send {messages: [...]}.');
  const tier = (TIERS[b.tier] || TIERS.default)(env);
  const tools = cleanTools(b.tools);
  const params = {
    model: tier.model,
    max_tokens: tier.max_tokens,
    system: SYSTEM,
    messages: b.messages,
    cache_control: { type: 'ephemeral' },
    output_config: { effort: tier.effort },
  };
  if (tier.thinking) params.thinking = tier.thinking;
  if (b.webSearch) params.tools = [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }];
  else if (tools.length) {
    params.tools = tools;
    if (b.noMoreTools) params.tool_choice = { type: 'none' };
  }
  if (b.container && typeof b.container === 'string') params.container = b.container;

  const api = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 2 });
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter(), te = new TextEncoder();
  let open = true;
  const send = (type, data) => open ? w.write(te.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => { open = false; }) : null;

  (async () => {
    let stream = null;
    const stop = () => { open = false; try { stream && stream.abort(); } catch {} };
    request.signal && request.signal.addEventListener('abort', stop);
    const run = async useFallback => {
      stream = useFallback
        ? api.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : api.messages.stream(params);
      let sent = false;
      stream.on('text', t => { sent = true; send('text', { t }); });
      stream.on('streamEvent', ev => {
        if (ev.type === 'content_block_start' && ev.content_block && ev.content_block.type === 'server_tool_use') send('status', { code: 'searching' });
      });
      try { return await stream.finalMessage(); }
      catch (e) { e.sentText = sent; throw e; }
    };
    try {
      let msg;
      const fb = FALLBACK_OK.test(params.model) && env.NO_FALLBACKS !== '1';
      try { msg = await run(fb); }
      catch (e) {
        // An account or model without server-side fallbacks says so with a 400: ask again without them.
        if (fb && e && e.status === 400 && !e.sentText && /fallback|beta/i.test(String(e.message))) msg = await run(false);
        else throw e;
      }
      await send('done', { message: { content: msg.content, stop_reason: msg.stop_reason, model: msg.model, container: msg.container ? msg.container.id || null : null, usage: msg.usage || null } });
    } catch (e) {
      if (open && !(e instanceof Anthropic.APIUserAbortError)) {
        const [code, message] = codeFor(e);
        console.error('claude', e && e.status, e && e.message);
        await send('error', { code, message });
      }
    } finally {
      open = false;
      try { await w.close(); } catch {}
    }
  })();

  return new Response(readable, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}
