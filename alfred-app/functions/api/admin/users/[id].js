// POST /api/admin/users/:id { action }  →  support actions on one account. Every action is written to the admin log.
//   set_plan { plan: 'pro' | 'free' }   give Pro for free, or take a manual Pro away (not a paid one: cancel that in Stripe)
//   block / unblock                     blocked accounts cannot log in; their sessions end at once
//   reset_link                          returns a one-hour password link for you to pass on yourself
//   send_reset                          emails the password link (needs email set up)
//   verify                              marks the email as confirmed (only after you have checked it yourself)
//   reset_usage                         gives back today's messages
import { json, readJson, route, HttpError, berlinDay } from '../../../_lib/util.js';
import { requireAdmin, logAdmin } from '../../../_lib/admin.js';
import { endAllSessions } from '../../../_lib/auth.js';
import { makeToken, sendLinkMail, mailReady, appUrl } from '../../../_lib/mail.js';

const PAID = ['active', 'trialing', 'past_due'];
export const onRequestPost = route(async ({ request, env, params }) => {
  const admin = await requireAdmin(env, request);
  const b = await readJson(request);
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(params.id)).first();
  if (!u) throw new HttpError(404, 'not_found', 'User not found.');
  const now = new Date().toISOString();
  let out = { ok: true }, detail = '';
  switch (b.action) {
    case 'set_plan': {
      const plan = b.plan === 'pro' ? 'pro' : 'free';
      if (plan === 'free' && PAID.includes(u.stripe_sub_status)) throw new HttpError(409, 'paid_sub', 'This user pays for Pro through Stripe. Cancel the subscription in Stripe instead.');
      await env.DB.prepare('UPDATE users SET plan = ? WHERE id = ?').bind(plan, u.id).run();
      detail = plan; break;
    }
    case 'block':
      if (u.id === admin.id) throw new HttpError(400, 'self', 'You cannot block yourself.');
      await env.DB.batch([env.DB.prepare('UPDATE users SET disabled_at = ? WHERE id = ?').bind(now, u.id), endAllSessions(env, u.id)]);
      break;
    case 'unblock':
      await env.DB.prepare('UPDATE users SET disabled_at = NULL WHERE id = ?').bind(u.id).run(); break;
    case 'reset_link':
      if (u.disabled_at) throw new HttpError(409, 'blocked', 'Unblock the account first.');
      out.link = `${appUrl(env, request)}/#reset=${await makeToken(env, u.id, 'reset')}`; break;
    case 'send_reset': {
      if (u.disabled_at) throw new HttpError(409, 'blocked', 'Unblock the account first.');
      if (!mailReady(env)) throw new HttpError(503, 'mail_not_ready', 'Email is not set up yet. Use "Copy reset link" instead.');
      const link = `${appUrl(env, request)}/#reset=${await makeToken(env, u.id, 'reset')}`;
      if (!(await sendLinkMail(env, { to: u.email, lang: u.lang, kind: 'reset', link }))) throw new HttpError(502, 'mail_failed', 'The email could not be sent.');
      break;
    }
    case 'verify':
      await env.DB.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(now, u.id).run(); break;
    case 'reset_usage':
      await env.DB.prepare('DELETE FROM usage WHERE user_id = ? AND day = ?').bind(u.id, berlinDay()).run(); break;
    default:
      throw new HttpError(400, 'bad_action', 'Unknown action.');
  }
  await logAdmin(env, admin, b.action, u.email, detail);
  return json(out);
});
