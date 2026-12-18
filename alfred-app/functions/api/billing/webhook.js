// Stripe → Alfred: switches a user's plan when a subscription starts, changes or ends.
// Configure in Stripe: endpoint https://<your-domain>/api/billing/webhook with the events
// checkout.session.completed, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted
import { json, fail } from '../../_lib/util.js';
import { verifyWebhook } from '../../_lib/stripe.js';

const PRO_STATUSES = ['active', 'trialing', 'past_due'];
export async function onRequestPost({ request, env }) {
  const raw = await request.text();
  if (raw.length > 512 * 1024) return fail(413, 'too_large', 'Too large.');
  if (!(await verifyWebhook(env, raw, request.headers.get('stripe-signature')))) return fail(400, 'bad_signature', 'Invalid signature.');
  let evt; try { evt = JSON.parse(raw); } catch { return fail(400, 'bad_json', 'Invalid JSON.'); }
  const seen = await env.DB.prepare('INSERT OR IGNORE INTO stripe_events (id, created_at) VALUES (?, ?)').bind(String(evt.id), new Date().toISOString()).run();
  if (!seen.meta.changes) return json({ received: true, duplicate: true });
  const o = evt.data && evt.data.object || {};
  try {
    if (evt.type === 'checkout.session.completed' && o.mode === 'subscription') {
      const uid = o.client_reference_id || (o.metadata && o.metadata.user_id);
      if (uid) await env.DB.prepare("UPDATE users SET plan = 'pro', stripe_customer_id = ?, stripe_sub_id = ?, stripe_sub_status = 'active' WHERE id = ?")
        .bind(String(o.customer || ''), String(o.subscription || ''), String(uid)).run();
    } else if (evt.type.startsWith('customer.subscription.')) {
      const status = evt.type === 'customer.subscription.deleted' ? 'canceled' : String(o.status || '');
      const plan = PRO_STATUSES.includes(status) ? 'pro' : 'free';
      const uid = o.metadata && o.metadata.user_id;
      const r = await env.DB.prepare('UPDATE users SET plan = ?, stripe_sub_id = ?, stripe_sub_status = ?, stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE stripe_customer_id = ? OR id = ?')
        .bind(plan, String(o.id || ''), status, String(o.customer || ''), String(o.customer || ''), String(uid || '')).run();
      if (!r.meta.changes) console.warn('stripe webhook: no user for', o.customer);
    }
  } catch (e) {
    // Let Stripe retry later.
    await env.DB.prepare('DELETE FROM stripe_events WHERE id = ?').bind(String(evt.id)).run().catch(() => {});
    console.error('webhook error', e && e.message);
    return fail(500, 'server_error', 'Try again.');
  }
  return json({ received: true });
}
