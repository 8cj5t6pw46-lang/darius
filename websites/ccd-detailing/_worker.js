// CCD Car Detailing: customer photos for a booking.
// POST /api/fotos saves 2-4 JPEGs, GET /fotos/<id> shows them. Everything else is the normal website.
// Needs a KV namespace bound as FOTOS (Cloudflare: Settings > Bindings). Photos delete themselves after 60 days.
const DAYS = 60, MAX_FILES = 4, MIN_FILES = 2, MAX_FILE = 2e6, PER_HOUR = 20;
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...SAFE, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function save(request, env, url) {
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'origin' }, 403);
  const size = Number(request.headers.get('Content-Length'));
  if (!size || size > MAX_FILE * MAX_FILES + 10000) return json({ error: 'size' }, 413);
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const who = 'ip:' + hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip + new Date().toISOString().slice(0, 13))));
  const used = Number(await env.FOTOS.get(who)) || 0;
  if (used >= PER_HOUR) return json({ error: 'busy' }, 429);
  let files;
  try { files = (await request.formData()).getAll('foto'); } catch (e) { return json({ error: 'form' }, 400); }
  if (files.length < MIN_FILES || files.length > MAX_FILES) return json({ error: 'count' }, 400);
  const parts = [];
  for (const f of files) {
    if (typeof f === 'string' || f.size > MAX_FILE) return json({ error: 'size' }, 413);
    const b = new Uint8Array(await f.arrayBuffer());
    if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return json({ error: 'type' }, 415);
    parts.push(b);
  }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  const id = hex(crypto.getRandomValues(new Uint8Array(16)));
  await env.FOTOS.put(who, String(used + 1), { expirationTtl: 3600 });
  await env.FOTOS.put('f:' + id, all, { expirationTtl: DAYS * 86400, metadata: { sizes: parts.map((p) => p.length) } });
  return json({ id });
}

async function show(env, id, n) {
  const { value, metadata } = await env.FOTOS.getWithMetadata('f:' + id, 'arrayBuffer');
  const page = (body, status) => new Response('<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fotos zur Anfrage · CCD</title><style>body{margin:0;padding:24px 16px 48px;background:#081A3A;color:#fff;font:16px/1.5 system-ui,sans-serif}main{max-width:900px;margin:0 auto;display:grid;gap:16px}h1{font-size:22px;margin:0}p{margin:0;color:#C4D3EA}img{display:block;width:100%;height:auto;border-radius:14px}</style><main>' + body + '</main></html>', { status, headers: { ...SAFE, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
  if (!value || !metadata) return page('<h1>Fotos nicht gefunden</h1><p>Fotos werden nach ' + DAYS + ' Tagen automatisch gelöscht.</p>', 404);
  const sizes = metadata.sizes;
  if (n === null) return page('<h1>Fotos zur Anfrage</h1><p>' + sizes.length + ' Fotos. Tipp auf ein Foto, um es groß zu sehen.</p>' + sizes.map((_, i) => '<a href="/fotos/' + id + '/' + (i + 1) + '.jpg"><img src="/fotos/' + id + '/' + (i + 1) + '.jpg" alt="Foto ' + (i + 1) + '"></a>').join(''), 200);
  if (n < 1 || n > sizes.length) return page('<h1>Foto nicht gefunden</h1>', 404);
  const from = sizes.slice(0, n - 1).reduce((a, b) => a + b, 0);
  return new Response(value.slice(from, from + sizes[n - 1]), { headers: { ...SAFE, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/fotos') {
      if (request.method === 'GET') return json({ on: !!env.FOTOS });
      if (request.method !== 'POST') return json({ error: 'method' }, 405);
      if (!env.FOTOS) return json({ error: 'off' }, 503);
      try { return await save(request, env, url); } catch (e) { return json({ error: 'save' }, 500); }
    }
    const m = /^\/fotos\/([0-9a-f]{32})(?:\/(\d)\.jpg)?\/?$/.exec(url.pathname);
    if (m && env.FOTOS && request.method === 'GET') return show(env, m[1], m[2] ? Number(m[2]) : null);
    return env.ASSETS.fetch(request);
  }
};
