/* Kora: Alltagsfragen, Mitteilungen, Aktionen mit krummen Eingaben */
import{createRequire}from'node:module';import fs from'node:fs';
const{chromium}=createRequire(import.meta.url)('playwright');
const HTML=fs.readFileSync(process.env.APP||new URL('../../index.html',import.meta.url),'utf8');
(async()=>{const b=await chromium.launch();let bad=0,n=0;const err=[];
await Promise.all(['detailing','beauty','trainer','service','restaurant','handwerk','freelance','shop'].map(async ty=>{const c=await b.newContext({viewport:{width:390,height:800}});await c.route('**/*',r=>r.request().url()==='https://app.test/'?r.fulfill({contentType:'text/html; charset=utf-8',body:HTML}):r.abort());const p=await c.newPage();p.on('pageerror',e=>err.push(ty+' '+e.message));await p.goto('https://app.test/');await p.click('[data-ty="'+ty+'"]');await p.fill('#ob-n','Testbetrieb');await p.click('#ob-go');await p.waitForTimeout(800);
const r=await p.evaluate(()=>{closeSheet();const m=T().mod,out=[],ok=(c,t)=>out.push([!!c,t]);
const A=q=>{const r=vaLocal(q);return r?r.antwort:null},K=S.invoices.find(r=>r.status==='offen'&&r.k&&r.kind!=='korr'),k=K.k,nach=k.split(' ').pop(),t=today();
// Mitteilungen und Aufträge → nie als Frage behandeln
[`${k} hat die Rechnung bezahlt`,`${nach} hat bezahlt`,`Rechnung ${K.nr} ist bezahlt`,`${k} bezahlt bar 50`,'Heute 200 Euro eingenommen','hab heute 45€ für Sprit ausgegeben','Termin heute um 15 Uhr mit Lisa','Müller sagt den Termin heute ab','Auftrag Müller ist fertig','Stell die offene Rechnung auf bezahlt','Umsatz heute 500 Euro bar','Setz die Rechnung von '+k+' auf bezahlt','Kannst du mir eine Rechnung machen für '+k,'Schreib '+k+' eine Erinnerung','Rechnung offen lassen bei '+k,'Hilf mir bei einer Rechnung an '+k,'Hat Xaver schon bezahlt?','Ist die Rechnung von Xaver Unbekannt bezahlt?','Ist Rechnung 99999 bezahlt?','Welche Rechnungen sind offen und wann kommt Lisa?','Trag morgen einen Termin ein','Termin '+k+' Samstag','Warum ist mein Umsatz so niedrig?','Wie erreiche ich mein Umsatzziel?','Bestellung Müller ist raus','Lisa braucht morgen frei','ja','heute'].forEach(q=>ok(A(q)===null,'KI: '+q+' → '+A(q)));
// Zahlen stimmen
const e=n=>eurS(n),N=monthNums(ymOf(t)),P=monthNums(prevYm(ymOf(t),1));
const o=S.invoices.filter(r=>r.status==='offen'&&r.kind!=='korr'&&ckey(r.k)===ckey(k)),sum=o.reduce((a,r)=>a+rOpen(r),0);
const has=(q,...x)=>{const a=A(q);ok(a&&x.every(y=>a.includes(y)),q+' → '+a+'  [soll '+x+']')};
has(`Ist die Rechnung von ${k} schon bezahlt?`,'Nein',k,e(sum));has(`Hat ${k} schon bezahlt`,'Nein');has(`Ist Rechnung ${K.nr} bezahlt?`,K.nr,'offen');
has('Wer schuldet mir noch Geld?',e(customers().reduce((a,c)=>a+c.open,0)));has('Umsatz letzten Monat',e(P.ins));has('Umsatz diesen Monat',e(N.ins));has('was hab ich gestern verdient',dayIncome(addDays(t,-1))?e(dayIncome(addDays(t,-1))):'nichts');
has('Was hab ich diesen Monat ausgegeben?',e(N.exs));has('Wofür gebe ich am meisten aus?',e(N.exs));has('Welche Rechnungen sind überfällig?','überfällig');has('danke','Gern');has('Hey Kora, wer ist mein bester Kunde?',customers().sort((a,b)=>b.rev-a.rev)[0].n);
has(`Was kostet ${S.items[0].t}?`,e(num(S.items[0].p)));has('was muss ich heute noch machen',S.todos.some(x=>!x.done)?'offen':'Keine');
S.goal=1e6;has('Erreiche ich mein Monatsziel?','Es fehlen',e(1e6-N.ins));S.goal=0;
const c0=customers().find(c=>c.tel);if(c0)has('Wie ist die Nummer von '+c0.n+'?',c0.tel);
VA.hist=[{role:'assistant',content:'Soll ich das eintragen?'}];ok(A('passt')===null,'passt nach Rückfrage');VA.hist=[];
if(m==='termine'){has('wer kommt heute','Heute');has('termine morgen','Morgen');has('wann hab ich wieder was frei','nächste freie');
 let d=addDays(t,1);while(!(freeTimes(d)||[]).length)d=addDays(d,1);const f=freeTimes(d)[0],w=WDL[parseDay(d).getDay()];
 has(`Ist am ${w} um ${fromMin(f)} Uhr frei?`,'Ja');S.bk.push({id:'x1',k:'Zed Test',it:[],date:d,time:fromMin(f),price:10,status:'offen'});if(!team().length)has(`Ist am ${w} um ${fromMin(f)} Uhr frei?`,'Nein');has('Wann kommt Zed Test?',fromMin(f));has(`Termine am ${w}`,'Am '+w===''?'':'');S.bk=S.bk.filter(b=>b.id!=='x1');
 const cl=[0,1,2,3,4,5,6].find(x=>!S.hours.days.includes(x));if(cl!=null&&cl!==parseDay(t).getDay()&&cl!==parseDay(addDays(t,1)).getDay())has(`Ist ${WDL[cl]} noch frei?`,'geschlossen');
 let z=vaRun([{typ:'termin',kunde:'Nacht Eule',datum:addDays(t,3),zeit:'23:30',leistungen:[]}]);ok(z.warn.join().includes('außerhalb'),'Öffnungszeiten-Hinweis '+z.warn);z.undo.forEach(f=>f());}
if(m==='auftraege'){has('was ist gerade in arbeit','Arbeit');const j=S.jobs.find(x=>x.status==='fertig');if(j){S.lockTo=t;let z=vaRun([{typ:'auftrag_status',id:j.id,status:'bezahlt'}]);ok(!z.done.length&&j.status==='fertig','festgeschrieben: Auftrag');delete S.lockTo;z=vaRun([{typ:'auftrag_status',id:j.id,status:'fertig'}]);ok(!z.done.length,'gleicher Status');}}
if(m==='bestellungen')has('was muss heute noch raus','Bestellung');
if(m==='tische'){has('Ist noch ein Tisch frei?','frei');has('Reservierungen heute','Heute');const x=S.tables.filter(y=>y.state==='frei').pop();let z=vaRun([{typ:'reservierung',tisch:'Tisch '+x.name,name:'A',zeit:'19:00',personen:2}]);ok(z.done[0]&&z.done[0].txt.includes('Tisch '+x.name+' '),'Tisch nach Namen '+JSON.stringify(z.done.map(d=>d.txt)))}
// Aktionen: krumme Eingaben, dann alles zurück
const snap=()=>JSON.stringify([S.exp,S.inc,S.todos,S.customers,S.notes,S.invoices.map(r=>[r.id,r.status]),S.goal,S.times,S.plan]);let s0=snap();
let z=vaRun([{typ:'ausgabe',betrag:'1.200,50',wofuer:'Test'},{typ:'einnahme',betrag:'49,90 €',wofuer:'x'},{typ:'aufgabe',text:'Anrufen',faellig:'2026-13-45'},{typ:'rechnung_bezahlt',id:K.id}]);
ok(S.exp.some(x=>x.amt===1200.5&&x.note==='Test'),'Betrag 1.200,50 '+JSON.stringify(S.exp.slice(-1)));ok(S.inc.some(x=>x.amt===49.9),'Betrag 49,90 €');ok(!S.todos.slice(-1)[0].due,'falsches Datum → leer: '+S.todos.slice(-1)[0].due);ok(K.status==='bezahlt'||S.invoices.find(r=>r.id===K.id).status==='bezahlt','bezahlt');
z.undo.slice().reverse().forEach(f=>f());ok(snap()===s0,'Rückgängig stellt alles her');
z=vaRun([null,'x',{typ:'ausgabe'},{typ:'einnahme',betrag:-5},{typ:'kunde'},{typ:'plan',titel:'x',von:'10:00',bis:'09:00'},{typ:'nix'},{typ:'nachricht',an:'Xaver',text:'hi'}]);ok(!z.done.length&&snap()===s0,'Unsinn ändert nichts '+JSON.stringify(z.done.map(d=>d.txt)));
if(c0){const vn=c0.n.split(' ')[0].toLowerCase();if(customers().filter(c=>vaTok(c.n).includes(vn)).length===1){z=vaRun([{typ:'nachricht',an:c0.n.split(' ')[0],text:'hi'}]);ok(z.done.length===1,'Nachricht nur mit Vorname')}}
return out});
n+=r.length;r.filter(x=>!x[0]).forEach(x=>{bad++;console.log('FEHLER',ty,x[1])});await c.close()}));
console.log(`${n-bad} von ${n} in Ordnung`,err.join('\n'));console.log(bad||err.length?'FEHLER':'ALLES OK');await b.close();process.exit(bad||err.length?1:0)})()
