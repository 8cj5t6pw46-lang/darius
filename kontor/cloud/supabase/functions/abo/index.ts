// Abo: öffnet die Stripe-Bezahlseite oder das Kundenportal (Zahlungsart, Rechnungen, Kündigung).
import { admin, APP_URL, cors, env, json, me, serve } from "../_shared/http.ts";
import { liveSubs, makeStripe } from "../_shared/stripe.ts";

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "invalid_argument" }, 405);
  const sb = admin(), u = await me(req, sb);
  if (!u) return json({ error: "session_expired" }, 401);
  const b = await req.json().catch(() => ({})) as { action?: string; plan?: string };
  if (!env("STRIPE_SECRET_KEY")) return json({ error: "unavailable" }, 503); // Stripe ist noch nicht eingerichtet
  try {
    const stripe = makeStripe();
    const { data: a } = await sb.from("accounts").select("stripe_customer_id,stripe_sub_id,status").eq("user_id", u.id).single();
    if (!a) return json({ error: "not_found" }, 404);
    if (b.action === "portal" || (a.stripe_sub_id && a.status !== "canceled")) {
      if (!a.stripe_customer_id) return json({ error: "not_found" }, 404);
      const s = await stripe.billingPortal.sessions.create({ customer: a.stripe_customer_id, return_url: `${APP_URL}/` });
      return json({ url: s.url });
    }
    if (b.action !== "checkout") return json({ error: "invalid_argument" }, 400);
    const { data: p } = await sb.from("plans").select("id,stripe_price").eq("id", String(b.plan)).eq("active", true).maybeSingle();
    if (!p?.stripe_price) return json({ error: "not_found" }, 404);
    let customer = a.stripe_customer_id as string | null;
    if (!customer) {
      customer = (await stripe.customers.create({ email: u.email, metadata: { user_id: u.id } }, { idempotencyKey: `kontor-customer-${u.id}` })).id;
      const { error } = await sb.from("accounts").update({ stripe_customer_id: customer }).eq("user_id", u.id);
      if (error) throw error;
    }
    // Nie zwei Abos: Stripe direkt fragen, unser Stand kann ein paar Sekunden hinterherhinken.
    if ((await liveSubs(stripe, customer)).some((x) => x.status !== "incomplete")) {
      const s = await stripe.billingPortal.sessions.create({ customer, return_url: `${APP_URL}/` });
      return json({ url: s.url });
    }
    // Schon eine offene Bezahlseite? Gleicher Tarif: dieselbe nehmen. Anderer Tarif: die alte schließen.
    const past = (await stripe.checkout.sessions.list({ customer, limit: 20 })).data;
    let again: string | null = null;
    for (const c of past.filter((x) => x.status === "open")) {
      if (!again && c.url && c.metadata?.plan === p.id && c.metadata?.price === p.stripe_price) again = c.url;
      else await stripe.checkout.sessions.expire(c.id);
    }
    if (again) return json({ url: again });
    const s = await stripe.checkout.sessions.create({
      mode: "subscription",
      metadata: { plan: p.id, price: p.stripe_price },
      customer,
      client_reference_id: u.id,
      line_items: [{ price: p.stripe_price, quantity: 1 }],
      locale: "de",
      billing_address_collection: "required",
      customer_update: { address: "auto", name: "auto" },
      tax_id_collection: { enabled: true },
      automatic_tax: { enabled: env("STRIPE_TAX") === "1" },
      success_url: `${APP_URL}/?abo=ok`,
      cancel_url: `${APP_URL}/`,
    }, { idempotencyKey: `kontor-checkout-${u.id}-${p.stripe_price}-${past[0]?.id ?? "0"}` }); // zwei Klicks gleichzeitig: dieselbe Seite
    return json({ url: s.url });
  } catch (e) {
    console.error("abo", e instanceof Error ? e.name : "");
    return json({ error: "upstream_error" }, 502);
  }
});
