// Local stand-in for the Claude API and Stripe, for tests only. Never used in production.
import http from 'node:http';
const log = [], titles = [], aborted = [];
const sse = async (res, events, delay = 0) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_mock' });
  let gone = false; res.on('close', () => { if (!res.writableEnded) gone = true; });
  for (const [type, data] of events) {
    if (gone) { aborted.push(Date.now()); return; }
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    if (delay) await new Promise(r => setTimeout(r, delay));
  }
  res.end();
};
const lastUserText = body => {
  for (let i = body.messages.length - 1; i >= 0; i--) {
    const m = body.messages[i]; if (m.role !== 'user') continue;
    const c = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
    const t = c.filter(b => b.type === 'text' && !b.text.startsWith('<alfred-context>')).at(-1); if (t) return t.text;
    if (c.some(b => b.type === 'image')) return '(photo)';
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
  if (req.url === '/__extra') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ titles, aborted })); }
  if (req.url === '/__reset') { log.length = 0; titles.length = 0; aborted.length = 0; res.writeHead(200); return res.end('ok'); }
  if (req.url.startsWith('/v1/messages')) {
    const body = JSON.parse(raw);
    // Chat titles are a separate, non-streaming call: answered here and kept out of the main log.
    if (typeof body.system === 'string' && body.system.startsWith('Write a title')) {
      titles.push(body);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ id: 'msg_t', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: '"Mock chat title."' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 50, output_tokens: 5 } }));
    }
    log.push({ path: req.url, headers: { beta: req.headers['anthropic-beta'] || null, key: req.headers['x-api-key'] ? 'set' : null }, body });
    const t = lastUserText(body), last = body.messages[body.messages.length - 1];
    const afterTool = Array.isArray(last.content) && last.content.some(b => b.type === 'tool_result');
    if (/fail-now/.test(t)) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'mock failure' } })); }
    const tool = (name, input, text = 'One moment. ') => sse(res, message(body, [{ type: 'text', text }, { type: 'tool_use', id: 'toolu_' + log.length, name, input }], 'tool_use'));
    if (/calc-me/.test(t) && !afterTool) return tool('calculate', { expression: 'round(249 * 1.19, 2)' });
    if (/calc-bad/.test(t) && !afterTool) return tool('calculate', { expression: '2 + alert(1)' });
    if (/forget-tea/.test(t) && !afterTool) return tool('forget', { fact: 'tea' });
    if (/search-chats (\w+)/.test(t) && !afterTool) return tool('search_chats', { query: t.match(/search-chats (\w+)/)[1] });
    if (/slow-please/.test(t)) return sse(res, message(body, [{ type: 'text', text: 'This is a long and slow answer that keeps going for quite a while so that you can stop it.' }], 'end_turn'), 120);
    if (/remember/i.test(t) && !afterTool) return sse(res, message(body, [{ type: 'text', text: 'One moment. ' }, { type: 'tool_use', id: 'toolu_' + log.length, name: 'remember', input: { fact: /card/.test(t) ? 'Card number 4111 1111 1111 1111' : 'Prefers short answers' } }], 'tool_use'));
    if (afterTool) { const tr = last.content.find(b => b.type === 'tool_result'); return sse(res, message(body, [{ type: 'text', text: `Noted, I will keep that in mind. Tool said: ${tr.content}` }], 'end_turn')); }
    if (/refuse-me/.test(t)) return sse(res, message(body, [{ type: 'text', text: '' }], 'refusal'));
    if (/pause-me/.test(t) && last.role === 'user') return sse(res, message(body, [{ type: 'text', text: 'Looking it up. ' }], 'pause_turn', { container: { id: 'cont_1' } }));
    if (/search/i.test(t)) return sse(res, message(body, [{ type: 'text', text: 'The price is 42 euros.', citations: [{ type: 'web_search_result_location', url: 'https://example.com/price', title: 'Example price page', cited_text: '42 euros', encrypted_index: 'x' }] }], 'end_turn', { usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 80, server_tool_use: { web_search_requests: 1 } } }));
    if (/table-please/.test(t)) return sse(res, message(body, [{ type: 'text', text: 'Here are the packages:\n\n| Package | Price |\n|---|---|\n| Basic | **80 €** |\n| Intensive | 150 € |\n\n> Prices include VAT.\n\nShall I draft an offer?' }], 'end_turn'));
    return sse(res, message(body, [{ type: 'text', text: `Good evening. You said: **${t.slice(0, 40)}** (model ${body.model}).` }], 'end_turn'));
  }
  if (req.url === '/emails') { const b = JSON.parse(raw); log.push({ path: '/emails', auth: req.headers.authorization ? 'set' : null, body: b }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'email_' + log.length })); }
  if (req.url.startsWith('/v1/checkout/sessions')) { log.push({ path: req.url, form: raw }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'cs_1', url: 'http://127.0.0.1:8788/?billing=success&mock=1' })); }
  if (req.url.startsWith('/v1/billing_portal/sessions')) { log.push({ path: req.url, form: raw }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ url: 'http://127.0.0.1:8788/?billing=portal&mock=1' })); }
  res.writeHead(404); res.end('{}');
});
server.listen(8790, '127.0.0.1', () => console.log('mock on 8790'));
