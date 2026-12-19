// Runs before every API request: database ready, same-origin check for changes, login required (except /api/login).
import { ensureSchema, fail } from './_lib/util.js';
import { signedIn } from './_lib/auth.js';

export async function onRequest(ctx) {
  const { request, env, next } = ctx;
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return next();
  if (!env.ALFRED_PASSWORD) return fail(503, 'not_configured', 'Set the secret ALFRED_PASSWORD in Cloudflare first.');
  if (!env.DB) return fail(503, 'db_not_ready', 'Connect the D1 database as binding DB in Cloudflare first.');
  await ensureSchema(env);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const origin = request.headers.get('origin');
    if (!origin || origin !== url.origin) return fail(403, 'bad_origin', 'Request blocked.');
  }
  if (url.pathname !== '/api/login' && !(await signedIn(env, request))) return fail(401, 'signed_out', 'Please sign in.');
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set('x-content-type-options', 'nosniff');
  if (!out.headers.has('cache-control')) out.headers.set('cache-control', 'no-store');
  return out;
}
