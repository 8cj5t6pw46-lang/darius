// Konto löschen: Abo beenden, Belege löschen, Konto samt allen Daten löschen.
import { admin, cors, json, me, serve } from "../_shared/http.ts";
import { liveSubs, makeStripe } from "../_shared/stripe.ts";

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "invalid_argument" }, 405);
  const sb = admin(), u = await me(req, sb);
  if (!u) return json({ error: "session_expired" }, 401);
  const b = await req.json().catch(() => ({})) as { action?: string };
  if (b.action !== "delete") return json({ error: "invalid_argument" }, 400);
  try {
    const { data: a } = await sb.from("accounts").select("stripe_customer_id,stripe_sub_id,status").eq("user_id", u.id).maybeSingle();
    // Alle laufenden Abos beenden und offene Bezahlseiten schließen, nicht nur das eine, das wir kennen.
    if (a?.stripe_customer_id) {
      const stripe = makeStripe();
      for (const c of (await stripe.checkout.sessions.list({ customer: a.stripe_customer_id, status: "open", limit: 100 })).data) await stripe.checkout.sessions.expire(c.id);
      for (const s of await liveSubs(stripe, a.stripe_customer_id)) await stripe.subscriptions.cancel(s.id);
    }
    const store = sb.storage.from("belege");
    // Das Konto erst löschen, wenn wirklich kein Beleg mehr da ist. Reicht die Zeit nicht, macht der nächste Versuch weiter.
    for (let i = 0;; i++) {
      const { data, error } = await store.list(u.id, { limit: 1000 });
      if (error) throw error;
      if (!data?.length) break;
      if (i >= 200) throw new Error("belege");
      const r = await store.remove(data.map((f) => `${u.id}/${f.name}`));
      if (r.error) throw r.error;
    }
    const { error } = await sb.auth.admin.deleteUser(u.id);
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    console.error("konto", e instanceof Error ? e.name : "");
    return json({ error: "upstream_error" }, 502);
  }
});
