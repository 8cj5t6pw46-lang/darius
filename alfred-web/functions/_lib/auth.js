// One owner, one password (secret ALFRED_PASSWORD). A login sets a signed, HttpOnly cookie for 90 days.
// Changing the password (or SESSION_SECRET) signs everyone out.
const enc = new TextEncoder();
const DAYS = 90;
export const COOKIE = 'alfred_s';

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(keyText, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(keyText), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
const keyFor = env => 'alfred-session:' + env.ALFRED_PASSWORD + ':' + (env.SESSION_SECRET || '');

// Same-length comparison of two strings via their HMACs, so timing says nothing about the password.
export async function samePassword(env, given) {
  if (!env.ALFRED_PASSWORD || typeof given !== 'string') return false;
  const k = 'alfred-compare:' + (env.SESSION_SECRET || '');
  const [a, b] = await Promise.all([hmac(k, given), hmac(k, env.ALFRED_PASSWORD)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function makeCookie(env, secure) {
  const exp = Math.floor(Date.now() / 1000) + DAYS * 86400;
  const sig = await hmac(keyFor(env), 'v1.' + exp);
  return `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${secure ? '; Secure' : ''}`;
}
export const clearCookie = secure => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;

export async function signedIn(env, request) {
  if (!env.ALFRED_PASSWORD) return false;
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=(\\d+)\\.([A-Za-z0-9_-]+)'));
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > Date.now() / 1000)) return false;
  const want = await hmac(keyFor(env), 'v1.' + exp);
  if (want.length !== m[2].length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ m[2].charCodeAt(i);
  return diff === 0;
}
