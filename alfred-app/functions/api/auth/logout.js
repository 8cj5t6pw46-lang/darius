import { json, route } from '../../_lib/util.js';
import { endSession, clearCookie } from '../../_lib/auth.js';
export const onRequestPost = route(async ({ request, env }) => {
  await endSession(env, request);
  return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
});
