// Prüft die Anfrage der App und baut daraus die Nachrichten für die KI.
export interface Turn { role: "user" | "assistant"; content: string }
export interface Img { type: "image/jpeg"; data: string }
export interface Ask { turns: Turn[]; images: Img[]; tier: "quick" | "default" }

const MAX_TEXT = 160_000, MAX_IMG = 2_500_000;

export function readAsk(b: unknown): Ask | string {
  if (!b || typeof b !== "object") return "invalid_argument";
  const o = b as Record<string, unknown>;
  if (!Array.isArray(o.turns) || !o.turns.length || o.turns.length > 20) return "invalid_argument";
  let size = 0;
  const turns: Turn[] = [];
  for (const t of o.turns as Record<string, unknown>[]) {
    if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.content !== "string") return "invalid_argument";
    if (!t.content.trim()) continue;
    size += t.content.length;
    turns.push({ role: t.role, content: t.content });
  }
  if (size > MAX_TEXT) return "prompt_too_large";
  if (!turns.length || turns[0].role !== "user" || turns[turns.length - 1].role !== "user") return "invalid_argument";
  const images: Img[] = [];
  for (const i of (Array.isArray(o.images) ? o.images : []) as Record<string, unknown>[]) {
    if (images.length >= 4 || !i || typeof i.data !== "string" || i.data.length > MAX_IMG || !/^[A-Za-z0-9+/=]+$/.test(i.data)) return "image_rejected";
    images.push({ type: "image/jpeg", data: i.data });
  }
  return { turns, images, tier: o.tier === "quick" ? "quick" : "default" };
}

type Text = { type: "text"; text: string; cache_control?: { type: "ephemeral" } };
type Image = { type: "image"; source: { type: "base64"; media_type: "image/jpeg"; data: string } };
export interface Msg { role: "user" | "assistant"; content: (Text | Image)[] }

// Regeln und Betriebsdaten ändern sich selten, die Uhrzeit ständig. Deshalb kommt die Uhrzeit ans Ende:
// So wird der große Teil zwischengespeichert und kostet bei der nächsten Frage nur einen Bruchteil.
export function toMessages(a: Ask): Msg[] {
  const msgs: Msg[] = [];
  const add = (role: Msg["role"], c: Msg["content"]) => {
    const l = msgs[msgs.length - 1];
    if (l && l.role === role) l.content.push(...c); else msgs.push({ role, content: c });
  };
  a.turns.forEach((t, i) => {
    if (i > 0 || a.turns.length === 1) { add(t.role, [{ type: "text", text: t.content }]); return; }
    const now = /^Jetzt: .+$/m.exec(t.content), body = now ? t.content.replace(now[0] + "\n", "") : t.content;
    const cut = body.lastIndexOf("\nDATEN\n"), c: Text[] = [];
    if (cut > 0) c.push({ type: "text", text: body.slice(0, cut), cache_control: { type: "ephemeral" } }, { type: "text", text: body.slice(cut), cache_control: { type: "ephemeral" } });
    else c.push({ type: "text", text: body, cache_control: { type: "ephemeral" } });
    if (now) c.push({ type: "text", text: now[0] });
    add(t.role, c);
  });
  if (a.images.length) {
    msgs[msgs.length - 1].content.unshift(...a.images.map((i): Image => ({ type: "image", source: { type: "base64", media_type: i.type, data: i.data } })));
  }
  return msgs;
}

// US-Dollar je 1 Mio. Tokens = Millionstel Dollar je Token: Eingabe, Ausgabe, Cache lesen
const PRICE: Record<string, [number, number, number]> = {
  "claude-opus-5-6": [4, 20, .2],
  "claude-sonnet-5-6": [2, 10, .1],
  "claude-haiku-5-5": [.1, .5, .01],
};
export interface Usage { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }
export function costMicros(model: string, u: Usage): number {
  const [i, o, r] = PRICE[model] ?? [8, 40, .8]; // unbekanntes Modell: vorsichtig hoch ansetzen
  const all = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), k = model === "claude-haiku-5-5" && all > 100_000 ? 5 : 1;
  return Math.ceil(k * (u.input_tokens * i + u.output_tokens * o + (u.cache_creation_input_tokens ?? 0) * i * 1.25 + (u.cache_read_input_tokens ?? 0) * r));
}
