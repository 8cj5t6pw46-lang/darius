// Richtet ein neues Supabase-Projekt für Velanto ein: Datenbank, Anmeldung mit Code, Server-Funktionen.
//   node supabase/setup.mjs --ref PROJEKT-ID --app https://app.deine-domain.de            zeigt nur, was passieren würde
//   node supabase/setup.mjs --ref PROJEKT-ID --app https://app.deine-domain.de --los      führt es aus
// Vor dem Hochladen der Funktionen fragt das Supabase-Programm nach. --ja beantwortet das vorab, nur mit Zustimmung des Inhabers.
// Kann gefahrlos mehrmals laufen. Zugang: SUPABASE_ACCESS_TOKEN. Weitere Schlüssel (E-Mail, Stripe, KI) kommen direkt in Supabase, nie hierher.
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
const ref = arg('ref'), app = arg('app').replace(/\/$/, ''), go = process.argv.includes('--los'), API = process.env.SUPABASE_API || 'https://api.supabase.com';
const stop = t => { console.error('Abbruch: ' + t); process.exit(1); };
if (!/^[a-z]{20}$/.test(ref)) stop('--ref fehlt (20 Buchstaben, steht in der Projekt-Adresse).');
if (!/^https:\/\/[^\s,/]+$/.test(app)) stop('--app fehlt, z. B. https://app.deine-domain.de');
if (API.startsWith('https:') && process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) process.exit(spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } }).status ?? 1);
const token = process.env.SUPABASE_ACCESS_TOKEN || stop('SUPABASE_ACCESS_TOKEN fehlt.');
const call = async (method, path, body) => {
  const r = await fetch(`${API}/v1/projects/${ref}${path}`, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), t = await r.text();
  if (!r.ok) stop(`${method} ${path || '/'} → ${r.status} ${t.slice(0, 400)}`);
  try { return JSON.parse(t); } catch { return null; }
};
const sql = async query => call('POST', '/database/query', { query });

const p = await call('GET', '');
console.log(`Projekt: ${p.name} · Region ${p.region} · ${p.status}`);
if (p.region !== 'eu-central-1') stop('Das Projekt liegt nicht in Frankfurt (eu-central-1). Bitte neu anlegen, die Region lässt sich nicht ändern.');
if (p.status !== 'ACTIVE_HEALTHY') stop('Das Projekt startet noch. In ein paar Minuten nochmal versuchen.');

// ---------- Datenbank ----------
const [{ da, hist }] = await sql("select to_regclass('public.accounts') is not null as da, to_regclass('supabase_migrations.schema_migrations') is not null as hist");
const done = hist ? (await sql('select version from supabase_migrations.schema_migrations')).map(x => x.version) : [];
if (da && !done.length) stop('Tabellen sind da, aber ohne Vermerk, welcher Stand das ist. Bitte erst prüfen.');
const todo = readdirSync(join(here, 'migrations')).filter(x => /^\d{4}_\w+\.sql$/.test(x)).sort().filter(x => !done.includes(x.slice(0, 4)));
console.log(todo.length ? 'Datenbank: einspielen ' + todo.join(', ') : 'Datenbank: schon auf dem neuesten Stand');
if (go) for (const x of todo) {
  // Alles oder nichts, und so vermerkt, dass „supabase db push“ später weiß, was schon da ist.
  await sql(`begin;\n${readFileSync(join(here, 'migrations', x), 'utf8')}\ncreate schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations(version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations(version,name) values ('${x.slice(0, 4)}','${x.slice(5, -4)}');\ncommit;`);
}

// ---------- Anmeldung ----------
const old = await call('GET', '/config/auth'), smtp = !!old.smtp_host;
const readme = readFileSync(join(here, '..', 'README.md'), 'utf8'), subject = /- Subject: `(.*)`/.exec(readme)[1], text = /- Text: `(.*)`/.exec(readme)[1];
const want = {
  site_url: app, uri_allow_list: app + '/**', external_email_enabled: true, mailer_autoconfirm: false, mailer_otp_length: 6, mailer_otp_exp: 600, password_min_length: 10,
  ...(smtp ? { smtp_max_frequency: 60, rate_limit_email_sent: Math.max(100, old.rate_limit_email_sent || 0), mailer_subjects_confirmation: subject, mailer_subjects_magic_link: subject, mailer_templates_confirmation_content: text, mailer_templates_magic_link_content: text } : {}),
};
const diff = Object.fromEntries(Object.entries(want).filter(([k, v]) => old[k] !== v));
console.log('Anmeldung: ' + (Object.keys(diff).join(', ') || 'passt schon'));
if (go && Object.keys(diff).length) await call('PATCH', '/config/auth', diff);

// ---------- Server-Funktionen ----------
const F = ['kora', 'abo', 'konto', 'stripe-webhook', 'push'];
console.log('Server: APP_URL setzen, Funktionen ' + F.join(', '));
if (go) {
  await call('POST', '/secrets', [{ name: 'APP_URL', value: app }]);
  const r = process.env.KONTOR_OHNE_FUNKTIONEN ? { status: 0 } : spawnSync('npx', ['--yes', 'supabase@' + JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8')).kontor.supabaseCli, 'functions', 'deploy', ...F, '--use-api', '--project-ref', ref, ...(process.argv.includes('--ja') ? ['--yes'] : [])], { cwd: join(here, '..'), stdio: 'inherit' });
  if (r.status) stop('Die Funktionen wurden nicht hochgeladen, siehe oben. Der Rest ist fertig.');
}

// ---------- Mitteilungen: Schlüssel einmal erzeugen, nie anzeigen. Die Datenbank sieht jede Minute nach, ob etwas dran ist ----------
const da0 = (await call('GET', '/secrets')).map(x => x.name), neu = ['VAPID_JWK', 'PUSH_KEY'].filter(x => !da0.includes(x));
console.log('Mitteilungen: ' + (neu.length ? 'einrichten' : 'schon eingerichtet'));
if (go && !da0.includes('VAPID_JWK')) await call('POST', '/secrets', [{ name: 'VAPID_JWK', value: JSON.stringify(generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })) }]);
if (go && !da0.includes('PUSH_KEY')) {
  const key = randomBytes(32).toString('hex');
  await sql(`begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
delete from vault.secrets where name='velanto_push';
select vault.create_secret('${key}','velanto_push');
select cron.schedule('velanto-push','* * * * *',$c$select net.http_post(url:='https://${ref}.supabase.co/functions/v1/push',headers:=jsonb_build_object('content-type','application/json','x-push-key',(select decrypted_secret from vault.decrypted_secrets where name='velanto_push')),body:='{}'::jsonb,timeout_milliseconds:=55000) where exists(select 1 from public.push_plan where sent_at is null and at<=now() and at>now()-interval '1 hour')$c$);
commit;`);
  // Erst danach vermerken: Bricht es vorher ab, macht der nächste Lauf alles noch einmal.
  await call('POST', '/secrets', [{ name: 'PUSH_KEY', value: key }]);
}

const names = (await call('GET', '/secrets')).map(x => x.name), miss = ['ANTHROPIC_API_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'].filter(x => !names.includes(x));
console.log(go ? '\nErledigt.' : '\nNur Vorschau. Mit --los wird es ausgeführt.');
if (!smtp) console.log('Fehlt noch: eigener E-Mail-Dienst (Authentication → Emails → SMTP). Ohne ihn kommt kein Code an, sondern nur ein Link, und nur wenige Mails pro Stunde. Danach dieses Skript nochmal starten.');
if (miss.length) console.log('Fehlt noch unter Edge Functions → Secrets: ' + miss.join(', '));
