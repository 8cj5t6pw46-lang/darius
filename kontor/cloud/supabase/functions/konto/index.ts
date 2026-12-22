// Konto löschen: Abo beenden, Belege löschen, Konto samt allen Daten löschen.
import { admin, cors, json, me } from "../_shared/http.ts";
import { makeStripe } from "../_shared/stripe.ts";

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "invalid_argument" }, 405);
  const sb = admin(), u = await me(req, sb);
  if (!u) return json({ error: "session_expired" }, 401);
  const b = await req.json().catch(() => ({})) as { action?: string };
  if (b.action !== "delete") return json({ error: "invalid_argument" }, 400);
  try {
    const { data: a } = await sb.from("accounts").select("stripe_sub_id,status").eq("user_id", u.id).maybeSingle();
    if (a?.stripe_sub_id && a.status !== "canceled") {
      const stripe = makeStripe();
      await stripe.subscriptions.cancel(a.stripe_sub_id);
    }
    const store = sb.storage.from("belege");
    for (let i = 0; i < 200; i++) {
      const { data, error } = await store.list(u.id, { limit: 100 });
      if (error) throw error;
      if (!data?.length) break;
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
