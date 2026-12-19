// Tells the page it is signed in and what is set up (never the values of secrets).
import { json } from '../_lib/util.js';
export async function onRequestGet({ env }) {
  return json({ ok: true, claude: !!env.ANTHROPIC_API_KEY });
}
