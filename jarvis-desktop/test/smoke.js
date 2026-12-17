// Smoke test for the Alfred app: loads index.html with a fake Claude runtime
// (fake data only), on a phone and a desktop size, and fails on page errors or sideways scrolling.
// Run: node jarvis-desktop/test/smoke.js   (needs Playwright + Chromium)
const {chromium}=require('playwright');const path=require('path');
const FILE='file://'+path.resolve(__dirname,'..','index.html');
const td=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
const mock=`(()=>{
const data={reminders:[{id:'r1',title:'Cédari Sample nachfragen',due_date:'2026-12-14',priority:'high',category:'business',status:'pending'},{id:'r2',title:'Steuer-Ordner sortieren',due_date:'2026-12-20',priority:'medium',category:'money',status:'pending'}],
facts:[{id:'f1',fact:'Intensive bleibt bei 150 €',topic:'ccd',date:'2026-12-14'}],
ledger:[{id:'l1',date:'2026-12-10',type:'income',business:'ccd',amount:150},{id:'l2',date:'2026-12-02',type:'expense',business:'ccd',amount:45.9}],
leads:[{id:'k1',name:'Pizzeria Da Mario',town:'Landstuhl',trade:'Pizzeria',status:'contacted',next:'Demo zeigen',next_date:'2026-12-10',value:599},{id:'k2',name:'Friseur Schnitt',town:'Ramstein',status:'won',value:899}],
memory:[{id:'projects',text:'| Project | Status | Next | Due |\\n|---|---|---|---|\\n| Cédari launch | waiting | sample | 2027-01-26 |\\n| Old | done | - | 2026-01-01 |'}],chats:[]};
const snap=a=>({docs:a.map(d=>({id:d.id,exists:true,data:()=>{const {id,...r}=d;return r},metadata:{fromCache:false}})),metadata:{fromCache:false}});
window.__writes=[];
const db={collection:p=>({onSnapshot:(n)=>{setTimeout(()=>n(snap(data[p]||[])),50);return()=>{}},add:async d=>{window.__writes.push([p,d]);return {id:'x'}}}),doc:p=>({set:async d=>window.__writes.push(['set',p,d]),update:async d=>window.__writes.push(['upd',p,d]),delete:async()=>window.__writes.push(['del',p])})};
const soon=(()=>{const d=new Date(Date.now()+10*60000);const p=d.toLocaleString('sv-SE',{timeZone:'Europe/Berlin'}).replace(' ','T');return p.slice(0,16)+':00'})();
const desktop={app:{dock:{setIcon:async()=>{},setBadge:async()=>{}}},window:{setOptions:async()=>{},show:async()=>{}},permissions:{state:async p=>p?'granted':{shortcuts:'granted',notifications:'granted','menu-bar':'granted'}},globalShortcut:{register:async()=>{}},tray:{set:async o=>{window.__tray=o.menu.map(m=>m.label)}},notification:{show:async o=>{(window.__notes=window.__notes||[]).push(o.body)}}};
const mcp={listTools:async()=>({servers:[{server:'Gmail',tools:[]},{server:'Google Drive',tools:[]},{server:'Google Calendar',tools:[]},{server:'Shopify',tools:[]}]}),
 watchTool:(s,t,i,h)=>{if(s==='Google Calendar'){window.__calq=i;setTimeout(()=>h({type:'data',result:{payload:{summary:'me@example.com',events:[{id:'e1',summary:'BMW X5 Intensive',start:{dateTime:soon},end:{dateTime:soon.slice(0,11)+'23:59:00'},location:'Kaiserstraße 80'},{id:'e2',summary:'Training',start:{dateTime:'2026-12-15T18:00:00Z'},end:{dateTime:'2026-12-15T19:30:00Z'}},{id:'e3',summary:'Urlaub',start:{date:'2026-12-15'},end:{date:'2026-12-16'}}]}}}),60);return()=>{}}setTimeout(()=>h({type:'data',result:{payload:{threads:[{id:'t1',viewUrl:'https://mail.google.com/x',messages:[{subject:'Termin Freitag?',sender:'kunde@example.com',addressDisplayNames:[{displayName:'Max Kunde',emailAddress:'kunde@example.com'}],snippet:'Hallo, habt ihr Freitag Zeit für einen X5?',labelIds:['UNREAD']}]}]}}}),80);return()=>{}},
 callTool:async(s,t,i)=>{window.__writes.push(['mcp',s,t,i]);if(t==='get_thread')return {payload:{messages:[{id:'m1',subject:'Termin Freitag?',sender:'kunde@example.com',labelIds:['INBOX'],toRecipients:['me@x.de']}]}};if(t==='create_event')return {payload:{id:'ev9',htmlLink:'https://calendar.google.com/x'}};return {payload:{id:'d1',viewUrl:'https://mail.google.com/d'}}}};
const sample=async(input,o)=>{window.__input=input;if(o.tools.length>16)throw new Error('at most 16 tools per call (got '+o.tools.length+')');o.tools.forEach((t,i)=>{if(new TextEncoder().encode(JSON.stringify(t.inputSchema||{})).length>4096){window.__sampleErr='tools['+i+'] ('+t.name+'): inputSchema is at most 4 KB';throw new Error(window.__sampleErr)}});const nm=o.tools.map(t=>t.name);if(new Set(nm).size!==nm.length||nm.some(n=>!/^[a-zA-Z0-9_-]{1,64}$/.test(n)))throw new Error('bad names');window.__names=nm;
 const call=(a,args)=>{for(const t of o.tools){if(t.name===a)return t.execute(args);const e=t.inputSchema.properties&&t.inputSchema.properties.action;if(e&&e.enum.includes(a))return t.execute({action:a,args})}throw new Error('no '+a)};
 const r1=await call('draft_reply',{threadId:'t1',body:'Ja, Freitag 10 Uhr passt.'});
 const ar=await call('add_reminder',{title:'X5 Freitag',due_date:'2026-12-18'});
 window.__ae=call('add_event',{title:'Website-Demo Pizzeria',date:'2026-12-16',start:'17:00',location:'Landstuhl'});const ae2=await new Promise(r=>setTimeout(()=>r(call('add_event',{title:'Nope',date:'2026-12-17'})),10));
 const al=await call('add_lead',{name:'Metzgerei Huber',town:'Kusel',website:'none',problem:'keine Website',value:499});const dl=await call('add_lead',{name:'pizzeria da mario',town:'landstuhl'});const ul=await call('update_lead',{id:'k1',status:'demo',note:'Demo gezeigt'});window.__lead=[al,dl,ul.status];
 const um=await call('update_memory',{section:'projects',action:'append',text:'- note'});
 o.onText({text:'Guten Morgen, Darius. Ich habe einen Entwurf angelegt.',delta:''});return {text:'Guten Morgen, Darius. Ich habe einen Entwurf angelegt. '+JSON.stringify([r1.to,ar.saved.due_date,um.updated])}};
sample.limits=async()=>({webSearch:false});
const caps={db,mcp,sample,desktop};
window.claude={use:async n=>caps[n]||null};
})();`;
(async()=>{const b=await chromium.launch();let bad=0;
for(const w of [390,1100]){const p=await b.newPage({viewport:{width:w,height:844}});const errs=[];
  p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.dismiss());
  await p.addInitScript(`localStorage.setItem('jv.briefed',JSON.stringify('${td}'));`+mock);
  await p.goto(FILE);await p.waitForTimeout(1500);
  if(w===390){await p.click('#tabs button[data-t="today"]');await p.waitForTimeout(300);await p.click('#tabs button[data-t="chat"]')}
  await p.fill('#inp','Hallo Alfred');await p.press('#inp','Enter');await p.waitForTimeout(1500);
  await p.click('#setBtn');await p.waitForTimeout(200);await p.click('#closeSet').catch(()=>{});
  const hs=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  const se=await p.evaluate(()=>window.__names?'':'model call refused: '+(window.__sampleErr||'unknown'));if(se)errs.push(se);
  const ok=!errs.length&&!hs;if(!ok)bad++;
  console.log(`${w}px: ${ok?'OK':'FAIL'}${errs.length?' errors: '+errs.join(' | '):''}${hs?' sideways scroll':''}`);await p.close()}
await b.close();process.exit(bad?1:0)})();
