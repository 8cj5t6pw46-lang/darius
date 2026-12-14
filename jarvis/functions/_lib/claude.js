// Streaming call to the Claude Messages API (raw fetch, no build step needed on Cloudflare).
// Rebuilds the full assistant message from the SSE events, so it can be sent back unchanged
// in the tool loop (thinking blocks with their signature, server tool results, citations),
// and reports every text delta as it arrives so Jarvis can start talking early.

const API = 'https://api.anthropic.com/v1/messages';

export async function streamClaude(env, body, onText) {
  const r = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      // Server-side fallback: if a safety classifier declines, the API retries on a fallback model.
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    },
    body: JSON.stringify({ ...body, stream: true, fallbacks: 'default' }),
  });
  if (!r.ok || !r.body) {
    const data = await r.json().catch(() => ({}));
    throw new Error((data.error && data.error.message) || `Claude API error ${r.status}`);
  }

  const msg = { content: [], stop_reason: null, container: null };
  const json = {}; // index -> partial tool input JSON
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';

  const handle = ev => {
    switch (ev.type) {
      case 'message_start':
        if (ev.message && ev.message.container) msg.container = ev.message.container;
        break;
      case 'content_block_start': {
        const b = { ...ev.content_block };
        msg.content[ev.index] = b;
        if (b.type === 'text' && b.text) onText(b.text);
        break;
      }
      case 'content_block_delta': {
        const b = msg.content[ev.index], d = ev.delta || {};
        if (!b) break;
        if (d.type === 'text_delta') { b.text = (b.text || '') + d.text; onText(d.text); }
        else if (d.type === 'input_json_delta') json[ev.index] = (json[ev.index] || '') + d.partial_json;
        else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking;
        else if (d.type === 'signature_delta') b.signature = d.signature;
        else if (d.type === 'citations_delta') (b.citations = b.citations || []).push(d.citation);
        break;
      }
      case 'content_block_stop': {
        const b = msg.content[ev.index];
        if (b && ev.index in json) {
          const raw = json[ev.index];
          try { b.input = raw ? JSON.parse(raw) : (b.input || {}); }
          catch { b.input = b.input || {}; b.input_invalid = true; }
        }
        break;
      }
      case 'message_delta':
        if (ev.delta && ev.delta.stop_reason) msg.stop_reason = ev.delta.stop_reason;
        if (ev.delta && ev.delta.container) msg.container = ev.delta.container;
        break;
      case 'error':
        throw new Error((ev.error && ev.error.message) || 'Claude stream error');
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = chunk.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
      if (!data) continue;
      let ev;
      try { ev = JSON.parse(data); } catch { continue; }
      handle(ev);
    }
  }
  msg.content = msg.content.filter(Boolean);
  return msg;
}

// What to send back as the assistant turn. After a mid-answer fallback, blocks before the
// last `fallback` block are kept only if they are text or complete server-tool pairs.
export function echoable(content) {
  const cut = content.map(b => b.type).lastIndexOf('fallback');
  const clean = b => { const { input_invalid, ...rest } = b; return rest; };
  if (cut < 0) return content.map(clean);
  const resultIds = new Set(content.filter(b => b.tool_use_id).map(b => b.tool_use_id));
  const before = content.slice(0, cut).filter(b =>
    b.type === 'text' ||
    (b.type === 'server_tool_use' && resultIds.has(b.id)) ||
    (b.tool_use_id && /_tool_result$/.test(b.type)));
  return [...before, ...content.slice(cut)].map(clean);
}
