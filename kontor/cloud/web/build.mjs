// Baut aus kontor/index.html (dieselbe App wie in Claude) die Kaufversion in dist/.
// node web/build.mjs [--prod] [--config datei.json] [--app index.html] [--out ordner]
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const prod = process.argv.includes('--prod');
const cfgFile = resolve(arg('config', join(root, 'config.json')));
const stop = t => { console.error('Abbruch: ' + t); process.exit(1); };
if (!existsSync(cfgFile)) stop('config.json fehlt – config.example.json kopieren und ausfüllen.');
const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
const out = resolve(arg('out', join(root, 'dist')));
if (/service_role|sb_secret_/.test(cfg.supabaseKey)) stop('supabaseKey ist ein geheimer Schlüssel. Hier gehört nur der öffentliche (publishable/anon) hinein.');
try { const p = JSON.parse(Buffer.from(String(cfg.supabaseKey).split('.')[1] || '', 'base64url').toString() || '{}'); if (p.role === 'service_role') stop('supabaseKey ist der geheime service_role-Schlüssel.'); } catch { /* kein JWT */ }

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'fonts'), { recursive: true });

// ---------- Hinweis „Neue Version“: nr hochzählen = offene Apps zeigen ihn; gleich lassen = Update kommt still ----------
const neu = JSON.parse(readFileSync(resolve(arg('neuigkeit', join(here, 'neuigkeit.json'))), 'utf8'));
if (!Number.isInteger(neu.nr) || neu.nr < 0 || !Number.isInteger(neu.pflichtAb) || neu.pflichtAb < 0 || neu.pflichtAb > neu.nr) stop('neuigkeit.json: nr und pflichtAb müssen ganze Zahlen sein, pflichtAb höchstens so groß wie nr.');
if (typeof neu.text !== 'string' || neu.text.length > 140 || (neu.nr && !neu.text.trim())) stop('neuigkeit.json: text fehlt oder ist länger als 140 Zeichen.');
writeFileSync(join(out, 'neuigkeit.json'), JSON.stringify({ nr: neu.nr, text: neu.text.trim(), pflichtAb: neu.pflichtAb }));

// ---------- Bibliotheken und Schriften selbst ausliefern (keine Google-Server: DSGVO) ----------
const nm = p => join(root, 'node_modules', p);
copyFileSync(nm('jspdf/dist/jspdf.umd.min.js'), join(out, 'jspdf.js'));
copyFileSync(nm('@supabase/supabase-js/dist/umd/supabase.js'), join(out, 'supabase.js'));
copyFileSync(join(here, 'runtime.js'), join(out, 'runtime.js'));
const RANGE = { latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', 'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF' };
let css = '';
for (const [pkg, fam, ws] of [['inter', 'Inter', [400, 500, 600, 700, 800]], ['libre-caslon-text', 'Libre Caslon Text', [400, 700]]])
  for (const w of ws) for (const sub of ['latin-ext', 'latin']) {
    const f = `${pkg}-${sub}-${w}-normal.woff2`; copyFileSync(nm(`@fontsource/${pkg}/files/${f}`), join(out, 'fonts', f));
    css += `@font-face{font-family:"${fam}";font-style:normal;font-weight:${w};font-display:swap;src:url(fonts/${f}) format("woff2");unicode-range:${RANGE[sub]}}\n`;
  }
writeFileSync(join(out, 'fonts.css'), css);
writeFileSync(join(out, 'config.js'), 'window.KONTOR_CONFIG=' + JSON.stringify({ supabaseUrl: cfg.supabaseUrl.replace(/\/$/, ''), supabaseKey: cfg.supabaseKey, appUrl: cfg.appUrl, legalVersion: cfg.legalVersion, neu: neu.nr, login: cfg.login || [], preis: (cfg.firma || {}).umsatzsteuer === true ? 'zzgl. USt.' : '', ...(cfg.pollMs ? { pollMs: cfg.pollMs, bookMs: cfg.pollMs } : {}) }).replace(/</g, '\\u003c') + ';\n');

// ---------- App ----------
let app = readFileSync(resolve(arg('app', join(root, '..', 'index.html'))), 'utf8');
const swap = (re, by, what) => { if (!re.test(app)) stop(`In der App nicht gefunden: ${what}`); app = app.replace(re, () => by); };
swap(/<meta name="claude:search"[^>]*>\n?/, '', 'Claude-Suchtext');
swap(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\n<link rel="preconnect"[^>]*>\n<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, '<link rel="stylesheet" href="fonts.css">\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="favicon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" href="icon-180.png">\n<meta name="apple-mobile-web-app-title" content="Velanto">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="theme-color" content="#10233f">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n<script src="config.js"></script>\n<script src="supabase.js"></script>\n<script src="runtime.js"></script>', 'Schriften');
swap(/<script src="https:\/\/cdnjs[^>]*><\/script>/, '<script src="jspdf.js" defer></script>', 'PDF-Bibliothek');
if (!app.includes('window.KONTOR_CLOUD')) stop('Die App ist zu alt (window.KONTOR_CLOUD fehlt).');
const left = [...app.matchAll(/(?:src|href)="https:\/\/(?!wa\.me)[^"]+"/g)].map(m => m[0]).filter(x => !x.includes('${'));
if (left.length) console.warn('Hinweis: externe Adressen in der App:', [...new Set(left)].join(' '));
writeFileSync(join(out, 'index.html'), app);

// ---------- Rechtstexte ----------
const F = cfg.firma || {}, miss = ['name', 'inhaber', 'strasse', 'ort', 'email'].filter(k => !F[k]);
const page = (t, b) => `<!DOCTYPE html>\n<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t} – Velanto</title><link rel="stylesheet" href="fonts.css"><style>body{font:16px/1.6 Inter,system-ui,sans-serif;color:#10233f;background:#f3f5f9;margin:0;padding:24px 16px}main{max-width:720px;margin:auto;background:#fff;border:1px solid #e0e6ef;border-radius:16px;padding:24px}h1{font-size:26px;margin:0 0 16px}h2{font-size:18px;margin:28px 0 6px}a{color:#1f4a9c}.x{background:#fbf1dc;color:#8a5300;padding:12px;border-radius:10px;font-weight:600}</style></head><body><main><p><a href="./">← Velanto</a></p>${b}</main></body></html>\n`;
// Vor dem Start muss jeder dieser Punkte in config.json unter „freigabe“ auf true stehen.
const FREI = { rechtstexte: 'Rechtstexte von einer Fachperson geprüft', vertraege: 'Verträge zur Auftragsverarbeitung mit allen Diensten geschlossen', sicherungen: 'bezahlter Supabase-Tarif mit täglichen Sicherungen', zweiFaktor: 'Zwei-Faktor-Anmeldung bei allen Diensten an' };
const offen = Object.keys(FREI).filter(k => (cfg.freigabe || {})[k] !== true), D = cfg.dienste || {};
const login = (cfg.login || []).filter(x => x === 'google' || x === 'apple');
const diensteListe = '<ul>' + [
  '<b>Supabase Pte. Ltd., Singapur:</b> Datenbank, Anmeldung, Belege und Server-Funktionen. Datenbank und Belege liegen in Frankfurt am Main. Server-Funktionen können in einer anderen Region laufen. Grundlage: Standardvertragsklauseln.',
  '<b>Anthropic Ireland, Limited, Irland:</b> KI-Assistent Kora. Verarbeitung auch in den USA. Grundlage: Standardvertragsklauseln.',
  `<b>${esc(D.hosting || '[Webhoster fehlt]')}:</b> Auslieferung der App.`,
  `<b>${esc(D.mail || '[E-Mail-Dienst fehlt]')}:</b> Versand der Anmelde-Codes und Mitteilungen.`,
].map(x => `<li>${x}</li>`).join('') + '</ul>';
const V = {
  stand: esc(cfg.legalVersion), diensteListe,
  steuerSatz: F.umsatzsteuer === true ? 'Alle Preise verstehen sich zuzüglich der gesetzlichen Umsatzsteuer.' : F.umsatzsteuer === false ? 'Nach § 19 UStG berechnen wir keine Umsatzsteuer.' : '[umsatzsteuer fehlt]',
};
for (const n of ['impressum', 'datenschutz', 'datenschutz-buchung', 'agb', 'avv']) {
  const t = readFileSync(join(here, 'recht', n + '.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => V[k] ?? esc(F[k] || `[${k} fehlt]`)).replace('<!--register-->', F.register ? `<p>Registereintrag: ${esc(F.register)}</p>` : '').replace('<!--login-->', login.length ? `<p>Meldest du dich mit ${login.map(x => x === 'google' ? 'Google' : 'Apple').join(' oder ')} an, erhalten wir von dort deine E-Mail-Adresse und gegebenenfalls Namen und Profilbild. Der Anbieter erfährt, dass du dich bei Velanto anmeldest.</p>` : '').replace(/<!--ust-->/, F.ustId ? `<p>USt-IdNr.: ${esc(F.ustId)}</p>` : '').replace(/<!--tel-->/, F.telefon ? `<br>Telefon: ${esc(F.telefon)}` : '');
  writeFileSync(join(out, n + '.html'), page(/<h1>([^<]*)/.exec(t)[1], (offen.length ? '<p class="x">Testversion: Dieser Text ist noch nicht freigegeben.</p>' : '') + t + '<p style="margin-top:32px"><a href="impressum.html">Impressum</a> · <a href="datenschutz.html">Datenschutz</a> · <a href="agb.html">AGB</a> · <a href="avv.html">Auftragsverarbeitung</a></p>'));
}
if (prod && typeof F.umsatzsteuer !== 'boolean') miss.push('umsatzsteuer (true oder false)');
if (prod && offen.length) stop('In config.json unter „freigabe“ noch nicht bestätigt: ' + offen.map(k => `${k} (${FREI[k]})`).join(', '));
if (prod && (!D.hosting || !D.mail)) stop('In config.json fehlt unter „dienste“: hosting und mail (Firma und Land).');
if (prod && miss.length) stop('In config.json fehlt unter „firma“: ' + miss.join(', '));
if (prod && !/^https:\/\//.test(cfg.appUrl)) stop('appUrl muss mit https:// beginnen.');

// ---------- Als App installierbar, startet auch ohne Netz ----------
for (const f of ['icon.svg', 'favicon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-voll-512.png']) copyFileSync(join(here, 'icons', f), join(out, f));
writeFileSync(join(out, 'manifest.webmanifest'), JSON.stringify({ name: 'Velanto – dein Betrieb in einer App', short_name: 'Velanto', lang: 'de', id: './', start_url: './', scope: './', display: 'standalone', background_color: '#f3f5f9', theme_color: '#10233f', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }, ...[['icon-192.png', 192, 'any'], ['icon-512.png', 512, 'any'], ['icon-voll-512.png', 512, 'maskable']].map(([src, n, purpose]) => ({ src, sizes: `${n}x${n}`, type: 'image/png', purpose }))] }, null, 1));
const shell = ['./', 'config.js', 'supabase.js', 'runtime.js', 'jspdf.js', 'fonts.css', 'icon.svg'];
const ver = createHash('sha256'); for (const f of ['index.html', ...shell.slice(1)]) ver.update(readFileSync(join(out, f)));
writeFileSync(join(out, 'sw.js'), `const V='kontor-${ver.digest('hex').slice(0, 12)}',F=${JSON.stringify(shell)};
addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>skipWaiting()))});
addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim()))});
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(fetch(e.request).then(r=>{if(r.ok&&!u.search){const c=r.clone();caches.open(V).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||(e.request.mode==='navigate'?caches.match('./'):Response.error()))))});
addEventListener('push',e=>{let x={};try{x=e.data.json()}catch(_){}e.waitUntil(registration.showNotification(x.t||'Velanto',{body:x.d||'',icon:'icon-192.png',badge:'icon-192.png',tag:x.id||'velanto',lang:'de'}))});
addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(L=>{const c=L.find(x=>!x.url.includes('#buchen-'));return c?(c.postMessage('mt'),c.focus()):clients.openWindow('./#mt')}))});
`);
const api = new URL(cfg.supabaseUrl).origin;
writeFileSync(join(out, '_headers'), `/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ${api}; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(self), microphone=(self), geolocation=()
  Strict-Transport-Security: max-age=31536000${prod ? '' : '\n  X-Robots-Tag: noindex, nofollow'}
/sw.js
  Cache-Control: no-cache
/neuigkeit.json
  Cache-Control: no-cache
/manifest.webmanifest
  Content-Type: application/manifest+json
`);
console.log(`Fertig: ${out}${prod ? '' : '  (Testversion – für den Start mit --prod bauen)'}`);
