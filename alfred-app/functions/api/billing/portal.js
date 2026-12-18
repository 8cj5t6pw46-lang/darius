// Stripe customer portal: cancel, change card, download invoices.
import { json, route, HttpError } from '../../_lib/util.js';
import { requireUser } from '../../_lib/auth.js';
import { stripe } from '../../_lib/stripe.js';
export const onRequestPost = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  if (!u.stripe_customer_id) throw new HttpError(400, 'no_billing', 'You do not have a subscription yet.');
  const s = await stripe(env, 'billing_portal/sessions', { customer: u.stripe_customer_id, return_url: new URL(request.url).origin + '/?billing=portal' });
  return json({ url: s.url });
});
