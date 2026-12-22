// Nachrichten von Stripe: Abo begonnen, verlängert, Zahlung offen, gekündigt.
// Ohne Anmeldung erreichbar (verify_jwt = false), aber nur mit gültiger Stripe-Unterschrift.
import Stripe from "stripe";
import { admin, env } from "../_shared/http.ts";
import { makeStripe } from "../_shared/stripe.ts";
import { readSub } from "../_shared/abo.ts";

const crypto = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req: Request): Promise<Response> => {
  const sig = req.headers.get("stripe-signature");
  if (req.method !== "POST" || !sig) return new Response("bad request", { status: 400 });
  // Ohne Schlüssel nichts annehmen. 500: Stripe versucht es später erneut.
  if (!env("STRIPE_SECRET_KEY") || !env("STRIPE_WEBHOOK_SECRET")) return new Response("not configured", { status: 500 });
  const stripe = makeStripe();
  let ev: Stripe.Event;
  try {
    ev = await stripe.webhooks.constructEventAsync(await req.text(), sig, env("STRIPE_WEBHOOK_SECRET"), undefined, crypto);
  } catch {
    return new Response("bad signature", { status: 400 });
  }
  if (!ev.type.startsWith("customer.subscription.")) return new Response("ok");
  try {
    // Stand frisch holen: Nachrichten können in falscher Reihenfolge ankommen.
    const s = await stripe.subscriptions.retrieve((ev.data.object as Stripe.Subscription).id);
    const a = readSub(s), sb = admin(), customer = typeof s.customer === "string" ? s.customer : s.customer.id;
    const { data: acc } = await sb.from("accounts").select("stripe_sub_id,status").eq("stripe_customer_id", customer).maybeSingle();
    // Das Ende eines alten Abos darf ein neues nicht abschalten.
    if (acc && a.status === "canceled" && acc.stripe_sub_id && acc.stripe_sub_id !== s.id) return new Response("ok");
    const { data: p } = await sb.from("plans").select("id").eq("stripe_price", a.price).maybeSingle();
    if (!p) console.error("stripe-webhook: Preis ohne Tarif", a.price);
    const { error } = await sb.rpc("abo_set", { p_customer: customer, p_sub: s.id, p_plan: p?.id ?? null, p_status: a.status, p_until: a.until, p_cancel: a.cancel, p_event_at: ev.created });
    if (error) throw error;
    return new Response("ok");
  } catch (e) {
    console.error("stripe-webhook", e instanceof Error ? e.name : "");
    return new Response("retry", { status: 500 }); // Stripe versucht es erneut
  }
});
