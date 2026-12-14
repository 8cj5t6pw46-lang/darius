// Simple password protection so nobody else can use your API key.
export function checkAuth(request, env) {
  const want = env.JARVIS_PASSWORD;
  if (!want) return 'JARVIS_PASSWORD is not set in Cloudflare.';
  const got = request.headers.get('x-jarvis-key') || '';
  if (got.length !== want.length) return 'Wrong password.';
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff ? 'Wrong password.' : null;
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
