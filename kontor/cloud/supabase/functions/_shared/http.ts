import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const env = (k: string, d = ""): string => Deno.env.get(k) ?? d;
export const APP_URL = env("APP_URL").replace(/\/$/, "");

export const cors = {
  "access-control-allow-origin": APP_URL ? new URL(APP_URL).origin : "null",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "vary": "origin",
};
// Die Apps aus den Stores laufen unter einer eigenen Adresse (iPhone und Android). Ausgewiesen wird sich immer über das Token, nie über Cookies.
const APPS = ["capacitor://localhost", "https://localhost"];
export const serve = (h: (req: Request) => Promise<Response>) =>
  Deno.serve(async (req: Request): Promise<Response> => {
    const r = await h(req), o = req.headers.get("origin") ?? "";
    if (APPS.includes(o)) r.headers.set("access-control-allow-origin", o);
    return r;
  });
export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "content-type": "application/json" } });

// Neue Supabase-Projekte liefern den geheimen Schlüssel als Liste (SUPABASE_SECRET_KEYS), ältere als SUPABASE_SERVICE_ROLE_KEY.
export const secretKey = (): string => {
  try {
    const k = JSON.parse(env("SUPABASE_SECRET_KEYS", "{}")), v = k.default ?? Object.values(k)[0];
    if (typeof v === "string" && v) return v;
  } catch { /* alter Schlüssel */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
};
// Darf alles – nur auf dem Server verwenden.
export const admin = (): SupabaseClient =>
  createClient(env("SUPABASE_URL"), secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });

export interface Me { id: string; email: string }
export async function me(req: Request, sb: SupabaseClient): Promise<Me | null> {
  const t = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!t) return null;
  const { data, error } = await sb.auth.getUser(t);
  return error || !data.user ? null : { id: data.user.id, email: data.user.email ?? "" };
}
