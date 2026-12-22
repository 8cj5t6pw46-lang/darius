/* Kontor – Kaufversion. Läuft vor der App und stellt bereit, was in der Claude-Version window.claude liefert:
   Anmeldung, Datenspeicher, Belege, Kora, Vorlesen, Diktieren – dazu Konto & Abo. */
(()=>{
'use strict';
const CFG=window.KONTOR_CONFIG;
const AUTH='kontor_auth',OWNER='kontor_owner',LOCAL=['kontor_multi_v2','kontor_base','kontor_va','kontor_multi_v2_defekt'];
const ls={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const readUid=()=>{try{const s=JSON.parse(ls.get(AUTH)||'null');return s&&s.user&&s.user.id||null}catch(e){return null}};
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const err=(code,text)=>Object.assign(new Error(code),{code,text});
const isBook=()=>/^#buchen-[a-z0-9]{4,40}$/.test(location.hash||'');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const deDate=s=>new Date(s).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});
const euro=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR',minimumFractionDigits:c%100?2:0});

/* ---------- Lokale Daten gehören immer genau einem Konto ---------- */
let UID=readUid();
function bindLocal(uid){
  const o=ls.get(OWNER);if(o===uid)return;
  if(o){const st={};LOCAL.forEach(k=>{const v=ls.get(k);if(v!=null)st[k]=v});if(Object.keys(st).length)ls.set('kontor_stash_'+o,JSON.stringify(st))}
  LOCAL.forEach(ls.del);
  try{const st=JSON.parse(ls.get('kontor_stash_'+uid)||'null');if(st)LOCAL.forEach(k=>{if(st[k]!=null)ls.set(k,st[k])})}catch(e){}
  ls.del('kontor_stash_'+uid);ls.set(OWNER,uid);
}
if(UID)bindLocal(UID);

const sb=supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{storageKey:AUTH,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}});
let recover=/type=recovery/.test(location.hash);
const deadLink=/[#&]error_code=/.test(location.hash);if(deadLink)history.replaceState(null,'',location.pathname);
sb.auth.onAuthStateChange((ev,s)=>{
  if(ev==='PASSWORD_RECOVERY'){recover=true;setTimeout(()=>gate('neu'),0);return}
  const id=s&&s.user&&s.user.id||null;
  if(id===UID)return;
  if(recover){UID=id;return}
  if(isBook()&&!UID&&!id)return;
  location.reload();
});

/* ---------- Fehler ---------- */
function fail(e,status){
  const m=String(e&&e.message||''),c=String(e&&e.code||'');
  for(const k of['quota_exceeded','rate_limited','invalid_argument','not_found'])if(m.includes(k))return err(k);
  if(c==='23514'||c==='22P02')return err('invalid_argument');
  if(c==='42501')return err('not_granted');
  if(status===401||c==='PGRST301'||c==='PGRST303')return err('session_expired');
  if(status===429)return err('resource_exhausted');
  return err('unavailable');
}
async function q(b){let r;try{r=await b}catch(e){throw err('unavailable')}if(r.error)throw fail(r.error,r.status);return r.data}
const snap=(id,d)=>({id,exists:d!=null,data:()=>d==null?undefined:d,metadata:{hasPendingWrites:false}});

/* ---------- Datenspeicher ---------- */
let bookTok=ls.get('kontor_book');
const token=()=>{if(!bookTok){bookTok=[...crypto.getRandomValues(new Uint8Array(24))].map(x=>x.toString(16).padStart(2,'0')).join('');ls.set('kontor_book',bookTok)}return bookTok};
let mine=null;
const loadMine=async()=>{mine=await q(sb.rpc('book_mine',{p_token:token()}))||[];return mine};
const WATCH=[];
function poll(fn,ms){
  let dead=false,run=false;const w={go:async()=>{if(dead||run||document.hidden||navigator.onLine===false)return;run=true;try{await fn()}catch(e){}run=false}};
  WATCH.push(w);w.go();const t=setInterval(w.go,ms);
  return()=>{dead=true;clearInterval(t);const i=WATCH.indexOf(w);if(i>=0)WATCH.splice(i,1)};
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)WATCH.forEach(w=>w.go())});
addEventListener('online',()=>WATCH.forEach(w=>w.go()));
function docRef(path){
  const p=String(path).split('/'),id=p[p.length-1];
  if(p[0]==='data'){
    const get=async()=>{const r=await q(sb.from('docs').select('data').eq('user_id',UID).eq('id',id).maybeSingle());return snap(id,r&&r.data)};
    return{get,
      async set(data,o){
        const row={user_id:UID,id,data,updated_at:new Date().toISOString()};
        if(!o||!('expect'in o)){await q(sb.from('docs').upsert(row));return}
        /* nur schreiben, wenn seit dem Lesen niemand anderes gespeichert hat */
        if(o.expect==null){let r;try{r=await sb.from('docs').insert(row)}catch(e){throw err('unavailable')}if(r.error)throw r.error.code==='23505'?err('conflict'):fail(r.error,r.status);return}
        const r=await q(sb.from('docs').update({data,updated_at:row.updated_at}).eq('user_id',UID).eq('id',id).eq('data->>ts',String(o.expect)).select('id'));
        if(!r||!r.length)throw err('conflict');
      },
      async delete(){await q(sb.from('docs').delete().eq('user_id',UID).eq('id',id))},
      onSnapshot(cb){let last;return poll(async()=>{const s=await get(),j=JSON.stringify(s.data()||null);if(j===last)return;last=j;cb(s)},CFG.pollMs||12000)}};
  }
  if(p[0]==='pub')return{
    async get(){
      if(UID){const r=await q(sb.from('pub').select('data').eq('biz_id',id).maybeSingle());if(r)return snap(id,r.data)}
      return snap(id,await q(sb.rpc('book_page',{p_biz:id})));
    },
    async set(data){await q(sb.from('pub').upsert({biz_id:id,user_id:UID,data,updated_at:new Date().toISOString()}))}};
  if(p[0]==='req')return{
    async get(){const m=await loadMine();return snap(id,m.length?{items:m.map(x=>x.item)}:null)},
    async set(d){
      const old=new Map((mine||await loadMine()).map(x=>[x.item.id,x.item]));
      for(const it of d.items||[]){const o=old.get(it.id);if(!o||o.status!==it.status)await q(sb.rpc('book_send',{p_token:token(),p_item:it}))}
      await loadMine();
    }};
  if(p[0]==='ans')return{
    async get(){const x=(await loadMine()).find(y=>y.item.id===id);return snap(id,x&&x.answer)},
    async set(answer){const r=await q(sb.from('bookings').update({answer}).eq('id',id).select('id'));if(!r||!r.length)throw err('not_granted')}};
  throw err('invalid_argument');
}
const books={cb:[],last:'',on:false};
function collRef(name){return{onSnapshot(cb){
  books.cb.push({name,cb});
  const emit=rows=>books.cb.forEach(c=>c.cb({docs:c.name==='req'?rows.map(r=>snap(r.id,{items:[r.data]})):rows.filter(r=>r.answer).map(r=>snap(r.id,r.answer))}));
  if(books.on){if(books.rows)emit(books.rows)}
  else{books.on=true;poll(async()=>{const rows=await q(sb.from('bookings').select('id,data,answer').gte('created_at',new Date(Date.now()-90*864e5).toISOString()).order('created_at',{ascending:false}).limit(500)),j=JSON.stringify(rows);if(j===books.last)return;books.last=j;books.rows=rows;emit(rows)},CFG.bookMs||25000)}
  return()=>{books.cb=books.cb.filter(c=>c.cb!==cb)}}}}
/* liegen gebliebene Datenblöcke (abgebrochene Speicherungen) aufräumen */
async function sweep(){
  const old=await q(sb.from('docs').select('id').eq('user_id',UID).like('id','kc\\_%').lt('updated_at',new Date(Date.now()-864e5).toISOString()));
  if(!old||!old.length)return;const m=(await docRef('data/kontor_v3').get()).data();if(!m||!Array.isArray(m.ids))return;
  const keep=new Set(m.ids),del=old.map(x=>x.id).filter(x=>!keep.has(x));
  if(del.length)await q(sb.from('docs').delete().eq('user_id',UID).in('id',del.slice(0,100)));
}
if(UID)setTimeout(()=>sweep().catch(()=>{}),30000);

/* ---------- Belege ---------- */
const assets={
  async upload(blob,o){
    const id=crypto.randomUUID(),t=(o&&o.type)||blob.type||'image/jpeg';let r;
    try{r=await sb.storage.from('belege').upload(`${UID}/${id}`,blob,{contentType:t,upsert:false})}catch(e){throw err('store_unavailable')}
    if(r.error){const s=+(r.error.statusCode||r.error.status||0);throw err(s===413?'too_large':s===403||s===400?'not_granted':'store_unavailable')}
    return{id,contentType:t,sizeBytes:blob.size};
  },
  async delete(id){await sb.storage.from('belege').remove([`${UID}/${id}`])}
};
const blobCache=new Map();
async function blob(id){
  if(blobCache.has(id))return blobCache.get(id);
  const r=await sb.storage.from('belege').download(`${UID}/${id}`);if(r.error)return null;
  blobCache.set(id,r.data);if(blobCache.size>30)blobCache.delete(blobCache.keys().next().value);return r.data;
}

/* ---------- Kora ---------- */
async function fn(name,body,signal){
  const{data}=await sb.auth.getSession();const s=data&&data.session;if(!s)throw err('session_expired');
  let r;try{r=await fetch(`${CFG.supabaseUrl}/functions/v1/${name}`,{method:'POST',signal,headers:{'content-type':'application/json',apikey:CFG.supabaseKey,authorization:'Bearer '+s.access_token},body:JSON.stringify(body||{})})}
  catch(e){throw err(signal&&signal.aborted?'cancelled':'upstream_error')}
  if(!r.ok){let c='';try{c=(await r.json()).error}catch(e){}throw err(c||(r.status===401?'session_expired':r.status===429?'rate_limited':'upstream_error'))}
  return r;
}
async function shrink(b){
  try{const bm=await createImageBitmap(b),k=Math.min(1,1568/Math.max(bm.width,bm.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bm.width*k));c.height=Math.max(1,Math.round(bm.height*k));
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(bm,0,0,c.width,c.height);
    return{type:'image/jpeg',data:c.toDataURL('image/jpeg',.85).split(',')[1]}}catch(e){throw err('image_rejected')}
}
function toJson(t){
  t=String(t||'').trim();if(!t)throw err('empty_completion',t);
  const a=t.indexOf('{'),l=t.indexOf('['),i=a<0?l:l<0?a:Math.min(a,l),k=Math.max(t.lastIndexOf('}'),t.lastIndexOf(']'));
  try{if(i<0||k<i)throw 0;return JSON.parse(t.slice(i,k+1))}catch(e){throw err('invalid_json',t)}
}
const sample=async()=>{throw err('not_declared')};
sample.limits=async()=>({images:{maxCount:4,maxInputBytes:25e6,mediaTypes:['image/jpeg','image/png','image/webp']}});
sample.json=async(input,o={})=>{
  const turns=(Array.isArray(input)?input:[{role:'user',content:input}]).map(t=>({role:t.role,content:String(t.content)}));
  const images=await Promise.all((o.images||[]).slice(0,4).map(shrink));
  const r=await fn('kora',{turns,images,tier:o.modelTier==='quick'?'quick':'default'},o.signal);
  const rd=r.body.getReader(),dc=new TextDecoder();let buf='',text='',end=null;
  try{while(true){const{done,value}=await rd.read();if(done)break;buf+=dc.decode(value,{stream:true});let i;
    while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);if(!line)continue;const m=JSON.parse(line);
      if(m.t){text+=m.t;if(o.onText)o.onText({text})}else if(m.end)end=m}}}
  catch(e){throw err(o.signal&&o.signal.aborted?'cancelled':'upstream_error',text)}
  if(!end)throw err('upstream_error',text);
  if(end.left!=null&&ACC)ACC.left=end.left;
  if(end.end!=='ok')throw err(end.end,text);
  return toJson(text);
};

/* ---------- Vorlesen & Diktieren über den Browser ---------- */
const SY=window.speechSynthesis;let ttsRate=1,ttsCb=()=>{},ttsPos=()=>{},utt=null;
const voicesNow=()=>SY?SY.getVoices():[];
const tts=SY&&window.SpeechSynthesisUtterance?{
  onState(f){ttsCb=f},onPosition(f){ttsPos=f},async setRate(r){ttsRate=r},active:()=>!!utt,
  async languages(){for(let i=0;i<10&&!voicesNow().length;i++)await wait(150);return[...new Set(voicesNow().map(v=>v.lang.replace('_','-')))]},
  async stop(){if(utt){const u=utt;utt=null;u.onend=u.onerror=null;SY.cancel();ttsCb({state:'idle',reason:'stopped'})}},
  async speak(t,o={}){
    if(utt){utt.onend=utt.onerror=null;SY.cancel()}
    const u=new SpeechSynthesisUtterance(String(t).replace(/[*_#`]/g,'')),lg=o.language||'de-DE',V=voicesNow();
    u.lang=lg;u.rate=o.rate||ttsRate;const v=V.find(x=>x.voiceURI===o.voice&&x.lang.slice(0,2)===lg.slice(0,2))||V.find(x=>x.lang.replace('_','-').toLowerCase()===lg.toLowerCase()&&x.localService)||V.find(x=>x.lang.slice(0,2).toLowerCase()===lg.slice(0,2).toLowerCase());if(v)u.voice=v;
    utt=u;u.onboundary=()=>ttsPos({});
    const fin=reason=>{if(utt!==u)return;utt=null;ttsCb({state:'idle',reason})};
    u.onend=()=>fin('completed');u.onerror=()=>fin('stopped');
    ttsCb({state:'playing'});SY.speak(u);
  }
}:null;
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let rec=null,dF=()=>{},dP=()=>{},dS=()=>{};
const dictation=SR?{
  onFinal(f){dF=f},onPartial(f){dP=f},onState(f){dS=f},active:()=>!!rec,
  async stop(){if(rec)try{rec.stop()}catch(e){}},
  start(){return new Promise((ok,no)=>{
    if(rec){no(err('rate_limited'));return}
    const r=new SR();rec=r;r.lang='de-DE';r.interimResults=true;r.continuous=!/iP(hone|ad|od)/.test(navigator.userAgent);let on=false,why='completed',seen=0;
    r.onstart=()=>{on=true;dS({state:'listening'});ok()};
    r.onresult=e=>{let p='';for(let i=Math.max(e.resultIndex,seen);i<e.results.length;i++){const x=e.results[i];if(x.isFinal){seen=i+1;dF({text:x[0].transcript})}else p+=x[0].transcript}dP({text:p})};
    r.onerror=e=>{const c=e.error;why=c==='not-allowed'||c==='service-not-allowed'?'not_granted':c==='audio-capture'?'unavailable':c==='network'?'upstream_error':'stopped';if(!on){rec=null;no(err(why))}};
    r.onend=()=>{if(rec===r)rec=null;if(on)dS({state:'idle',reason:why})};
    try{r.start()}catch(e){rec=null;no(err('unavailable'))}
  })}
}:null;

/* ---------- Schnittstelle zur App ---------- */
const user={id:async()=>UID,can:async()=>true},db={doc:docRef,collection:collRef};
window.claude={async use(n){
  if(n==='db')return UID||isBook()?db:null;
  if(n==='user')return UID||isBook()?user:null;
  if(!UID)return null;
  return{sample,tts,dictation,assets}[n]||null;
}};
window.KONTOR_CLOUD={
  bookUrl:CFG.appUrl.replace(/\/$/,'')+'/',blob,account,
  voices:()=>[['','Standard-Stimme'],...voicesNow().filter(v=>/^de/i.test(v.lang)).slice(0,8).map(v=>[v.voiceURI,v.name.replace(/\s*\(.*\)/,'')])]
};

/* ---------- Konto & Abo ---------- */
let ACC=null,PLANS=null;
async function loadAcc(){
  const month=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}).slice(0,7)+'-01';
  const[a,p,u]=await Promise.all([q(sb.from('accounts').select('*').eq('user_id',UID).maybeSingle()),q(sb.from('plans').select('*').order('sort')),q(sb.from('kora_usage').select('calls').eq('user_id',UID).eq('month',month).maybeSingle())]);
  if(!a){
    // Konto auf einem anderen Gerät gelöscht? Nur wenn der Server das ausdrücklich bestätigt, wird auch hier alles entfernt.
    const{error}=await sb.auth.getUser();
    if(error&&error.code==='user_not_found'){wipe();location.reload()}
    throw err('not_found');
  }
  PLANS=p;const pl=p.find(x=>x.id===a.plan)||{name:a.plan,kora_limit:0};
  ACC={...a,pl,left:Math.max(0,pl.kora_limit-(u?u.calls:0)),live:new Date(a.access_until)>new Date()};return ACC;
}
const wipe=()=>{const id=UID;UID=null;ls.del(AUTH);LOCAL.forEach(ls.del);ls.del(OWNER);ls.del('kontor_stash_'+id)};
const say=t=>{if(typeof toast==='function')toast(t);else alert(t)};
async function open(what,plan,b){
  if(b)b.disabled=true;
  try{const r=await fn('abo',{action:what,plan});location.href=(await r.json()).url}
  catch(e){if(b)b.disabled=false;say(e.code==='session_expired'?'Bitte neu anmelden':'Zahlungsseite gerade nicht erreichbar – bitte später nochmal')}
}
const planCards=()=>PLANS.filter(p=>p.active).map(p=>`<div class="kp-plan"><b>${h(p.name)}</b><div class="kp-price">${euro(p.price_cents)}<small> / Monat</small></div><p>Alle Funktionen für deinen Betrieb<br>${p.kora_limit} Kora-Fragen pro Monat<br>Monatlich kündbar</p><button type="button" class="btn p full" data-kplan="${h(p.id)}">${h(p.name)} wählen</button></div>`).join('');
async function account(el){
  css();
  if(!el)return;
  try{await loadAcc()}catch(e){if(el.isConnected)el.innerHTML='<div class="ch">Konto &amp; Abo</div><p class="note">Gerade keine Verbindung – deine Daten sind auf diesem Gerät gespeichert.</p>';return}
  if(!el.isConnected)return;
  const a=ACC,days=Math.max(0,Math.ceil((new Date(a.access_until)-Date.now())/864e5)),sub=a.stripe_sub_id&&a.status!=='canceled';
  const st=a.status==='trialing'&&!sub?`Testphase – noch ${days} ${days===1?'Tag':'Tage'}`:a.cancel_at_end?`Gekündigt – läuft noch bis ${deDate(a.access_until)}`:a.status==='past_due'?'Zahlung offen – bitte Zahlungsart prüfen':`${h(a.pl.name)} · ${euro(a.pl.price_cents||0)} pro Monat`;
  const pct=a.pl.kora_limit?Math.min(100,Math.round((a.pl.kora_limit-a.left)/a.pl.kora_limit*100)):100;
  const{data}=await sb.auth.getSession();const mail=data&&data.session?data.session.user.email:'';if(!el.isConnected)return;
  el.innerHTML=`<div class="ch">Konto &amp; Abo</div>
    <p class="note" style="padding-bottom:4px"><b style="color:var(--ink);font-size:16px">${st}</b><br>${h(mail)}</p>
    <div style="padding:4px 16px 12px"><div style="display:flex;justify-content:space-between;font-size:13.5px"><span>Kora diesen Monat</span><b>noch ${a.left} von ${a.pl.kora_limit} Fragen</b></div><div style="height:8px;border-radius:4px;background:var(--soft2);margin-top:6px;overflow:hidden"><div style="height:100%;width:${pct}%;background:${pct>=90?'var(--bad)':'var(--acc)'}"></div></div></div>
    ${sub?'<div class="row"><button type="button" class="btn full" data-k="portal">Abo, Zahlungsart &amp; Rechnungen</button></div>':`<div class="kp-plans">${planCards()}</div>`}
    <div class="row" style="padding-top:0"><button type="button" class="btn" data-k="pw">Passwort ändern</button><button type="button" class="btn" data-k="out">Abmelden</button></div>
    <div class="row" style="padding-top:0"><button type="button" class="btn del full" data-k="del">Konto löschen</button></div>`;
  wire(el);
}
function wire(el){el.onclick=e=>{
  const p=e.target.closest('[data-kplan]');if(p){open('checkout',p.dataset.kplan,p);return}
  const b=e.target.closest('[data-k]');if(!b)return;const k=b.dataset.k;
  if(k==='portal')open('portal',null,b);
  else if(k==='out')signOut();
  else if(k==='pw')gate('neu',true);
  else if(k==='del')gate('loeschen',true);
  else if(k==='exp'){const x=document.getElementById('st-exp');if(!x){show('mehr')}document.getElementById('st-exp').click()}
}}
async function signOut(){
  let clean=true;try{clean=!localDirty()}catch(e){}
  if(!clean){try{await cloudSave();for(let i=0;i<20&&CLOUD.busy;i++)await wait(250);clean=!localDirty()}catch(e){}}
  if(!clean&&!confirm('Die letzten Änderungen sind noch nicht in der Cloud (keine Verbindung). Trotzdem abmelden? Sie bleiben auf diesem Gerät, bis du dich hier wieder anmeldest.'))return;
  const id=UID;
  if(!clean){const st={};LOCAL.forEach(k=>{const v=ls.get(k);if(v!=null)st[k]=v});ls.set('kontor_stash_'+id,JSON.stringify(st))}
  UID=null;await sb.auth.signOut({scope:'local'}).catch(()=>{});ls.del(AUTH);LOCAL.forEach(ls.del);ls.del(OWNER);location.hash='';location.reload();
}

/* ---------- Anmelden, Registrieren, Passwort, Bezahlschranke ---------- */
const CSS=`.kg{position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--bg);color:var(--ink);display:flex;padding:24px 16px calc(24px + env(safe-area-inset-bottom));font-family:inherit}
.kg-in{width:100%;max-width:420px;margin:auto}.kg h1{font-size:26px;margin:0 0 6px;letter-spacing:-.02em}.kg p{color:var(--mute);line-height:1.5;margin:0 0 16px;font-size:15px}
.kg-c{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px 4px 12px}.kg-c>p,.kg-c>h1{padding:0 16px}
.kg .kg-e{color:var(--bad);font-weight:600;font-size:14px;margin:0;padding:0 16px 10px}.kg .kg-e:empty{display:none}.kg-l{display:flex;flex-wrap:wrap;gap:4px 16px;justify-content:center;padding:12px 16px 4px}
.kg-l button,.kg-l a{background:none;border:0;color:var(--accd);font:inherit;font-weight:600;font-size:14.5px;min-height:40px;display:inline-flex;align-items:center;cursor:pointer;text-decoration:none}
.kg-ck{display:flex;gap:10px;padding:4px 16px 12px;font-size:13.5px;line-height:1.45;color:var(--mute)}.kg-ck input{width:22px;height:22px;flex:none;accent-color:var(--acc)}.kg-ck a{color:var(--accd)}
.kp-plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;padding:0 16px 14px}.kp-plan{border:1px solid var(--line2);border-radius:14px;padding:14px;display:flex;flex-direction:column}.kp-price{font-size:22px;font-weight:700;margin:2px 0 6px}.kp-price small{font-size:13px;color:var(--mute);font-weight:500}.kp-plan p{font-size:13px;color:var(--mute);line-height:1.5;margin:0 0 12px;flex:1}.kp-plan .btn{width:100%;white-space:nowrap;padding-inline:8px}`;
const MSG={invalid_credentials:'E-Mail oder Passwort stimmt nicht.',email_not_confirmed:'Bitte bestätige zuerst deine E-Mail-Adresse – schau in dein Postfach.',user_already_exists:'Zu dieser E-Mail gibt es schon ein Konto – bitte anmelden.',email_exists:'Zu dieser E-Mail gibt es schon ein Konto – bitte anmelden.',weak_password:'Das Passwort ist zu schwach – mindestens 10 Zeichen, am besten ein ganzer Satz.',over_email_send_rate_limit:'Zu viele E-Mails in kurzer Zeit – bitte kurz warten.',over_request_rate_limit:'Zu viele Versuche – bitte kurz warten.',same_password:'Das ist schon dein aktuelles Passwort.',email_address_invalid:'Bitte eine gültige E-Mail-Adresse eintragen.',validation_failed:'Bitte E-Mail und Passwort prüfen.'};
const css=()=>{if(document.getElementById('kg-css'))return;const s=document.createElement('style');s.id='kg-css';s.textContent=CSS;document.head.appendChild(s)};
let G=null,GM='';
function gate(mode,closable){
  if(!document.body){addEventListener('DOMContentLoaded',()=>gate(mode,closable));return}
  if(!G){css();G=document.createElement('div');G.className='kg';G.setAttribute('role','dialog');G.setAttribute('aria-modal','true');G.setAttribute('aria-label','Konto')}
  if(!G.isConnected)document.body.appendChild(G);
  const f=(id,l,t,ac)=>`<label class="fld"><span>${l}</span><input id="${id}" type="${t}" autocomplete="${ac}" required${t==='password'&&ac==='new-password'?' minlength="10"':''}></label>`;
  const go=(t)=>`<div class="kg-e" role="alert"></div><div class="row"><button class="btn p full" type="submit"${mode==='loeschen'?' style="background:var(--bad);color:var(--card);border-color:var(--bad)"':''}>${t}</button></div>`;
  const link=(m,t)=>`<button type="button" data-m="${m}">${t}</button>`;
  GM=mode;
  const V={
    login:()=>`<h1>Willkommen bei Kontor</h1><p>Melde dich an, um deinen Betrieb zu öffnen.</p>${f('kg-m','E-Mail','email','username')}${f('kg-p','Passwort','password','current-password')}${go('Anmelden')}<div class="kg-l">${link('neukonto','Kostenlos testen')}${link('vergessen','Passwort vergessen?')}</div>`,
    neukonto:()=>`<h1>14 Tage kostenlos testen</h1><p>Ohne Zahlungsdaten. Danach entscheidest du selbst.</p>${f('kg-m','E-Mail','email','username')}${f('kg-p','Passwort (mindestens 10 Zeichen)','password','new-password')}<label class="kg-ck"><input type="checkbox" id="kg-ok" required><span>Ich akzeptiere die <a href="agb.html" target="_blank" rel="noopener">AGB</a> und den <a href="avv.html" target="_blank" rel="noopener">Vertrag zur Auftragsverarbeitung</a>. Die <a href="datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> habe ich gelesen. Ich nutze Kontor für meinen Betrieb.</span></label>${go('Konto erstellen')}<div class="kg-l">${link('login','Ich habe schon ein Konto')}</div>`,
    vergessen:()=>`<h1>Passwort vergessen</h1><p>Wir schicken dir einen Link, mit dem du ein neues Passwort setzt.</p>${f('kg-m','E-Mail','email','username')}${go('Link senden')}<div class="kg-l">${link('login','Zurück')}</div>`,
    neu:()=>`<h1>Neues Passwort</h1><p>Mindestens 10 Zeichen – am besten ein ganzer Satz.</p>${f('kg-p','Neues Passwort','password','new-password')}${go('Speichern')}`,
    post:()=>`<h1>Schau in dein Postfach</h1><p>Wir haben dir eine E-Mail geschickt. Tippe dort auf den Link, dann geht es weiter.</p><div class="kg-l">${link('login','Zur Anmeldung')}</div>`,
    loeschen:()=>`<h1>Konto löschen</h1><p>Dein Abo endet sofort und alle Daten in der Cloud werden gelöscht: Rechnungen, Kunden, Termine und Belege. Das lässt sich nicht rückgängig machen.</p><p><b style="color:var(--ink)">Rechnungen und Belege musst du gesetzlich mehrere Jahre aufbewahren.</b> Speichere vorher ein Backup und den Export für den Steuerberater.</p>${f('kg-x','Zum Bestätigen LÖSCHEN eintippen','text','off')}${go('Endgültig löschen')}`,
    sperre:()=>`<h1>${ACC.status==='trialing'?'Deine Testphase ist vorbei':'Dein Abo ist nicht aktiv'}</h1><p>Deine Daten sind sicher gespeichert. Wähle einen Tarif, dann geht es direkt weiter.</p>${ACC.stripe_sub_id&&ACC.status!=='canceled'?'<div class="row"><button type="button" class="btn p full" data-k="portal">Zahlungsart prüfen</button></div>':`<div class="kp-plans">${planCards()}</div>`}<div class="kg-l"><button type="button" data-k="exp">Daten speichern</button><button type="button" data-k="out">Abmelden</button><button type="button" data-k="del">Konto löschen</button></div>`
  };
  G.innerHTML=`<div class="kg-in"><form class="kg-c" novalidate>${V[mode]()}${closable?`<div class="kg-l"><button type="button" data-m="zu">Abbrechen</button></div>`:''}</form><div class="kg-l"><a href="impressum.html">Impressum</a><a href="datenschutz.html">Datenschutz</a><a href="agb.html">AGB</a></div></div>`;
  const form=G.querySelector('form'),er=t=>{const e=G.querySelector('.kg-e');if(e)e.textContent=t},v=id=>{const x=G.querySelector('#'+id);return x?x.value:''};
  wire(G);const wk=G.onclick;
  G.onclick=e=>{const m=e.target.closest('[data-m]');if(!m){wk(e);return}if(m.dataset.m==='zu'){if(ACC&&!ACC.live)gate('sperre');else G.remove()}else gate(m.dataset.m)};
  form.onsubmit=async e=>{
    e.preventDefault();er('');const b=form.querySelector('[type=submit]');if(!b||b.disabled)return;
    const mail=v('kg-m').trim(),pw=v('kg-p'),back=location.origin+location.pathname;
    if(G.querySelector('#kg-m')&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)){er('Bitte eine gültige E-Mail-Adresse eintragen.');return}
    if((mode==='neukonto'||mode==='neu')&&pw.length<10){er('Bitte mindestens 10 Zeichen als Passwort.');return}
    if(mode==='neukonto'&&!G.querySelector('#kg-ok').checked){er('Bitte die AGB bestätigen.');return}
    if(mode==='loeschen'&&v('kg-x').trim().toUpperCase()!=='LÖSCHEN'){er('Bitte LÖSCHEN eintippen.');return}
    b.disabled=true;let r={};
    try{
      if(mode==='login')r=await sb.auth.signInWithPassword({email:mail,password:pw});
      else if(mode==='neukonto'){r=await sb.auth.signUp({email:mail,password:pw,options:{emailRedirectTo:back,data:{agb:CFG.legalVersion,agb_at:new Date().toISOString()}}});if(!r.error&&!r.data.session){gate('post');return}}
      else if(mode==='vergessen'){r=await sb.auth.resetPasswordForEmail(mail,{redirectTo:back});if(!r.error){gate('post');return}}
      else if(mode==='neu'){r=await sb.auth.updateUser({password:pw});if(!r.error){recover=false;if(closable){G.remove();say('Passwort geändert')}else location.reload();return}}
      else if(mode==='loeschen'){await fn('konto',{action:'delete'});wipe();location.reload();return}
    }catch(x){r={error:x}}
    b.disabled=false;
    if(r.error)er(MSG[r.error.code]||(r.error.status?'Das hat nicht geklappt – bitte nochmal versuchen.':'Keine Verbindung – bitte Internet prüfen.'));
  };
  const first=G.querySelector('input');if(first&&matchMedia('(pointer:fine)').matches)first.focus();
}
function start(){
  if(recover){gate('neu');return}
  if(!UID){if(!isBook()){gate('login');if(deadLink)G.querySelector('.kg-e').textContent='Der Link ist abgelaufen oder wurde schon benutzt. Melde dich an oder fordere einen neuen an.'}return}
  if(isBook())return;
  // Stand des Abos: beim Start, danach alle 5 Minuten – bei offener Bezahlschranke alle paar Sekunden, damit es nach der Zahlung sofort weitergeht.
  let last=0;const slow=CFG.pollMs?CFG.pollMs*4:3e5,zu=()=>G&&G.isConnected&&GM==='sperre';
  poll(async()=>{
    if(!UID||!zu()&&Date.now()-last<slow)return;
    const erst=!last,a=await loadAcc();last=Date.now();
    if(!a.live){if(!(G&&G.isConnected))gate('sperre')}else if(zu()){location.reload();return}
    if(erst&&/[?&]abo=ok/.test(location.search)){history.replaceState(null,'',location.pathname);say('Danke! Dein Abo ist gleich aktiv.')}
  },CFG.pollMs||8000);
}
addEventListener('hashchange',()=>{if(!UID&&!isBook()&&!recover)gate('login')});
if(document.readyState==='loading')addEventListener('DOMContentLoaded',start);else start();
if('serviceWorker'in navigator&&location.protocol==='https:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();
