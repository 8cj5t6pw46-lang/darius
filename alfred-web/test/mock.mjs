// Local stand-in for the Claude API, for tests only. Never used in production.
import http from 'node:http';
const log = [];
const sse = async (res, events, delay = 0) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_mock' });
  let gone = false; res.on('close', () => { if (!res.writableEnded) gone = true; });
  for (const [type, data] of events) {
    if (gone) return;
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    if (delay) await new Promise(r => setTimeout(r, delay));
  }
  res.end();
};
// What Darius typed: Alfred puts it after "# Darius says" in the last user text.
const said = body => {
  for (let i = body.messages.length - 1; i >= 0; i--) {
    const m = body.messages[i]; if (m.role !== 'user') continue;
    const c = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
    const t = c.filter(b => b.type === 'text').map(b => b.text).join('\n');
    if (!t) continue;
    const k = t.indexOf('# Darius says\n');
    return (k >= 0 ? t.slice(k + 14) : t).split('\n\n(')[0].trim();
  }
  return '';
};
function message(body, content, stop, extra = {}) {
  const ev = [['message_start', { message: { id: 'msg_' + log.length, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 }, ...extra } }]];
  content.forEach((b, i) => {
    if (b.type === 'text') {
      ev.push(['content_block_start', { index: i, content_block: { type: 'text', text: '', ...(b.citations ? { citations: [] } : {}) } }]);
      for (const part of (b.text.match(/.{1,6}/gs) || [])) ev.push(['content_block_delta', { index: i, delta: { type: 'text_delta', text: part } }]);
      for (const c of b.citations || []) ev.push(['content_block_delta', { index: i, delta: { type: 'citations_delta', citation: c } }]);
    } else if (b.type === 'tool_use') {
      ev.push(['content_block_start', { index: i, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }]);
      ev.push(['content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }]);
    }
    ev.push(['content_block_stop', { index: i }]);
  });
  ev.push(['message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 20 } }]);
  ev.push(['message_stop', {}]);
  return ev;
}
const server = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  if (req.url === '/__log') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(log)); }
  if (req.url === '/__reset') { log.length = 0; res.writeHead(200); return res.end('ok'); }
  if (!req.url.startsWith('/v1/messages')) { res.writeHead(404); return res.end('{}'); }
  const body = JSON.parse(raw);
  const t = said(body), last = body.messages[body.messages.length - 1];
  log.push({ beta: req.headers['anthropic-beta'] || null, key: (req.headers['x-api-key'] || req.headers.authorization) ? 'set' : null, said: t, model: body.model, tools: (body.tools || []).map(x => x.name), tool_choice: body.tool_choice || null, effort: body.output_config && body.output_config.effort, thinking: body.thinking || null, images: JSON.stringify(body.messages).includes('"type":"image"'), fallbacks: body.fallbacks || null });
  const afterTool = Array.isArray(last.content) && last.content.some(b => b.type === 'tool_result');
  const has = n => (body.tools || []).some(x => x.name === n);
  const call = (name, input) => sse(res, message(body, [{ type: 'text', text: 'One moment. ' }, { type: 'tool_use', id: 'toolu_' + log.length, name, input }], 'tool_use'));
  if (afterTool) { const tr = last.content.find(b => b.type === 'tool_result'); return sse(res, message(body, [{ type: 'text', text: `Done, Darius. Tool said: ${typeof tr.content === 'string' ? tr.content : JSON.stringify(tr.content)}` }], 'end_turn')); }
  if (/remind-test/.test(t) && has('reminders')) return call('reminders', { action: 'add_reminder', args: { title: 'Call Mario about the website', due_date: '2026-12-24' } });
  if (/calc-test/.test(t) && has('rechner')) return call('rechner', { action: 'calculate', args: { expression: '249*1.19' } });
  if (/slow-please/.test(t)) return sse(res, message(body, [{ type: 'text', text: 'This is a long and slow answer that keeps going for quite a while so that you can stop it before it ends, Darius.' }], 'end_turn'), 150);
  if (/refuse-me/.test(t)) return sse(res, message(body, [{ type: 'text', text: '' }], 'refusal'));
  if (/fail-now/.test(t)) { res.writeHead(429, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } })); }
  if (/price search/.test(t)) return sse(res, message(body, [{ type: 'text', text: 'A full detail costs about 150 euros nearby.', citations: [{ type: 'web_search_result_location', url: 'https://example.com/prices', title: 'Example prices', cited_text: '150 euros', encrypted_index: 'x' }] }], 'end_turn'));
  if (/photo-test/.test(t)) return sse(res, message(body, [{ type: 'text', text: 'I can see your photo.' }], 'end_turn'));
  return sse(res, message(body, [{ type: 'text', text: `Very good, Darius. You said: ${t.slice(0, 60)}` }], 'end_turn'));
});
server.listen(Number(process.env.MOCK_PORT || 8798), '127.0.0.1', () => console.log('mock ready'));
