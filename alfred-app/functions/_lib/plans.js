// Plans. Every number can be changed in Cloudflare (Settings → Variables) without touching code.
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; };
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const eff = (v, d) => EFFORTS.includes(v) ? v : d;
export function plans(env) {
  return {
    free: {
      id: 'free', daily: num(env.FREE_DAILY, 20), model: env.FREE_MODEL || 'claude-haiku-5-5', effort: eff(env.FREE_EFFORT, 'medium'),
      maxTokens: num(env.FREE_MAX_TOKENS, 2048), web: false, fallbacks: false,
    },
    pro: {
      id: 'pro', daily: num(env.PRO_DAILY, 200), model: env.PRO_MODEL || 'claude-sonnet-5-5', effort: eff(env.PRO_EFFORT, 'medium'),
      maxTokens: num(env.PRO_MAX_TOKENS, 8192), web: true,
      // Server-side refusal fallback: if a safety check declines, the API retries on a fallback model in the same call.
      fallbacks: env.PRO_FALLBACKS !== 'off',
    },
  };
}
export const planOf = (env, user) => plans(env)[user && user.plan === 'pro' ? 'pro' : 'free'];
export const priceLabel = env => env.PRO_PRICE_LABEL || '9,99 €';
