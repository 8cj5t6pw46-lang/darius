// Zugriffsregeln: Kann ein Kunde an fremde Daten, an Gratis-Zugang oder über seine Grenzen kommen?
import { makeDb } from './pg.mjs';
const db = await makeDb(); let bad = 0;
const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : JSON.stringify(x)); };
const no = async (n, f) => { try { const r = await f(); ok(n, r && r.affectedRows === 0 && !r.rows.length, r); } catch (e) { ok(n, true); } };
const code = async f => { try { await f(); return ''; } catch (e) { return e.message; } };
const A = await db.newUser('a@x.de'), B = await db.newUser('b@x.de'), a = (s, p) => db.as('authenticated', A, s, p), b = (s, p) => db.as('authenticated', B, s, p), an = (s, p) => db.as('anon', null, s, p), sv = (s, p) => db.as('service_role', null, s, p);

ok('neues Konto startet mit 14 Tagen Testphase', (await a(`select plan,status,access_until>now()+interval '13 days' t from accounts`)).rows[0].t);
await a(`insert into docs(user_id,id,data) values($1,'kontor_v3','{"ts":1}')`, [A]);
await a(`insert into pub(biz_id,user_id,data) values('bizaaa',$1,'{"off":false,"name":"A"}')`, [A]);
ok('eigene Daten lesbar', (await a('select * from docs')).rows.length === 1);
ok('fremde Daten unsichtbar', (await b('select * from docs')).rows.length === 0);
ok('fremdes Konto unsichtbar', (await b('select * from accounts')).rows.length === 1);
await no('fremde Daten nicht änderbar', () => b(`update docs set data='{}' where user_id=$1`, [A]));
await no('fremde Daten nicht löschbar', () => b('delete from docs where user_id=$1', [A]));
await no('nichts im Namen anderer anlegen', () => b(`insert into docs(user_id,id,data) values($1,'x','{}')`, [A]));
await no('eigene Daten nicht anderen unterschieben', () => a('update docs set user_id=$1', [B]));
await no('fremde Buchungsseite nicht übernehmen', () => b(`insert into pub(biz_id,user_id,data) values('bizaaa',$1,'{}') on conflict(biz_id) do update set data='{}',user_id=excluded.user_id`, [B]));
for (const t of ['accounts', 'docs', 'pub', 'bookings', 'kora_usage']) await no('ohne Anmeldung kein Zugriff auf ' + t, () => an('select * from ' + t));
for (const [n, s] of [['Tarif', `update accounts set plan='pro'`], ['Laufzeit', `update accounts set access_until='2099-01-01'`], ['Kora-Zähler', 'update kora_usage set calls=0'], ['Preise', 'update plans set price_cents=0'], ['Konto löschen/neu', 'delete from accounts']]) await no('Kunde kann nicht selbst ändern: ' + n, () => a(s));
for (const s of [`select kora_take('${A}')`, `select kora_cost('${A}','2026-12-01',1,true)`, `select abo_set('c','s','pro','active','2099-01-01',false,1)`, 'select on_new_user()']) ok('Server-Funktion gesperrt: ' + s.slice(7, 22), /permission denied|cannot be called|trigger functions/.test(await code(() => a(s)) + (await code(() => an(s)))), 0);

// Kora-Kontingent
const lim = (await db.query(`select kora_limit l from plans where id='trial'`)).rows[0].l; let last;
const m0 = '2000-01-01', done = c => sv('select kora_cost($1,$2,$3,false)', [A, m0, c]);
let n = 0; for (let i = 0; i < lim; i++) if ((await sv('select kora_take($1) r', [A])).rows[0].r.ok) n++;
ok('viele Fragen gleichzeitig: Reserve hält die Kostengrenze', n === 20, n);
for (let i = 0; i < n; i++) await done(1000); ok('Reserve kommt zurück, echte Kosten bleiben', Number((await a('select cost_micros from kora_usage')).rows[0].cost_micros) === n * 1000);
for (let i = n; i < lim + 3; i++) { last = (await sv('select kora_take($1) r', [A])).rows[0].r; if (last.ok) await done(1000); }
ok('Kora stoppt am Limit', last.ok === false && last.code === 'limit_reached' && (await a('select calls from kora_usage')).rows[0].calls === lim, last);
let t = (await sv('select kora_take($1) r', [B])).rows[0].r; await sv('select kora_cost($1,$2,$3,true)', [B, t.month, 500]);
ok('fehlgeschlagene Frage zählt nicht', (await b('select calls,cost_micros from kora_usage')).rows[0].calls === 0);
t = (await sv('select kora_take($1) r', [B])).rows[0].r; await sv('select kora_cost($1,$2,$3,false)', [B, t.month, 3000000]);
ok('Kostengrenze stoppt auch', (await sv('select kora_take($1) r', [B])).rows[0].r.code === 'limit_reached');

// Testphase zählt über den Monatswechsel, ein neues Abo beginnt mit vollem Kontingent, danach zählt jeder Monat neu
const C = await db.newUser('c@x.de'), take = async () => (await sv('select kora_take($1) r', [C])).rows[0].r;
await db.query(`insert into kora_usage(user_id,month,calls) values($1,'2000-01-01',$2)`, [C, lim - 1]);
let c1 = await take(), c2 = await take(); ok('Testphase: ein Zähler für alle 14 Tage', c1.ok && c1.month === '2000-01-01' && c1.calls === lim && c2.code === 'limit_reached', [c1, c2]);
await db.query(`update accounts set plan='basis',status='active' where user_id=$1`, [C]);
c1 = await take(); ok('nach dem Kauf volles Kontingent', c1.ok && c1.calls === 1 && c1.limit === 20 && c1.month !== '2000-01-01', c1);
await db.query(`update kora_usage set calls=20 where user_id=$1 and month<>'2000-01-01'`, [C]); ok('Abo stoppt am Monatslimit', (await take()).code === 'limit_reached');
await db.query(`update kora_usage set month=(month-interval '1 month')::date where user_id=$1 and month<>'2000-01-01'`, [C]); c1 = await take(); ok('Abo beginnt im neuen Monat neu', c1.ok && c1.calls === 1, c1);
await db.query('delete from auth.users where id=$1', [C]);

{ const sql = /```sql\n(select case when u\.month[\s\S]*?)```/.exec((await import('node:fs')).readFileSync(new URL('../README.md', import.meta.url), 'utf8'))[1]; const r = (await db.query(sql)).rows; ok('Kora-Auswertung aus der Anleitung läuft', r.length === 1 && Number(r[0].customers_using_kora) === 2 && Number(r[0].cost_usd) === 3.04, r); }

// Online-Buchung
const T1 = 'a'.repeat(48), T2 = 'b'.repeat(48), it = (id, o = {}) => JSON.stringify({ id, biz: 'bizaaa', date: '2027-01-05', time: '10:00', name: 'Kunde', tel: '0170', status: 'neu', ...o });
ok('Buchungsseite ohne Konto lesbar', (await an(`select book_page('bizaaa') p`)).rows[0].p.name === 'A');
await an('select book_send($1,$2)', [T1, it('r001')]);
ok('Betrieb sieht Anfrage', (await a('select * from bookings')).rows.length === 1);
ok('anderer Betrieb sieht sie nicht', (await b('select * from bookings')).rows.length === 0);
ok('anderer Endkunde sieht sie nicht', (await an('select book_mine($1) m', [T2])).rows[0].m.length === 0);
await a(`update bookings set answer='{"status":"ok"}' where id='r001'`);
ok('Antwort kommt an', (await an('select book_mine($1) m', [T1])).rows[0].m[0].answer.status === 'ok');
ok('fremde Anfrage nicht stornierbar', /invalid/.test(await code(() => an('select book_send($1,$2)', [T2, it('r001', { status: 'storno' })]))));
await no('Betrieb kann Anfrage nicht umschreiben', () => a(`update bookings set data='{}'`));
await no('anderer Betrieb kann nicht antworten', () => b(`update bookings set answer='{}'`));
await an('select book_send($1,$2)', [T1, it('r001', { status: 'storno', name: 'Anders' })]);
{ const d = (await a('select data from bookings')).rows[0].data; ok('Stornieren ändert nur den Status', d.status === 'storno' && d.name === 'Kunde', d); }
for (let i = 2; i < 5; i++) await an('select book_send($1,$2)', [T1, it('r00' + i)]);
ok('höchstens 3 offene Anfragen', /rate_limited/.test(await code(() => an('select book_send($1,$2)', [T1, it('r009')]))));
ok('kurzes Kennzeichen abgelehnt', /invalid/.test(await code(() => an('select book_send($1,$2)', ['kurz', it('r010')]))));
ok('kaputte Anfrage abgelehnt', /invalid/.test(await code(() => an('select book_send($1,$2)', [T2, it('r011', { date: 'x' })]))));
ok('unbekannter Betrieb abgelehnt', /not_found/.test(await code(() => an('select book_send($1,$2)', [T2, it('r012', { biz: 'gibtsnicht' })]))));

await db.query(`update bookings set created_at=now()-interval '130 days',data=data||'{"date":"2020-01-01"}' where id='r002'`); await db.query(`update bookings set created_at=now()-interval '130 days',data=data||'{"date":"2099-01-01"}' where id='r003'`);
await an('select book_send($1,$2)', [T2, it('r020')]);
{ const r = (await a('select id from bookings')).rows.map(x => x.id); ok('alte Anfragen werden gelöscht, künftige Termine bleiben', !r.includes('r002') && r.includes('r003') && r.includes('r020'), r); }

// Belege
await a(`insert into storage.objects(bucket_id,name) values('belege',$1)`, [A + '/x']);
ok('fremde Belege unsichtbar', (await b('select * from storage.objects')).rows.length === 0);
await no('Beleg nicht in fremden Ordner', () => b(`insert into storage.objects(bucket_id,name) values('belege',$1)`, [A + '/y']));

// Stripe-Stand
await db.query(`update accounts set stripe_customer_id='cus_a' where user_id=$1`, [A]);
await sv(`select abo_set('cus_a','sub_1','pro','active',now()+interval '30 days',false,200)`);
ok('Abo aktiv', (await a('select plan,status from accounts')).rows[0].plan === 'pro');
await sv(`select abo_set('cus_a','sub_1','basis','canceled',now(),false,100)`);
ok('altes Ereignis ändert nichts', (await a('select status from accounts')).rows[0].status === 'active');
await db.query(`update accounts set access_until=now()-interval '1 minute' where user_id=$1`, [A]);
await no('abgelaufen: kein Speichern', () => a(`insert into docs(user_id,id,data) values($1,'neu','{}')`, [A]));
await no('abgelaufen: kein Ändern', () => a(`update docs set data='{}'`));
ok('abgelaufen: eigene Daten bleiben lesbar', (await a('select * from docs')).rows.length === 1);
ok('abgelaufen: Buchungsseite zu', (await an(`select book_page('bizaaa') p`)).rows[0].p === null);
ok('abgelaufen: Kora zu', (await sv('select kora_take($1) r', [A])).rows[0].r.code === 'plan_required');

ok('zu großer Block abgelehnt', /docs_size/.test(await code(() => b(`insert into docs(user_id,id,data) values($1,'gross',to_jsonb(repeat('x',500000)))`, [B]))));
await b(`insert into docs(user_id,id,data) select $1,'k'||i,'{}' from generate_series(1,600) i`, [B]);
ok('höchstens 600 Blöcke', /quota/.test(await code(() => b(`insert into docs(user_id,id,data) values($1,'k601','{}')`, [B]))));
ok('vorhandene Blöcke trotzdem änderbar', !(await code(() => b(`insert into docs(user_id,id,data) values($1,'k1','{"a":1}') on conflict(user_id,id) do update set data=excluded.data`, [B]))));
await db.query('delete from auth.users where id=$1', [A]);
ok('Konto löschen entfernt alles', (await db.query('select (select count(*) from docs where user_id=$1)+(select count(*) from pub)+(select count(*) from bookings)+(select count(*) from accounts where user_id=$1) n', [A])).rows[0].n == 0);
console.log(bad ? bad + ' FEHLER' : 'ALLES OK'); process.exit(bad ? 1 : 0);
