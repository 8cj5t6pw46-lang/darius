import Stripe from "stripe";
import { env } from "./http.ts";
// STRIPE_API_BASE wird nur in den Tests gesetzt (nachgebautes Stripe).
const base = env("STRIPE_API_BASE") ? new URL(env("STRIPE_API_BASE")) : null;
export const makeStripe = (): Stripe =>
  new Stripe(env("STRIPE_SECRET_KEY"), {
    httpClient: Stripe.createFetchHttpClient(),
    ...(base ? { host: base.hostname, port: base.port, protocol: "http" as const } : {}),
  });
