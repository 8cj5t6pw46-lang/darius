// Runs before every request: database setup, same-origin check for changes, safe headers on API answers.
import { ensureSchema } from './_lib/schema.js';
import { fail } from './_lib/util.js';

// Expired logins, links and rate-limit windows are removed now and then (about 1 in 50 API calls).
async function cleanup(env) {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM tokens WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM rate_limits WHERE reset_at < ?').bind(now),
    env.DB.prepare('DELETE FROM stripe_events WHERE created_at < ?').bind(new Date(Date.now() - 90 * 86400000).toISOString()),
  ]).catch(e => console.error('cleanup', e && e.message));
}

export async function onRequest(ctx) {
  const { request, env, next } = ctx;
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return next();
  if (!env.DB) return fail(503, 'db_not_ready', 'The database is not connected yet (binding DB).');
  await ensureSchema(env);
  if (Math.random() < (Number(env.CLEANUP_RATE) || 0.02)) ctx.waitUntil(cleanup(env));
  const changing = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  if (changing && url.pathname !== '/api/billing/webhook') {
    const origin = request.headers.get('origin');
    if (!origin || origin !== url.origin) return fail(403, 'bad_origin', 'Request blocked.');
  }
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('referrer-policy', 'same-origin');
  if (!out.headers.has('cache-control')) out.headers.set('cache-control', 'no-store');
  return out;
}
