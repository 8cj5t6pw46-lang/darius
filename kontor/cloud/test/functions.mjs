// Server-Funktionen: Anmeldung, Kontingent, Streaming, Abo-Ablauf, Konto löschen.
import { emulator } from './emulator.mjs';
const E = await emulator({ port: 5599, app: 5600 }); let bad = 0;
const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); };
const U = await E.db.newUser('f@x.de'), T = E.jwt(U), call = (f, b, t = T) => fetch(`http://127.0.0.1:5599/functions/v1/${f}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify(b) });
const ask = async (b = { turns: [{ role: 'user', content: 'Regeln\n\nJetzt: Dienstag, 10:00 Uhr.\nKalender: x\n\nDATEN\nBetrieb: Test' }, { role: 'user', content: 'Hallo' }], tier: 'quick' }) => { const r = await call('kora', b); const t = await r.text(); return { s: r.status, l: t.trim().split('\n').map(x => { try { return JSON.parse(x); } catch { return x; } }) }; };
const acc = async () => (await E.db.query('select * from accounts where user_id=$1', [U])).rows[0], use = async () => (await E.db.query('select calls,cost_micros::int c from kora_usage where user_id=$1', [U])).rows[0];
try {
  for (const f of ['kora', 'abo', 'konto']) for (const t of ['x.y.z', 'test-anon', '', E.jwt(U, -10)]) ok(`${f}: ohne gültige Anmeldung abgelehnt`, (await call(f, { action: 'delete' }, t)).status === 401);
  let r = await ask(); const end = r.l.at(-1);
  ok('Antwort wird gestreamt', r.s === 200 && r.l.length > 3 && r.l.filter(x => x.t).map(x => x.t).join('') === E.ai.reply && end.end === 'ok' && end.left === 39, r);
  const d = E.ai.calls[0].d, c = d.messages[0].content;
  ok('Uhrzeit steht hinten, Regeln und Daten im Zwischenspeicher', d.messages.length === 1 && c.length === 4 && c[0].cache_control && c[1].text.startsWith('\nDATEN') && c[1].cache_control && c[2].text.startsWith('Jetzt:') && c[3].text === 'Hallo', c);
  ok('Modell, Aufwand, Ersatzmodell gesetzt', d.model === 'claude-opus-5-6' && d.output_config.effort === 'low' && d.fallbacks === 'default' && /server-side-fallback/.test(E.ai.calls[0].beta), [d.model, d.output_config, d.fallbacks, E.ai.calls[0].beta]);
  ok('Kosten gezählt', (await use()).calls === 1 && (await use()).c === 1000 * 4 + 200 * 20 + 5000 * .2, await use());
  E.ai.mode = 'refusal'; r = await ask(); ok('Ablehnung gemeldet', r.l.at(-1).end === 'refused', r);
  E.ai.mode = '429'; r = await ask(); ok('Überlastung gemeldet und nicht gezählt', r.l.at(-1).end === 'rate_limited' && (await use()).calls === 2, [r, await use()]);
  E.ai.mode = 'leer'; r = await ask(); ok('leere Antwort nicht gezählt', r.l.at(-1).end === 'empty_completion' && (await use()).calls === 2, r);
  E.ai.mode = 'abriss'; r = await ask(); ok('Abriss gemeldet', r.l.at(-1).end === 'upstream_error', r); E.ai.mode = 'ok';
  for (const [n, b] of [['leer', {}], ['falsche Rolle', { turns: [{ role: 'system', content: 'x' }] }], ['endet mit Kora', { turns: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] }], ['riesig', { turns: [{ role: 'user', content: 'x'.repeat(200000) }] }], ['kaputtes Bild', { turns: [{ role: 'user', content: 'a' }], images: [{ data: '<svg>' }] }]]) ok('ungültige Anfrage: ' + n, (await ask(b)).s === 400);
  r = await ask({ turns: [{ role: 'user', content: 'Beleg' }], images: [{ data: 'AAAA' }] }); ok('Foto wird mitgeschickt', E.ai.calls.at(-1).d.messages[0].content[0].type === 'image');
  await E.db.query('update kora_usage set calls=40 where user_id=$1', [U]); r = await ask(); ok('Limit erreicht', r.s === 429 && r.l[0].error === 'limit_reached', r);

  let j = await (await call('abo', { action: 'checkout', plan: 'pro' })).json(); const cs = E.stripe.calls.find(x => x.p === '/v1/checkout/sessions').f;
  ok('Bezahlseite geöffnet', /abo=ok/.test(j.url) && cs['line_items[0][price]'] === 'price_pro' && cs.mode === 'subscription' && cs.customer === 'cus_1', cs);
  ok('unbekannter Tarif abgelehnt', (await call('abo', { action: 'checkout', plan: 'trial' })).status === 404);
  E.sub('sub_1');
  ok('falsche Unterschrift abgelehnt', (await E.hook('sub_1', undefined, undefined, 'falsch')).status === 400 && (await acc()).plan === 'trial');
  ok('Abo wird aktiv', (await E.hook('sub_1', 'customer.subscription.created')).status === 200 && (await acc()).plan === 'pro' && (await acc()).status === 'active', await acc());
  ok('neues Kontingent gilt sofort', (await ask()).s === 200);
  await call('abo', { action: 'checkout', plan: 'basis' }); ok('zweites Abo unmöglich: führt ins Kundenportal', E.stripe.calls.at(-1).p === '/v1/billing_portal/sessions', E.stripe.calls.slice(-3));
  E.sub('sub_1', { cancel_at_period_end: true }); await E.hook('sub_1'); ok('Kündigung vorgemerkt, Zugang bleibt', (await acc()).cancel_at_end && (await acc()).access_until > new Date(), await acc());
  E.sub('sub_1', { status: 'past_due' }); await E.hook('sub_1'); ok('Zahlung offen: 7 Tage Frist', (await acc()).status === 'past_due' && Math.round(((await acc()).access_until - Date.now()) / 864e5) === 7, await acc());
  E.sub('sub_1', { status: 'canceled', ended_at: Math.floor(Date.now() / 1000) - 5 }); await E.hook('sub_1', 'customer.subscription.deleted'); ok('Abo beendet: Zugang zu', (await acc()).status === 'canceled' && (await acc()).access_until < new Date(), await acc());
  ok('danach Kora gesperrt', (await ask()).s === 402);
  E.sub('sub_2'); await E.hook('sub_2'); await E.hook('sub_1', 'customer.subscription.deleted'); ok('altes Abo schaltet neues nicht ab', (await acc()).status === 'active' && (await acc()).stripe_sub_id === 'sub_2', await acc());
  await E.db.query(`insert into storage.objects(bucket_id,name) values('belege',$1)`, [U + '/x']); await E.db.query(`insert into docs(user_id,id,data) values($1,'a','{}')`, [U]);
  ok('Konto löschen', (await call('konto', { action: 'delete' })).status === 200 && E.stripe.subs.sub_2.status === 'canceled' && !(await acc()) && !(await E.db.query('select 1 from storage.objects')).rows.length && !(await E.db.query('select 1 from docs')).rows.length);
  ok('gelöschtes Konto kommt nicht mehr rein', (await call('kora', { turns: [] })).status === 401);
} catch (e) { bad++; console.log('FAIL', e.stack); }
if (bad) E.procs.forEach(c => console.log('---', c.fn, c.log.slice(-900)));
E.close(); console.log(bad ? bad + ' FEHLER' : 'ALLES OK'); process.exit(bad ? 1 : 0);
