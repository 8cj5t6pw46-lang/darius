// Exact arithmetic for Alfred's calculate tool. A small parser: numbers, + - * / ^, parentheses,
// postfix % (20% = 0.2), constants pi and e, and a few functions. No eval, no variables.
const FUNCS = {
  sqrt: [1, Math.sqrt], abs: [1, Math.abs], floor: [1, Math.floor], ceil: [1, Math.ceil], exp: [1, Math.exp],
  ln: [1, Math.log], log: [1, Math.log10], log10: [1, Math.log10], sin: [1, Math.sin], cos: [1, Math.cos], tan: [1, Math.tan],
  round: [[1, 2], (x, d = 0) => { const f = 10 ** d; return Math.round((x + Number.EPSILON * Math.sign(x)) * f) / f; }],
  min: [[1, 20], Math.min], max: [[1, 20], Math.max], pow: [2, Math.pow], mod: [2, (a, b) => a % b],
};
export function calculate(input) {
  const src = String(input || '').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').trim();
  if (!src || src.length > 300) throw new Error('Give one expression of up to 300 characters.');
  const toks = src.match(/\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+|[a-z_]\w*|[-+*/^%(),]|\S/gi);
  let i = 0, depth = 0;
  const peek = () => toks[i], take = t => { if (t !== undefined && toks[i] !== t) throw new Error(`Expected "${t}" near "${toks[i] ?? 'end'}".`); return toks[i++]; };
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') v = take() === '+' ? v + term() : v - term(); return v; }
  function term() { let v = unary(); while (peek() === '*' || peek() === '/') { const op = take(), r = unary(); if (op === '/' && r === 0) throw new Error('Division by zero.'); v = op === '*' ? v * r : v / r; } return v; }
  // -2^2 = -4 and 2^3^2 = 512, as in maths.
  function unary() { if (peek() === '-') { take(); return -unary(); } if (peek() === '+') { take(); return unary(); } return power(); }
  function power() { const b = postfix(); if (peek() === '^') { take(); return b ** unary(); } return b; }
  function postfix() { let v = atom(); while (peek() === '%') { take(); v /= 100; } return v; }
  function atom() {
    if (++depth > 60) throw new Error('Expression is nested too deeply.');
    try {
      const t = take();
      if (t === undefined) throw new Error('The expression ends too early.');
      if (/^[\d.]/.test(t)) { const n = Number(t.replace(/_/g, '')); if (!Number.isFinite(n)) throw new Error(`"${t}" is not a number.`); return n; }
      if (t === '(') { const v = expr(); take(')'); return v; }
      const name = t.toLowerCase();
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (FUNCS[name]) {
        const [arity, fn] = FUNCS[name]; take('(');
        const args = [expr()]; while (peek() === ',') { take(); args.push(expr()); } take(')');
        const [lo, hi] = Array.isArray(arity) ? arity : [arity, arity];
        if (args.length < lo || args.length > hi) throw new Error(`${name} takes ${lo === hi ? lo : lo + '–' + hi} value(s).`);
        return fn(...args);
      }
      throw new Error(`Unknown "${t}". Use numbers, + - * / ^ %, parentheses and: ${Object.keys(FUNCS).join(', ')}, pi, e.`);
    } finally { depth--; }
  }
  const v = expr();
  if (i < toks.length) throw new Error(`Unexpected "${toks[i]}".`);
  if (!Number.isFinite(v)) throw new Error('The result is not a finite number.');
  return Number(v.toPrecision(15));
}
