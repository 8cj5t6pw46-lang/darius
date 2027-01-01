// Mitteilungen aufs Handy: gibt der App den öffentlichen Schlüssel und verschickt, was laut Plan dran ist.
// Das Verschicken stößt nur die Datenbank an (jede Minute, mit PUSH_KEY).
import { admin, APP_URL, cors, env, json, serve } from "../_shared/http.ts";
import { publicKey, seal, type Sub, vapid } from "../_shared/webpush.ts";

const same = (a: string, b: string): boolean => {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) d |= (x[i] ?? 0) ^ y[i];
  return d === 0;
};
const jwk = (): JsonWebKey | null => { try { return JSON.parse(env("VAPID_JWK")); } catch { return null; } };
// PUSH_TEST leitet im Test alles an einen nachgebauten Push-Dienst um.
const ziel = (e: string): string => env("PUSH_TEST") ? env("PUSH_TEST") + new URL(e).pathname : e;

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "invalid_argument" }, 405);
  const k = jwk(), key = env("PUSH_KEY"), got = req.headers.get("x-push-key");
  if (!k || !key) return json({ error: "not_configured" }, 503);
  if (got === null) return json({ key: publicKey(k) });
  if (!same(got, key)) return json({ error: "not_granted" }, 401);
  const sb = admin(), { data, error } = await sb.rpc("push_take");
  if (error) { console.error("push", error.code); return json({ error: "upstream_error" }, 502); }
  const L = (data ?? []) as (Sub & { u: string; id: string; t: string; d: string })[], weg = new Set<string>();
  const an = new Set<string>(), offen = new Map<string, { u: string; id: string }>();
  let n = 0;
  const one = async (x: typeof L[number]): Promise<void> => {
    try {
      for (let i = 0; i < 2; i++) {
        const r = await fetch(ziel(x.endpoint), {
          method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
          headers: { authorization: await vapid(k, x.endpoint, APP_URL), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "3600", urgency: "high" },
          body: await seal(x, JSON.stringify({ id: x.id, t: x.t, d: x.d })),
        });
        await r.body?.cancel();
        if (r.ok) { n++; an.add(x.u + x.id); return; }
        if (r.status === 404 || r.status === 410) { weg.add(x.endpoint); return; }
        if (r.status !== 429 && r.status < 500) { console.error("push", r.status); return; }
        await new Promise((z) => setTimeout(z, 1500));
      }
    } catch (e) { console.error("push", e instanceof Error ? e.name : ""); }
    offen.set(x.u + x.id, { u: x.u, id: x.id });
  };
  for (let i = 0; i < L.length; i += 20) await Promise.all(L.slice(i, i + 20).map(one));
  // Push-Dienst gestört und auf keinem Gerät angekommen: in der nächsten Minute noch einmal, höchstens eine Stunde lang
  for (const [k, x] of offen) if (!an.has(k)) await sb.from("push_plan").update({ sent_at: null }).eq("user_id", x.u).eq("id", x.id);
  // Abgemeldete Geräte aufräumen
  if (weg.size) await sb.from("push_subs").delete().in("endpoint", [...weg]);
  return json({ sent: n, gone: weg.size });
});
