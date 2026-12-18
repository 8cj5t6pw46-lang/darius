// Public: is the app set up, and what does Pro cost? Booleans only, never secret values.
import { json } from '../_lib/util.js';
import { plans, priceLabel } from '../_lib/plans.js';
import { billingReady } from '../_lib/stripe.js';
import { mailReady } from '../_lib/mail.js';
export const onRequestGet = ({ env }) => {
  const p = plans(env);
  return json({ ai: !!env.ANTHROPIC_API_KEY, billing: billingReady(env), mail: mailReady(env), price: priceLabel(env), limits: { free: p.free.daily, pro: p.pro.daily } });
};
