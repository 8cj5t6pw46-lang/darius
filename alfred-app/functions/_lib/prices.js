// Anthropic list prices in US dollars per million tokens, for the cost estimate in the admin view.
// Check https://www.anthropic.com/pricing now and then; Anthropic bills in USD.
// cache_write is the 5-minute cache (1.25 × input). Web search costs $10 per 1,000 searches.
const P = {
  'claude-haiku-5-5':  { input: 0.10, output: 0.50, cache_read: 0.01, cache_write: 0.125 },
  'claude-sonnet-5-5': { input: 2.00, output: 10.00, cache_read: 0.10, cache_write: 2.50 },
  'claude-sonnet-5':   { input: 2.00, output: 10.00, cache_read: 0.20, cache_write: 2.50 },
  'claude-opus-5-5':   { input: 4.00, output: 20.00, cache_read: 0.20, cache_write: 5.00 },
  'claude-opus-5':     { input: 5.00, output: 25.00, cache_read: 0.50, cache_write: 6.25 },
  'claude-opus-4-8':   { input: 5.00, output: 25.00, cache_read: 0.50, cache_write: 6.25 },
  'claude-haiku-4-5':  { input: 1.00, output: 5.00, cache_read: 0.10, cache_write: 1.25 },
};
export const SEARCH_USD = 0.01;
// Cost of one ai_usage row in USD, or null when the model's price is unknown.
export function costUsd(row) {
  const p = P[row.model] || P[Object.keys(P).find(k => row.model.startsWith(k + '-'))];
  if (!p) return null;
  return (row.input * p.input + row.output * p.output + row.cache_read * p.cache_read + row.cache_write * p.cache_write) / 1e6
    + (row.searches || 0) * SEARCH_USD;
}
