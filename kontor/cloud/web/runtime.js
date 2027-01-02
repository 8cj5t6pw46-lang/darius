/* Velanto – Kaufversion. Läuft vor der App und stellt bereit, was in der Claude-Version window.claude liefert:
   Anmeldung, Datenspeicher, Belege, Kora, Vorlesen, Diktieren – dazu Konto & Abo. */
(()=>{
'use strict';
const CFG=window.KONTOR_CONFIG,N=window.VELANTO_APP||null; // N: läuft als echte App vom Handy (mobil/nativ.js)
const AUTH='kontor_auth',OWNER='kontor_owner',LOCAL=['kontor_multi_v2','kontor_base','kontor_va','kontor_multi_v2_defekt','kontor_mt','kontor_bak'];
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
const stK=(id,k)=>'kontor_stash_'+id+'_'+k;
// Verschieben statt kopieren: klappt auch bei fast vollem Speicher. Geht es nicht, bleibt alles, wie es war.
function umzug(von,nach){
  const weg=[];
  for(const k of LOCAL){
    const v=ls.get(von(k));if(v==null)continue;
    ls.del(von(k));
    if(!ls.set(nach(k),v)){ls.set(von(k),v);weg.forEach(([a,b])=>{ls.del(nach(a));ls.set(von(a),b)});return false}
    weg.push([k,v]);
  }
  return true;
}
const parken=id=>umzug(k=>k,k=>stK(id,k));
const stashWeg=id=>{ls.del('kontor_stash_'+id);LOCAL.forEach(k=>ls.del(stK(id,k)))};
function bindLocal(uid){
  const o=ls.get(OWNER);if(o===uid)return true;
  if(o&&!parken(o))return false;
  LOCAL.forEach(ls.del);
  const alt=ls.get('kontor_stash_'+uid);
  if(alt){ls.del('kontor_stash_'+uid);try{const st=JSON.parse(alt);LOCAL.forEach(k=>{if(st[k]!=null)ls.set(k,st[k])})}catch(e){}}
  umzug(k=>stK(uid,k),k=>k);
  ls.set(OWNER,uid);return true;
}
if(UID&&!bindLocal(UID)){
  UID=null;ls.del(AUTH);
  alert('Der Speicher dieses Geräts ist voll, und hier liegen noch Daten eines anderen Kontos. Bitte melde dich zuerst mit dem anderen Konto an, damit nichts verloren geht.');
}

const sb=supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{storageKey:AUTH,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}});
// Zurück von der Google-/Apple-Anmeldung: kurz warten, bis die Sitzung steht.
const linkIn=/[#&]access_token=/.test(location.hash);
const deadLink=/[#&?]error(_code)?=/.test(location.hash+location.search);if(deadLink)history.replaceState(null,'',location.pathname);
sb.auth.onAuthStateChange((ev,s)=>{
  const id=s&&s.user&&s.user.id||null;
  if(id===UID)return;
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
const tts=N&&N.tts?N.tts:SY&&window.SpeechSynthesisUtterance?{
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
const dictation=N?N.dictation:SR?{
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

/* ---------- Als App aufs Handy ---------- */
const UA=navigator.userAgent,IOS=/iPhone|iPad|iPod/.test(UA)||/Macintosh/.test(UA)&&navigator.maxTouchPoints>1,ANDR=/Android/.test(UA),
  INAPP=/Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Line\/|LinkedInApp|GSA\//.test(UA)||ANDR&&/; wv\)/.test(UA),
  isApp=()=>!!N||navigator.standalone===true||matchMedia('(display-mode: standalone)').matches,HINT='kontor_app_hinweis';
let IP=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();if(isBook())return;IP=e;document.querySelectorAll('[data-m=app]').forEach(b=>b.hidden=false)});
addEventListener('appinstalled',()=>{IP=null;if(G&&G.isConnected&&GM==='app')G.remove()});
const canApp=()=>!isApp()&&(IOS||ANDR||!!IP);
const SHARE='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-4px"><path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/></svg>';
const steps=()=>INAPP?['Öffne das Menü (die drei Punkte oben oder unten).',`Tippe auf <b>Im Browser öffnen</b>${IOS?' (Safari)':''}.`,'Dort geht es dann mit der Installation weiter.']
  :IOS?[`Tippe auf <b>Teilen</b> ${SHARE}. Siehst du es nicht? Dann zuerst auf die drei Punkte.`,'Wähle <b>Zum Home-Bildschirm</b>. Falls nötig, etwas nach unten wischen.','Tippe oben auf <b>Hinzufügen</b>.',UID?'Öffne Velanto über das neue Symbol und melde dich dort einmal an. Deine Daten sind dann da.':'Öffne Velanto über das neue Symbol und melde dich dort an.']
  :['Tippe im Browser auf die <b>drei Punkte</b>.','Wähle <b>App installieren</b> oder <b>Zum Startbildschirm hinzufügen</b>.','Öffne Velanto über das neue Symbol.'];
// iPhone: In der installierten App führt ein Download ins Leere, das Teilen-Menü bietet „In Dateien sichern“, Drucken, Mail und WhatsApp.
const downloads=N?{async save(x){if(!await N.save(x))setTimeout(()=>say('Nicht gespeichert'),0)}}:IOS&&navigator.canShare?{async save({filename,data}){
  const f=new File([data],filename,{type:data.type||'application/octet-stream'});
  if(!isApp()||!navigator.canShare({files:[f]}))throw err('no_share');
  try{await navigator.share({files:[f]})}catch(e){if(e.name!=='AbortError')throw e;setTimeout(()=>say('Nicht gespeichert'),0)}
}}:null;

/* ---------- Mitteilungen aufs Handy ---------- */
const PUSH='kontor_push',pReg=()=>Promise.race([navigator.serviceWorker.ready,wait(4000).then(()=>{throw err('unavailable')})]);
const pKann=()=>!N&&'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const push={
  ist:()=>!!UID&&ls.get(PUSH)===UID&&(!!N||pKann()&&Notification.permission==='granted'),
  async state(){
    if(N){const d=await N.push.darf();return d==='denied'?'nein':d==='granted'&&push.ist()?'an':'aus'}
    if(!pKann())return IOS&&!isApp()?'app':'nie';
    if(Notification.permission==='denied')return'nein';
    return push.ist()&&await(await pReg()).pushManager.getSubscription()?'an':'aus';
  },
  install:()=>gate('app',true),
  // Die Erlaubnis muss direkt aus dem Tippen heraus gefragt werden, deshalb zuerst.
  async an(){if(N){await N.push.an();ls.set(PUSH,UID);return}if(await Notification.requestPermission()!=='granted')throw err('denied');await push.melde()},
  async melde(){
    const{key}=await(await fn('push',{})).json(),m=(await pReg()).pushManager,raw=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    let s=await m.getSubscription();
    const alt=s&&s.options&&s.options.applicationServerKey;
    if(alt&&String(new Uint8Array(alt))!==String(raw)){await s.unsubscribe();s=null}
    if(!s)s=await m.subscribe({userVisibleOnly:true,applicationServerKey:raw});
    const j=s.toJSON();await q(sb.rpc('push_on',{p_endpoint:j.endpoint,p_key:j.keys.p256dh.replace(/=+$/,''),p_auth:j.keys.auth.replace(/=+$/,'')}));ls.set(PUSH,UID);
  },
  async aus(){
    ls.del(PUSH);if(N)return N.push.aus();if(!pKann())return;
    const s=await(await pReg()).pushManager.getSubscription();if(!s)return;
    await sb.rpc('push_off',{p_endpoint:s.endpoint});await s.unsubscribe();
  },
  // In der App plant das Handy selbst; der Server bekommt den Plan trotzdem, für andere Geräte desselben Kontos.
  plan:async(items,rq)=>{if(N)await N.push.plan(items);return q(sb.rpc('push_set',{p_items:items,p_rq:rq}))}
};
if('serviceWorker'in navigator)navigator.serviceWorker.addEventListener('message',e=>{if(e.data==='mt')location.hash='#mt'});
// Das Handy tauscht seine Adresse manchmal aus: einmal pro Start auffrischen
setTimeout(()=>{if(!N&&push.ist())push.melde().catch(()=>{})},9000);

/* ---------- Betrieb und Mitarbeiter verbinden ---------- */
const team={
  neu:(biz,who,firma)=>q(sb.rpc('shift_new',{p_biz:biz,p_who:who,p_firma:firma})),
  stand:biz=>q(sb.rpc('shift_state',{p_biz:biz})),
  senden:(biz,who,firma,data)=>q(sb.rpc('shift_put',{p_biz:biz,p_who:who,p_firma:firma,p_data:data})),
  weg:(biz,who)=>q(sb.rpc('shift_off',{p_biz:biz,p_who:who})),
  async rein(code){const r=await q(sb.rpc('shift_join',{p_code:code}));if(!r||r.error)throw err(r&&r.error||'unavailable');return r},
  meine:()=>q(sb.rpc('shift_mine')),
  raus:id=>q(sb.rpc('shift_leave',{p_id:id}))
};

/* ---------- Schnittstelle zur App ---------- */
const user={id:async()=>UID,can:async()=>true},db={doc:docRef,collection:collRef};
window.claude={async use(n){
  if(n==='db')return UID||isBook()?db:null;
  if(n==='user')return UID||isBook()?user:null;
  if(!UID)return null;
  return{sample,tts,dictation,assets,downloads}[n]||null;
}};
window.KONTOR_CLOUD={
  bookUrl:CFG.appUrl.replace(/\/$/,'')+'/',blob,account,push,team,
  voices:()=>[['','Standard-Stimme'],...(N&&N.tts?N.voices():voicesNow()).filter(v=>/^de/i.test(v.lang)).slice(0,8).map(v=>[v.voiceURI,v.name.replace(/\s*\(.*\)/,'')])]
};

/* ---------- Konto & Abo ---------- */
let ACC=null,PLANS=null;
const TESTMON='2000-01-01'; // eigener Zähler der Testphase, siehe Migration 0003
async function loadAcc(){
  const month=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}).slice(0,7)+'-01';
  const[a,p,u]=await Promise.all([q(sb.from('accounts').select('*').eq('user_id',UID).maybeSingle()),q(sb.from('plans').select('*').order('sort')),q(sb.from('kora_usage').select('month,calls').eq('user_id',UID).in('month',[month,TESTMON]))]);
  if(!a){
    // Konto auf einem anderen Gerät gelöscht? Nur wenn der Server das ausdrücklich bestätigt, wird auch hier alles entfernt.
    const{error}=await sb.auth.getUser();
    if(error&&error.code==='user_not_found'){wipe();location.reload()}
    throw err('not_found');
  }
  PLANS=p;const pl=p.find(x=>x.id===a.plan)||{name:a.plan,kora_limit:0};
  const test=a.plan==='trial',n=(u.find(x=>String(x.month).slice(0,10)===(test?TESTMON:month))||{calls:0}).calls;
  if(N&&typeof AI_ERR==='object')AI_ERR.plan_required='Dafür brauchst du ein aktives Abo';
  if(typeof AI_ERR==='object')AI_ERR.limit_reached=`Deine Kora-Fragen für ${test?'die Testphase':'diesen Monat'} sind aufgebraucht${N?'':' – mehr davon in den Einstellungen → „Konto & Abo“'}`;
  ACC={...a,pl,left:Math.max(0,pl.kora_limit-n),live:new Date(a.access_until)>new Date()};return ACC;
}
const wipe=()=>{if(N)N.lock.vergessen();if(push.ist())push.aus().catch(()=>{});const id=UID;UID=null;ls.del(AUTH);LOCAL.forEach(ls.del);ls.del(OWNER);stashWeg(id);ls.del(MAIL);standWeg()};
const standWeg=()=>{try{indexedDB.deleteDatabase('kontor_staende')}catch(e){}};
const say=t=>{if(typeof toast==='function')toast(t);else alert(t)};
async function open(what,plan,b){
  if(b)b.disabled=true;
  try{const r=await fn('abo',{action:what,plan});location.href=(await r.json()).url}
  catch(e){if(b)b.disabled=false;say(e.code==='session_expired'?'Bitte neu anmelden':'Zahlungsseite gerade nicht erreichbar – bitte später nochmal')}
}
const LEGAL=[['impressum','Impressum'],['datenschutz','Datenschutz'],['agb','AGB'],['avv','Auftragsverarbeitung']].map(([f,t])=>`<a href="${f}.html" target="_blank" rel="noopener">${t}</a>`).join('');
const planCards=()=>PLANS.filter(p=>p.active).map(p=>`<div class="kp-plan"><b>${h(p.name)}</b><div class="kp-price">${euro(p.price_cents)}<small> / Monat${CFG.preis?' '+h(CFG.preis):''}</small></div><p>Alle Funktionen für deinen Betrieb<br>${p.kora_limit} Kora-Fragen pro Monat<br>Monatlich kündbar</p><button type="button" class="btn p full" data-kplan="${h(p.id)}">${h(p.name)} wählen</button></div>`).join('');
async function account(el){
  css();
  if(!el)return;
  try{await loadAcc()}catch(e){if(el.isConnected)el.innerHTML='<div class="ch">Konto &amp; Abo</div><p class="note">Gerade keine Verbindung – deine Daten sind auf diesem Gerät gespeichert.</p>';return}
  if(!el.isConnected)return;
  const a=ACC,days=Math.max(0,Math.ceil((new Date(a.access_until)-Date.now())/864e5)),sub=a.stripe_sub_id&&a.status!=='canceled';
  const st=a.status==='trialing'&&!sub?`Testphase – noch ${days} ${days===1?'Tag':'Tage'}`:a.cancel_at_end?`Gekündigt – läuft noch bis ${deDate(a.access_until)}`:a.status==='past_due'?N?'Zahlung offen':'Zahlung offen – bitte Zahlungsart prüfen':N?h(a.pl.name):`${h(a.pl.name)} · ${euro(a.pl.price_cents||0)} pro Monat`;
  const pct=a.pl.kora_limit?Math.min(100,Math.round((a.pl.kora_limit-a.left)/a.pl.kora_limit*100)):100;
  const{data}=await sb.auth.getSession();const mail=data&&data.session?data.session.user.email:'';if(!el.isConnected)return;
  el.innerHTML=`<div class="ch">Konto &amp; Abo</div>
    <p class="note" style="padding-bottom:4px"><b style="color:var(--ink);font-size:16px">${st}</b><br>${h(mail)}</p>
    <div style="padding:4px 16px 12px"><div style="display:flex;justify-content:space-between;font-size:13.5px"><span>${a.plan==='trial'?'Kora in der Testphase':'Kora diesen Monat'}</span><b>noch ${a.left} von ${a.pl.kora_limit} Fragen</b></div><div style="height:8px;border-radius:4px;background:var(--soft2);margin-top:6px;overflow:hidden"><div style="height:100%;width:${pct}%;background:${pct>=90?'var(--bad)':'var(--acc)'}"></div></div></div>
    ${N?sperrZeile(await N.lock.art()):sub?'<div class="row"><button type="button" class="btn full" data-k="portal">Abo, Zahlungsart &amp; Rechnungen</button></div>':`<p class="note" style="padding-bottom:10px">Der Preis gilt für die ganze App, Kora ist dabei.</p><div class="kp-plans">${planCards()}</div>`}
    <div class="row" style="padding-top:0">${canApp()?'<button type="button" class="btn full" data-k="app">Als App installieren</button>':''}<button type="button" class="btn" data-k="pw">Passwort festlegen</button><button type="button" class="btn" data-k="out">Abmelden</button><button type="button" class="btn full" data-k="bel">Alle Belege speichern (ZIP)</button></div>
    <div class="row" style="padding-top:0"><button type="button" class="btn del full" data-k="del">Konto löschen</button></div>
    <div class="kg-l" style="padding-top:0">${LEGAL}</div>`;
  wire(el);
  const sp=el.querySelector('#k-sp');if(sp)sp.onchange=async()=>{const an=sp.checked;sp.disabled=true;try{await(an?N.lock.an():N.lock.aus());say(an?'Sperre ist an':'Sperre ist aus')}catch(e){sp.checked=!an}sp.disabled=false};
}
// Nur in der App: mit Face ID & Co. öffnen. Verkauft wird in der App nichts (Regeln von Apple und Google).
const sperrZeile=a=>a?`<label class="sw" style="padding:4px 16px 16px"><div><b>${a==='Gerätecode'?'Mit Gerätecode sperren':'Mit '+a+' sperren'}</b><small>Beim Öffnen und nach einer Minute Pause</small></div><input type="checkbox" class="tg tgs" id="k-sp" ${N.lock.ist()?'checked':''}></label>`:'';
function wire(el){el.onclick=e=>{
  const p=e.target.closest('[data-kplan]');if(p){open('checkout',p.dataset.kplan,p);return}
  const b=e.target.closest('[data-k]');if(!b)return;const k=b.dataset.k;
  if(k==='portal')open('portal',null,b);
  else if(k==='out')signOut();
  else if(k==='app')gate('app',true);
  else if(k==='pw')gate('neu',true);
  else if(k==='del')gate('loeschen',true);
  else if(k==='bel')belege(b);
  else if(k==='exp'){const x=document.getElementById('st-exp');if(!x){show('mehr')}document.getElementById('st-exp').click()}
}}
// Alle Belege des Kontos als ZIP, auch nach Ende des Abos. Große Mengen in mehreren Teilen, damit das Handy nicht aufgibt.
async function belege(b){
  const t0=b.textContent,EXT={'application/pdf':'pdf','image/png':'png','image/webp':'webp','image/heic':'heic','application/xml':'xml','text/xml':'xml'};b.disabled=true;
  try{
    const L=[];for(let o=0;;o+=100){const r=await sb.storage.from('belege').list(UID,{limit:100,offset:o,sortBy:{column:'name',order:'asc'}});if(r.error)throw r.error;L.push(...r.data);if(r.data.length<100)break}
    if(!L.length){say('Es sind noch keine Belege gespeichert');return}
    let part=[],size=0,n=0,z=0;const raus=()=>{z++;saveBlob(zipBlob(part),`Velanto_Belege_${new Date().toLocaleDateString('sv-SE')}${z>1||n<L.length?'_Teil'+z:''}.zip`);part=[];size=0};
    for(const f of L){
      const r=await sb.storage.from('belege').download(`${UID}/${f.name}`);if(r.error)throw r.error;
      const data=new Uint8Array(await r.data.arrayBuffer()),ty=(f.metadata&&f.metadata.mimetype)||r.data.type;
      part.push({name:`${String(f.created_at||'').slice(0,10)||'Beleg'}_${f.name}.${EXT[ty]||'jpg'}`,data});size+=data.length;n++;b.textContent=`${n} von ${L.length} …`;
      if(size>1e8&&n<L.length){raus();await wait(1500)}
    }
    raus();
  }catch(e){say('Belege konnten nicht geladen werden – bitte Verbindung prüfen')}
  finally{b.disabled=false;b.textContent=t0}
}
async function signOut(){
  let clean=true;try{clean=!localDirty()}catch(e){}
  if(!clean){try{await cloudSave();for(let i=0;i<20&&CLOUD.busy;i++)await wait(250);clean=!localDirty()}catch(e){}}
  if(!clean&&!confirm('Die letzten Änderungen sind noch nicht in der Cloud (keine Verbindung). Trotzdem abmelden? Sie bleiben auf diesem Gerät, bis du dich hier wieder anmeldest.'))return;
  const id=UID;
  if(!clean&&!parken(id)){say('Der Speicher ist voll – bitte erst mit Internet verbinden, damit alles gesichert wird');return}
  if(ls.get(PUSH))await Promise.race([push.aus().catch(()=>{}),wait(4000)]); // sonst kämen Mitteilungen weiter auf dieses Gerät
  if(N)N.lock.vergessen();
  UID=null;await sb.auth.signOut({scope:'local'}).catch(()=>{});ls.del(AUTH);LOCAL.forEach(ls.del);ls.del(OWNER);ls.del(MAIL);standWeg();location.hash='';location.reload();
}

/* ---------- Anmelden, Registrieren, Passwort, Bezahlschranke ---------- */
const CSS=`.kg{position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--bg);color:var(--ink);display:flex;padding:24px 16px calc(24px + env(safe-area-inset-bottom));font-family:inherit}
.kg-in{width:100%;max-width:420px;margin:auto}.kg h1{font-size:26px;margin:0 0 6px;letter-spacing:-.02em}.kg p{color:var(--mute);line-height:1.5;margin:0 0 16px;font-size:15px}
.kg-c{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px 4px 12px}.kg-c>p,.kg-c>h1{padding:0 16px}
.kg .kg-e{color:var(--bad);font-weight:600;font-size:14px;margin:0;padding:0 16px 10px}.kg .kg-e:empty{display:none}.kg-l{display:flex;flex-wrap:wrap;gap:4px 16px;justify-content:center;padding:12px 16px 4px}
.kg-l button,.kg-l a{background:none;border:0;color:var(--accd);font:inherit;font-weight:600;font-size:14.5px;min-height:40px;display:inline-flex;align-items:center;cursor:pointer;text-decoration:none}
.kg-logo{padding:0 16px 14px;line-height:0}.kg .kg-s{font-size:12.5px;line-height:1.5;margin:6px 0 4px}.kg-s a{color:var(--accd)}.kg-g .btn{display:flex;align-items:center;justify-content:center;gap:10px;background:var(--card);color:var(--ink);border:1px solid var(--line2)}.kg-or{display:flex;align-items:center;gap:10px;padding:2px 16px 8px;color:var(--mute);font-size:13px}.kg-or:before,.kg-or:after{content:'';flex:1;height:1px;background:var(--line)}.kg .kg-code{font-size:26px;letter-spacing:.3em;text-align:center;font-variant-numeric:tabular-nums}.kg-l button:disabled{color:var(--mute);cursor:default}
.kg-l [hidden]{display:none}.kg-ol{margin:0;padding:0 20px 8px 38px;line-height:1.5;font-size:15.5px}.kg-ol li{padding:5px 0}
.kp-plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;padding:0 16px 14px}.kp-plan{border:1px solid var(--line2);border-radius:14px;padding:14px;display:flex;flex-direction:column}.kp-price{font-size:22px;font-weight:700;margin:2px 0 6px}.kp-price small{font-size:13px;color:var(--mute);font-weight:500}.kp-plan p{font-size:13px;color:var(--mute);line-height:1.5;margin:0 0 12px;flex:1}.kp-plan .btn{width:100%;white-space:nowrap;padding-inline:8px}`;
const MSG={invalid_credentials:'E-Mail oder Passwort stimmt nicht. Mit Code geht es auch ohne Passwort.',otp_expired:'Der Code stimmt nicht oder ist abgelaufen.',signup_disabled:'Neue Konten sind gerade nicht möglich.',email_not_confirmed:'Bitte bestätige zuerst deine E-Mail-Adresse – schau in dein Postfach.',user_already_exists:'Zu dieser E-Mail gibt es schon ein Konto – bitte anmelden.',email_exists:'Zu dieser E-Mail gibt es schon ein Konto – bitte anmelden.',weak_password:'Das Passwort ist zu schwach – mindestens 10 Zeichen, am besten ein ganzer Satz.',over_email_send_rate_limit:'Wir haben gerade erst einen Code geschickt – bitte eine Minute warten.',over_request_rate_limit:'Zu viele Versuche – bitte kurz warten.',same_password:'Das ist schon dein aktuelles Passwort.',email_address_invalid:'Bitte eine gültige E-Mail-Adresse eintragen.',validation_failed:'Bitte E-Mail und Passwort prüfen.'};
const css=()=>{if(document.getElementById('kg-css'))return;const s=document.createElement('style');s.id='kg-css';s.textContent=CSS;document.head.appendChild(s)};
let G=null,GM='',reT=0;
const why=e=>MSG[e.code]||(e.status?'Das hat nicht geklappt – bitte nochmal versuchen.':'Keine Verbindung – bitte Internet prüfen.');
// Anmelden und Registrieren sind derselbe Weg: E-Mail, Code, drin. Der offene Code übersteht den Wechsel zur Mail-App.
const MAIL='kontor_mail',CODE='kontor_code',LOGIN=(N?[]:CFG.login||[]).filter(x=>x==='google'||x==='apple');
const OA={google:['Google','<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z"/><path fill="#FBBC05" d="M10.5 28.6a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>'],apple:['Apple','<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.400 12.700c0-2.500 2-3.700 2.100-3.800-1.200-1.700-3-1.900-3.600-1.900-1.500-.2-3 .9-3.800.9s-2-.9-3.200-.9c-1.700 0-3.200 1-4.100 2.500-1.700 3-.4 7.500 1.300 9.900.8 1.200 1.800 2.500 3.100 2.500 1.200 0 1.700-.8 3.200-.8s1.900.8 3.200.8 2.200-1.200 3-2.400c1-1.400 1.300-2.700 1.400-2.800-.1 0-2.600-1-2.600-4zM13.900 5.400c.7-.8 1.100-2 1-3.100-1 0-2.200.7-2.900 1.500-.6.700-1.200 1.900-1 3 1.100.1 2.200-.6 2.900-1.400z"/></svg>']};
const pend=()=>{try{const x=JSON.parse(ls.get(CODE));return x&&x.m&&Date.now()-x.t<36e5?x:null}catch(e){return null}};
const agb=()=>({agb:CFG.legalVersion,agb_at:new Date().toISOString()});
async function sendCode(m,neu){
  const x=pend();if(!neu&&x&&x.m===m&&Date.now()-x.t<6e4)return{};
  const r=await sb.auth.signInWithOtp({email:m,options:{shouldCreateUser:true,data:agb()}}).catch(error=>({error}));
  if(!r.error)ls.set(CODE,JSON.stringify({m,t:Date.now()}));return r;
}
function gate(mode,closable){
  if(!document.body){addEventListener('DOMContentLoaded',()=>gate(mode,closable));return}
  if(!G){css();G=document.createElement('div');G.className='kg';G.setAttribute('role','dialog');G.setAttribute('aria-modal','true');G.setAttribute('aria-label','Konto')}
  if(!G.isConnected)document.body.appendChild(G);
  const f=(id,l,t,ac,x='')=>`<label class="fld"><span>${l}</span><input id="${id}" type="${t}" autocomplete="${ac}" ${x} required${t==='password'&&ac==='new-password'?' minlength="10"':''}></label>`;
  const go=(t)=>`<div class="kg-e" role="alert"></div><div class="row"><button class="btn p full" type="submit"${mode==='loeschen'?' style="background:var(--bad);color:var(--card);border-color:var(--bad)"':''}>${t}</button></div>`;
  const link=(m,t)=>`<button type="button" data-m="${m}">${t}</button>`;
  // „Andere E-Mail“: nur merken, dass zurückgegangen wurde. Für dieselbe Adresse gilt der verschickte Code weiter.
  if(pend()&&(mode==='start'||mode==='code'))ls.set(CODE,JSON.stringify({...pend(),z:mode==='start'}));
  GM=mode;clearInterval(reT);
  const V={
    start:()=>`<div class="kg-logo"><img src="icon.svg" alt="" width="52" height="52"></div><h1>${ls.get(MAIL)?'Willkommen zurück':'Willkommen bei Velanto'}</h1><p>${ls.get(MAIL)?'Melde dich an, dann geht es weiter.':'Rechnungen, Termine und Kunden in einer App – und Kora hilft dir dabei.'+(N?'':' <b style="color:var(--ink)">14 Tage kostenlos, ohne Zahlungsdaten.</b>')}</p>${LOGIN.map(x=>`<div class="row kg-g"><button type="button" class="btn full" data-o="${x}">${OA[x][1]} Mit ${OA[x][0]} weiter</button></div>`).join('')}${LOGIN.length?'<div class="kg-or">oder</div>':''}${f('kg-m','Deine E-Mail','email','email',`value="${h(ls.get(MAIL)||'')}" inputmode="email" autocapitalize="none" spellcheck="false"`)}${go('Weiter')}<div class="kg-l">${link('pw','Mit Passwort anmelden')}<button type="button" data-m="app"${canApp()?'':' hidden'}>Als App installieren</button></div><p class="kg-s"><b>Neu hier?</b> Dein Konto entsteht automatisch. Velanto ist nur für Unternehmer. Wenn du weitermachst, bestätigst du das und akzeptierst die <a href="agb.html" target="_blank" rel="noopener">AGB</a> und den <a href="avv.html" target="_blank" rel="noopener">Vertrag zur Auftragsverarbeitung</a> für deinen Betrieb. Hier steht, was mit deinen Daten passiert: <a href="datenschutz.html" target="_blank" rel="noopener">Datenschutz</a>.</p>`,
    code:()=>`<h1>Code eingeben</h1><p>Wir haben dir einen Code geschickt an<br><b style="color:var(--ink);overflow-wrap:anywhere">${h((pend()||{}).m||'')}</b></p>${f('kg-c','6-stelliger Code','text','one-time-code','inputmode="numeric" maxlength="12" class="kg-code"')}${go('Anmelden')}<div class="kg-l"><button type="button" id="kg-re">Neuen Code senden</button>${link('start','Andere E-Mail')}</div><p class="kg-s">Nichts angekommen? Schau auch im Spam-Ordner nach.</p>`,
    pw:()=>`<h1>Mit Passwort anmelden</h1><p>Nur wenn du in Velanto schon ein Passwort festgelegt hast.</p>${f('kg-m','E-Mail','email','username',`value="${h(ls.get(MAIL)||'')}"`)}${f('kg-p','Passwort','password','current-password')}${go('Anmelden')}<div class="kg-l">${link('start','Lieber mit Code – auch bei vergessenem Passwort')}</div>`,
    neu:()=>`<h1>Passwort festlegen</h1><p>Freiwillig: Damit kommst du auch ohne Code rein. Mindestens 10 Zeichen – am besten ein ganzer Satz. Deine anderen Geräte werden dabei innerhalb einer Stunde abgemeldet.</p>${f('kg-p','Neues Passwort','password','new-password')}${go('Speichern')}`,
    app:()=>`<div class="kg-logo"><img src="icon.svg" alt="" width="52" height="52"></div><h1>Velanto als App</h1><p>Eigenes Symbol, ganzer Bildschirm und immer mit einem Tippen da.</p>${IP?'<div class="row"><button type="button" class="btn p full" id="kg-ip">Jetzt installieren</button></div>':`<ol class="kg-ol">${steps().map(x=>`<li>${x}</li>`).join('')}</ol>`}${closable?'':`<div class="kg-l">${link('start','Zurück zur Anmeldung')}</div>`}`,
    loeschen:()=>`<h1>Konto löschen</h1><p>Dein Abo endet sofort und alle Daten in der Cloud werden gelöscht: Rechnungen, Kunden, Termine und Belege. Das lässt sich nicht rückgängig machen.</p><p><b style="color:var(--ink)">Rechnungen und Belege musst du gesetzlich mehrere Jahre aufbewahren.</b> Speichere vorher ein Backup und den Export für den Steuerberater.</p>${f('kg-x','Zum Bestätigen LÖSCHEN eintippen','text','off')}${go('Endgültig löschen')}`,
    sperre:()=>`<h1>${ACC.status==='trialing'?'Deine Testphase ist vorbei':'Dein Abo ist nicht aktiv'}</h1><p>Deine Daten sind sicher gespeichert.${N?' In der App kannst du kein Abo abschließen.':' Wähle einen Tarif, dann geht es direkt weiter.'}</p>${N?'':ACC.stripe_sub_id&&ACC.status!=='canceled'?'<div class="row"><button type="button" class="btn p full" data-k="portal">Zahlungsart prüfen</button></div>':`<p class="note" style="padding-bottom:10px">Der Preis gilt für die ganze App, Kora ist dabei.</p><div class="kp-plans">${planCards()}</div>`}<div class="kg-l"><button type="button" data-k="exp">Daten speichern</button><button type="button" data-k="bel">Belege speichern</button><button type="button" data-k="out">Abmelden</button><button type="button" data-k="del">Konto löschen</button></div>`
  };
  G.innerHTML=`<div class="kg-in"><form class="kg-c" novalidate>${V[mode]()}${closable?`<div class="kg-l"><button type="button" data-m="zu">Abbrechen</button></div>`:''}</form><div class="kg-l">${LEGAL}</div></div>`;
  const form=G.querySelector('form'),er=t=>{const e=G.querySelector('.kg-e');if(e)e.textContent=t},v=id=>{const x=G.querySelector('#'+id);return x?x.value:''};
  wire(G);const wk=G.onclick,ip=G.querySelector('#kg-ip');
  if(ip)ip.onclick=async()=>{const x=IP;IP=null;ip.disabled=true;x.prompt();const c=await x.userChoice.catch(()=>({}));if(c.outcome==='accepted'&&closable)G.remove();else gate(closable?'app':'start',closable)};
  G.onclick=e=>{const m=e.target.closest('[data-m]');if(!m){wk(e);return}if(m.dataset.m==='zu'){if(ACC&&!ACC.live)gate('sperre');else G.remove()}else gate(m.dataset.m)};
  form.onsubmit=async e=>{
    e.preventDefault();er('');const b=form.querySelector('[type=submit]');if(!b||b.disabled)return;
    const mail=v('kg-m').trim().toLowerCase(),pw=v('kg-p'),code=v('kg-c').replace(/\D/g,'');
    if(G.querySelector('#kg-m')&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)){er('Bitte eine gültige E-Mail-Adresse eintragen.');return}
    if(mode==='neu'&&pw.length<10){er('Bitte mindestens 10 Zeichen als Passwort.');return}
    if(mode==='loeschen'&&v('kg-x').trim().toUpperCase()!=='LÖSCHEN'){er('Bitte LÖSCHEN eintippen.');return}
    b.disabled=true;let r={};
    try{
      if(mode==='start'){r=await sendCode(mail);if(!r.error){gate('code');return}}
      else if(mode==='code'){
        if(code.length<6){er('Bitte den ganzen Code eingeben.');b.disabled=false;return}
        const m=(pend()||{}).m;r=await sb.auth.verifyOtp({email:m,token:code,type:'email'});if(!r.error){ls.set(MAIL,m);ls.del(CODE)}else{const c=G.querySelector('#kg-c');c.value='';c.focus()}
      }
      else if(mode==='pw'){r=await sb.auth.signInWithPassword({email:mail,password:pw});if(!r.error)ls.set(MAIL,mail)}
      else if(mode==='neu'){r=await sb.auth.updateUser({password:pw});if(!r.error){G.remove();say('Passwort gespeichert');return}}
      else if(mode==='loeschen'){await fn('konto',{action:'delete'});wipe();location.reload();return}
    }catch(x){r={error:x}}
    b.disabled=false;
    if(r.error)er(why(r.error));
  };
  G.querySelectorAll('[data-o]').forEach(b=>b.onclick=async()=>{b.disabled=true;const{error}=await sb.auth.signInWithOAuth({provider:b.dataset.o,options:{redirectTo:location.origin+location.pathname}});if(error){b.disabled=false;er('Das hat nicht geklappt – bitte mit E-Mail anmelden.')}});
  if(mode==='code'){
    const c=G.querySelector('#kg-c'),re=G.querySelector('#kg-re');
    c.oninput=()=>{if(c.value.replace(/\D/g,'').length===6)form.requestSubmit()};
    const tick=()=>{const l=Math.ceil(((pend()||{t:0}).t+6e4-Date.now())/1000);re.disabled=l>0;re.textContent=l>0?`Neuer Code in ${l} s`:'Neuen Code senden'};tick();reT=setInterval(tick,1000);
    re.onclick=async()=>{re.disabled=true;er('');const r=await sendCode(pend().m,true);tick();if(r.error)er(why(r.error));else say('Neuer Code ist unterwegs')};
  }
  const first=G.querySelector('input:not([value*="@"])');if(first&&(mode==='code'||matchMedia('(pointer:fine)').matches))first.focus();
}
function start(){
  if(!UID){if(!isBook()){if(linkIn)setTimeout(()=>{if(!UID)gate('start')},6000);else gate((pend()||{z:1}).z?'start':'code');if(deadLink)G.querySelector('.kg-e').textContent='Die Anmeldung hat nicht geklappt – bitte nochmal versuchen.'}return}
  if(isBook())return;
  // Stand des Abos: beim Start, danach alle 5 Minuten – bei offener Bezahlschranke alle paar Sekunden, damit es nach der Zahlung sofort weitergeht.
  let last=0;const slow=CFG.pollMs?CFG.pollMs*4:3e5,zu=()=>G&&G.isConnected&&GM==='sperre';
  poll(async()=>{
    if(!UID||!zu()&&Date.now()-last<slow)return;
    const erst=!last,a=await loadAcc();last=Date.now();
    if(!a.live){if(!(G&&G.isConnected))gate('sperre')}else if(zu()){location.reload();return}
    if(erst){const{data}=await sb.auth.getSession(),u=data.session&&data.session.user;if(u&&!(u.user_metadata||{}).agb)sb.auth.updateUser({data:agb()}).catch(()=>{})}
    // Einmaliger Hinweis beim zweiten Öffnen im Handy-Browser, nie mitten in der Arbeit
    if(erst&&a.live&&(IOS||ANDR)&&canApp()&&!INAPP&&!ls.get(HINT)&&!location.search&&!(G&&G.isConnected)){if(ls.get('kontor_multi_v2')&&S&&S.type&&!document.querySelector('.sheet.on,#va:not([hidden])')){ls.set(HINT,'1');gate('app',true)}}
    if(erst&&/[?&]abo=ok/.test(location.search)){history.replaceState(null,'',location.pathname);say('Danke! Dein Abo ist gleich aktiv.')}
  },CFG.pollMs||8000);
}
/* ---------- Hinweis „Neue Version“ ----------
   Fragt ab und zu neuigkeit.json. Ist deren Nummer höher als die dieser App, erscheint der Hinweis – aber nie mitten in der Arbeit. */
const NEUCSS=`.ku-z{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;padding:16px;background:rgb(8 12 14/.45);touch-action:none;animation:kuz .2s ease-out}
.ku{width:100%;max-width:420px;box-sizing:border-box;padding:16px;background:var(--card);color:var(--ink);border:1px solid var(--line2,var(--line));border-radius:16px;box-shadow:0 12px 32px rgb(8 12 14/.18);animation:ku .25s cubic-bezier(.2,.8,.2,1)}
.ku b{display:block;font-size:16px;font-weight:600;line-height:1.3}.ku p{margin:4px 0 16px;font-size:15px;line-height:1.45;color:var(--mute)}.ku div{display:flex;gap:8px}.ku .btn{flex:1 1 auto;min-height:44px}
@keyframes ku{from{opacity:0;transform:translateY(8px)}}@keyframes kuz{from{opacity:0}}@media(prefers-reduced-motion:reduce){.ku,.ku-z{animation:none}}`;
const NEUG='kontor_neu',ss={get(){try{return+sessionStorage.getItem(NEUG)||0}catch(e){return 0}},set(n){try{sessionStorage.setItem(NEUG,n)}catch(e){}}};
let neuInfo=null,neuWeg=ss.get(),neuEl=null;
const beschaeftigt=()=>{
  if(G&&G.isConnected)return true;
  const va=document.getElementById('va');if(va&&!va.hidden)return true;
  try{return uiBusy()}catch(e){return true}
};
function neuZeigen(){
  if(!neuInfo||neuEl||document.hidden||beschaeftigt())return;
  const n=neuInfo,pflicht=n.pflichtAb>(CFG.neu||0);
  if(!document.getElementById('ku-css')){const s=document.createElement('style');s.id='ku-css';s.textContent=NEUCSS;document.head.appendChild(s)}
  const k=document.createElement('section');k.className='ku';k.setAttribute('role',pflicht?'alertdialog':'dialog');k.setAttribute('aria-labelledby','ku-t');k.setAttribute('aria-modal','true');
  k.innerHTML=`<b id="ku-t">${pflicht?'Wichtiges Update':'Neue Version verfügbar'}</b><p>${h(n.text)}</p><div>${pflicht?'':'<button type="button" class="btn" data-ku="spaeter">Später</button>'}<button type="button" class="btn p" data-ku="jetzt">Jetzt aktualisieren</button></div>`;
  neuEl=document.createElement('div');neuEl.className='ku-z';neuEl.appendChild(k);const bs=[...k.querySelectorAll('button')],vor=document.activeElement;
  neuEl.onkeydown=e=>{if(e.key==='Tab'){e.preventDefault();bs[(bs.indexOf(document.activeElement)+1)%bs.length].focus()}else if(e.key==='Escape'){e.stopPropagation();if(!pflicht)bs[0].click()}};
  k.onclick=e=>{const b=e.target.closest('[data-ku]');if(!b)return;
    // Merken für diese Sitzung: So fragt die App nicht im Kreis, falls der Server kurz noch die alte Fassung liefert.
    neuWeg=n.nr;ss.set(n.nr);
    if(b.dataset.ku==='jetzt'){b.disabled=true;b.textContent='Wird geladen …';location.reload()}else{neuEl.remove();neuEl=null;neuInfo=null;if(vor&&vor.focus)vor.focus()}};
  document.body.appendChild(neuEl);bs[bs.length-1].focus({preventScroll:true});
}
function neuStart(){
  if(isBook()||N)return; // neue Fassungen der App kommen über den Store
  poll(async()=>{
    if(neuEl)return;
    const r=await fetch('neuigkeit.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)return;const n=await r.json();
    neuInfo=n&&Number.isInteger(n.nr)&&n.nr>(CFG.neu||0)&&n.nr>neuWeg&&n.text?n:null;neuZeigen();
  },CFG.pollMs||9e5);
  setInterval(neuZeigen,CFG.pollMs||4000);
}
if(document.readyState==='loading')addEventListener('DOMContentLoaded',neuStart);else neuStart();
addEventListener('hashchange',()=>{if(!UID&&!isBook())gate('start')});
if(document.readyState==='loading')addEventListener('DOMContentLoaded',start);else start();
if(!N&&'serviceWorker'in navigator&&location.protocol==='https:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();
