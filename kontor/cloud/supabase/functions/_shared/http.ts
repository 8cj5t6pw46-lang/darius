import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const env = (k: string, d = ""): string => Deno.env.get(k) ?? d;
export const APP_URL = env("APP_URL").replace(/\/$/, "");

export const cors = {
  "access-control-allow-origin": APP_URL ? new URL(APP_URL).origin : "null",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "vary": "origin",
};
export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "content-type": "application/json" } });

// Darf alles – nur auf dem Server verwenden.
export const admin = (): SupabaseClient =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

export interface Me { id: string; email: string }
export async function me(req: Request, sb: SupabaseClient): Promise<Me | null> {
  const t = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!t) return null;
  const { data, error } = await sb.auth.getUser(t);
  return error || !data.user ? null : { id: data.user.id, email: data.user.email ?? "" };
}
