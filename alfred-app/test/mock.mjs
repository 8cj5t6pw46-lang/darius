// Local stand-in for the Claude API and Stripe, for tests only. Never used in production.
import http from 'node:http';
const log = [];
const sse = (res, events) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_mock' });
  for (const [type, data] of events) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.end();
};
const lastUserText = body => {
  for (let i = body.messages.length - 1; i >= 0; i--) {
    const m = body.messages[i]; if (m.role !== 'user') continue;
    const c = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
    const t = c.find(b => b.type === 'text'); if (t) return t.text;
  }
  return '';
};
function message(body, content, stop, extra = {}) {
  const ev = [['message_start', { message: { id: 'msg_' + log.length, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 80 } , ...extra } }]];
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
  if (req.url.startsWith('/v1/messages')) {
    const body = JSON.parse(raw);
    log.push({ path: req.url, headers: { beta: req.headers['anthropic-beta'] || null, key: req.headers['x-api-key'] ? 'set' : null }, body });
    const t = lastUserText(body), last = body.messages[body.messages.length - 1];
    const afterTool = Array.isArray(last.content) && last.content.some(b => b.type === 'tool_result');
    if (/fail-now/.test(t)) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'mock failure' } })); }
    if (/remember/i.test(t) && !afterTool) return sse(res, message(body, [{ type: 'text', text: 'One moment. ' }, { type: 'tool_use', id: 'toolu_' + log.length, name: 'remember', input: { fact: /card/.test(t) ? 'Card number 4111 1111 1111 1111' : 'Prefers short answers' } }], 'tool_use'));
    if (afterTool) return sse(res, message(body, [{ type: 'text', text: 'Noted, I will keep that in mind.' }], 'end_turn'));
    if (/refuse-me/.test(t)) return sse(res, message(body, [{ type: 'text', text: '' }], 'refusal'));
    if (/pause-me/.test(t) && last.role === 'user') return sse(res, message(body, [{ type: 'text', text: 'Looking it up. ' }], 'pause_turn', { container: { id: 'cont_1' } }));
    if (/search/i.test(t)) return sse(res, message(body, [{ type: 'text', text: 'The price is 42 euros.', citations: [{ type: 'web_search_result_location', url: 'https://example.com/price', title: 'Example price page', cited_text: '42 euros', encrypted_index: 'x' }] }], 'end_turn', { usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 80, server_tool_use: { web_search_requests: 1 } } }));
    if (false) return sse(res, message(body, [{ type: 'text', text: 'The price is 42 euros.', citations: [{ type: 'web_search_result_location', url: 'https://example.com/price', title: 'Example price page', cited_text: '42 euros', encrypted_index: 'x' }] }], 'end_turn'));
    return sse(res, message(body, [{ type: 'text', text: `Good evening. You said: **${t.slice(0, 40)}** (model ${body.model}).` }], 'end_turn'));
  }
  if (req.url === '/emails') { const b = JSON.parse(raw); log.push({ path: '/emails', auth: req.headers.authorization ? 'set' : null, body: b }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'email_' + log.length })); }
  if (req.url.startsWith('/v1/checkout/sessions')) { log.push({ path: req.url, form: raw }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'cs_1', url: 'http://127.0.0.1:8788/?billing=success&mock=1' })); }
  if (req.url.startsWith('/v1/billing_portal/sessions')) { log.push({ path: req.url, form: raw }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ url: 'http://127.0.0.1:8788/?billing=portal&mock=1' })); }
  res.writeHead(404); res.end('{}');
});
server.listen(8790, '127.0.0.1', () => console.log('mock on 8790'));
