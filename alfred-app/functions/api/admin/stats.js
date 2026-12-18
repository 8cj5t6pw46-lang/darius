// GET /api/admin/stats  →  numbers for the owner: users, messages, Pro, estimated AI cost, recent admin actions.
// Never returns chat content or memory.
import { json, route, berlinDay } from '../../_lib/util.js';
import { requireAdmin } from '../../_lib/admin.js';
import { costUsd } from '../../_lib/prices.js';
import { priceLabel } from '../../_lib/plans.js';
import { mailReady } from '../../_lib/mail.js';
import { billingReady } from '../../_lib/stripe.js';

const DAYS = 30;
export const onRequestGet = route(async ({ request, env }) => {
  await requireAdmin(env, request);
  const today = berlinDay(), days = [];
  // Count back from today's date at noon UTC, so clock changes (23- or 25-hour days) never skip or repeat a day.
  const noon = Date.parse(today + 'T12:00:00Z');
  for (let i = DAYS - 1; i >= 0; i--) days.push(new Date(noon - i * 86400000).toISOString().slice(0, 10));
  const from = days[0], month = today.slice(0, 8) + '01';
  const week = new Date(Date.now() - 7 * 86400000).toISOString();
  const [u, usage, signups, ai, log] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) total, SUM(email_verified_at IS NOT NULL) verified, SUM(disabled_at IS NOT NULL) blocked,
      SUM(plan = 'pro') pro, SUM(plan = 'pro' AND stripe_sub_status IN ('active','trialing','past_due')) paying, SUM(created_at >= ?) new7 FROM users`).bind(week),
    env.DB.prepare('SELECT day, SUM(count) messages, SUM(count > 0) active FROM usage WHERE day >= ? GROUP BY day').bind(from),
    env.DB.prepare('SELECT substr(created_at, 1, 10) day, COUNT(*) n FROM users WHERE created_at >= ? GROUP BY day').bind(from),
    env.DB.prepare('SELECT * FROM ai_usage WHERE day >= ?').bind(from),
    env.DB.prepare('SELECT admin_email, action, target_email, detail, created_at FROM admin_log ORDER BY id DESC LIMIT 25'),
  ]);
  const c = u.results[0];
  const byDay = Object.fromEntries(usage.results.map(r => [r.day, r]));
  const sign = Object.fromEntries(signups.results.map(r => [r.day, r.n]));
  const costDay = {}, models = {};
  let unknown = false;
  for (const r of ai.results) {
    const usd = costUsd(r); if (usd === null) unknown = true;
    costDay[r.day] = (costDay[r.day] || 0) + (usd || 0);
    const m = models[r.model] ||= { model: r.model, requests: 0, input: 0, output: 0, cache_read: 0, cache_write: 0, searches: 0, usd: 0, priced: usd !== null };
    for (const k of ['requests', 'input', 'output', 'cache_read', 'cache_write', 'searches']) m[k] += r[k];
    m.usd += usd || 0;
  }
  const sum = pred => Object.entries(costDay).filter(([d]) => pred(d)).reduce((n, [, v]) => n + v, 0);
  const price = Number(String(priceLabel(env)).replace(/[^\d,.]/g, '').replace(',', '.')) || 0;
  return json({
    setup: { ai: !!env.ANTHROPIC_API_KEY, billing: billingReady(env), mail: mailReady(env) },
    users: { total: c.total || 0, verified: c.verified || 0, blocked: c.blocked || 0, pro: c.pro || 0, paying: c.paying || 0, new7: c.new7 || 0 },
    today: { messages: (byDay[today] || {}).messages || 0, active: (byDay[today] || {}).active || 0, usd: costDay[today] || 0 },
    income: { price_label: priceLabel(env), monthly_eur: Math.round((c.paying || 0) * price * 100) / 100 },
    cost: { month_usd: sum(d => d >= month), days30_usd: sum(() => true), unknown_models: unknown, models: Object.values(models).sort((a, b) => b.usd - a.usd) },
    days: days.map(d => ({ day: d, messages: (byDay[d] || {}).messages || 0, active: (byDay[d] || {}).active || 0, signups: sign[d] || 0, usd: costDay[d] || 0 })),
    log: log.results,
  });
});
