import type Stripe from "stripe";

// Übersetzt ein Stripe-Abo in das, was Velanto speichert.
export interface Abo { status: "active" | "past_due" | "canceled"; until: string; cancel: boolean; price: string }
export function readSub(s: Stripe.Subscription, now = Date.now()): Abo {
  const item = s.items.data[0], end = (item?.current_period_end ?? 0) * 1000;
  const ended = s.status === "canceled" || s.status === "unpaid" || s.status === "incomplete_expired" || s.status === "incomplete" || s.status === "paused";
  const late = s.status === "past_due";
  return {
    status: ended ? "canceled" : late ? "past_due" : "active",
    // 3 Tage Luft, damit eine verspätete Nachricht von Stripe niemanden aussperrt; bei offener Zahlung 7 Tage
    until: new Date(ended ? Math.min(now, (s.ended_at ?? now / 1000) * 1000) : late ? (item?.current_period_start ?? 0) * 1000 + 7 * 864e5 : end + 3 * 864e5).toISOString(),
    cancel: s.cancel_at_period_end || !!s.cancel_at,
    price: item?.price.id ?? "",
  };
}
