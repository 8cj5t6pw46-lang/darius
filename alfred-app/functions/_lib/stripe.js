// Minimal Stripe client (REST, form-encoded). Keys come from Cloudflare secrets only.
import { HttpError, timingSafeEqual } from './util.js';

function flatten(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') flatten(v, key, out); else out.append(key, String(v));
  }
  return out;
}
export const billingReady = env => !!(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_PRO);
export async function stripe(env, path, params = {}, method = 'POST') {
  if (!billingReady(env)) throw new HttpError(503, 'billing_not_ready', 'Payments are not set up yet.');
  const base = env.STRIPE_API_BASE || 'https://api.stripe.com';
  const res = await fetch(`${base}/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: method === 'GET' ? undefined : flatten(params).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('stripe error', res.status, data && data.error && data.error.message);
    throw new HttpError(502, 'billing_error', 'The payment service did not respond as expected. Please try again.');
  }
  return data;
}

// Verifies the Stripe-Signature header (HMAC-SHA256 over "timestamp.body", 5-minute tolerance).
export async function verifyWebhook(env, rawBody, header) {
  if (!env.STRIPE_WEBHOOK_SECRET || !header) return false;
  let t = null; const sigs = [];
  for (const p of header.split(',')) { const [k, v] = p.split('='); if (k === 't') t = v; if (k === 'v1') sigs.push(v); }
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${rawBody}`));
  const hex = [...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, '0')).join('');
  return sigs.some(s => timingSafeEqual(s, hex));
}
