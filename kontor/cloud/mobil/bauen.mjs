// Baut die Oberfläche für die iPhone- und Android-App nach mobil/www (dieselbe App wie im Web, ohne Service Worker und ohne Verkauf).
// node mobil/bauen.mjs [--prod] [--config datei.json] [--app index.html] [--out ordner]   danach: npm run sync (in mobil/)
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url)), A = process.argv.slice(2), i = A.indexOf('--out');
const out = resolve(i >= 0 ? A[i + 1] : join(here, 'www')); if (i >= 0) A.splice(i, 2);
execFileSync('node', [join(here, '..', 'web', 'build.mjs'), ...A, '--out', out], { stdio: 'inherit' });
for (const f of ['sw.js', '_headers', 'manifest.webmanifest', 'neuigkeit.json', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-voll-512.png']) rmSync(join(out, f), { force: true });
buildSync({ entryPoints: [join(here, 'nativ.js')], outfile: join(out, 'nativ.js'), bundle: true, minify: true, format: 'iife', target: ['safari15', 'chrome90'], legalComments: 'inline' });

const csp = /Content-Security-Policy: (.*)/.exec(readFileSync(join(here, '..', 'web', 'build.mjs'), 'utf8')); if (!csp) throw new Error('Sicherheitsregeln in web/build.mjs nicht gefunden');
const api = new URL(/"supabaseUrl":"([^"]+)"/.exec(readFileSync(join(out, 'config.js'), 'utf8'))[1]).origin;
const regeln = csp[1].replace('${api}', api).replace(/;\s*frame-ancestors[^;]*/, '').replaceAll("'self'", "'self' capacitor://localhost https://localhost");
// Oben sitzen Uhr und Kamera: In der App reicht die Oberfläche bis an den Rand.
const css = `<style>html.nativ{--sat:env(safe-area-inset-top,0px);-webkit-touch-callout:none}
html.nativ .top{padding-top:calc(10px + var(--sat))}html.nativ .sheet{max-height:min(92vh,calc(100vh - var(--sat) - 12px))}html.nativ.kbd .sheet,html.nativ .kbd .sheet{max-height:calc(var(--vh,92vh) - 8px - var(--sat))}html.nativ .kg{padding-top:calc(24px + var(--sat))}
html.nativ .top,html.nativ .tabs,html.nativ .btn,html.nativ .chip{-webkit-user-select:none;user-select:none}</style>`;
const f = join(out, 'index.html'); let h = readFileSync(f, 'utf8');
const swap = (re, by) => { if (!re.test(h)) throw new Error('nicht gefunden: ' + re); h = h.replace(re, () => by); };
swap(/<link rel="manifest"[^>]*>\n/, ''); swap(/<link rel="apple-touch-icon"[^>]*>\n/, '');
swap(/<meta name="apple-mobile-web-app-title"[^>]*>\n<meta name="apple-mobile-web-app-capable"[^>]*>\n<meta name="mobile-web-app-capable"[^>]*>\n/, `<meta http-equiv="Content-Security-Policy" content="${regeln}">\n`);
swap(/<script src="runtime\.js"><\/script>/, '<script src="nativ.js"></script>\n<script src="runtime.js"></script>');
swap(/<\/head>/, css + '\n</head>');
writeFileSync(f, h);
console.log('App-Oberfläche: ' + out);
