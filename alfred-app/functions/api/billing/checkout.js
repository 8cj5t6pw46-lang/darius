// Start a Pro subscription in Stripe Checkout. The user must confirm that Pro starts at once
// (digital service, right of withdrawal ends when it starts: § 356 (5) BGB).
import { json, readJson, route, HttpError } from '../../_lib/util.js';
import { requireUser } from '../../_lib/auth.js';
import { stripe } from '../../_lib/stripe.js';
export const onRequestPost = route(async ({ request, env }) => {
  const u = await requireUser(env, request);
  const b = await readJson(request);
  if (b.start_now !== true) throw new HttpError(400, 'consent', 'Please confirm that Pro starts right away.');
  if (u.plan === 'pro' && ['active', 'trialing', 'past_due'].includes(u.stripe_sub_status)) throw new HttpError(409, 'already_pro', 'You already have Pro.');
  const origin = new URL(request.url).origin;
  const s = await stripe(env, 'checkout/sessions', {
    mode: 'subscription',
    line_items: { 0: { price: env.STRIPE_PRICE_PRO, quantity: 1 } },
    client_reference_id: u.id,
    ...(u.stripe_customer_id ? { customer: u.stripe_customer_id } : { customer_email: u.email }),
    subscription_data: { metadata: { user_id: u.id } },
    metadata: { user_id: u.id, start_now_consent: new Date().toISOString() },
    allow_promotion_codes: 'true',
    locale: u.lang === 'de' ? 'de' : 'auto',
    success_url: `${origin}/?billing=success`,
    cancel_url: `${origin}/?billing=cancel`,
  });
  return json({ url: s.url });
});
