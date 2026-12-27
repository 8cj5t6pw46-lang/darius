/* Nur für die Vorschau: Beispieldaten statt Server */
const BEISPIEL={trainer:TRAINER,vorlaufStunden:24,tage:28,frei:[],
  angebote:[{id:'einzel',name:'Einzeltraining',minuten:60,preis:4500},{id:'zwei',name:'Training zu zweit',minuten:60,preis:6500},{id:'lang',name:'Intensivtraining',minuten:90,preis:6500}],
  zeiten:[['Darius',1,960,1140,'Kaiserslautern'],['Darius',3,960,1140,'Landstuhl'],['Darius',6,600,780,'Kaiserslautern'],['Arman',2,960,1140,'Kirkel'],['Arman',4,960,1140,'Homburg'],['Hussain',2,990,1170,'Saarbrücken'],['Hussain',5,960,1140,'Neunkirchen'],['Emre',1,990,1170,'Homburg'],['Kenan',4,960,1080,'Zweibrücken'],['Marc-Noah',3,990,1170,'Kirkel'],['Marc-Noah',6,600,720,'St. Ingbert']].map(([trainer,tag,von,bis,ort])=>({trainer,tag,von,bis,ort}))};
const belegtHier=new Set();const morgen=n=>plusTage(ortszeit(Date.now()).tag,n);
let angemeldet=false,mailHier='',nummer=2;
let spielerHier=[{id:'1',name:'Max Muster',alter:14,eltern:'Eva Muster',telefon:'0631 123456',verein:'FV 07 Diefflen',position:'Zentrales Mittelfeld, Zentrales offensives Mittelfeld, Linker Flügel',niveau:'Fortgeschritten',plan:[{art:'Mannschaftstraining',tag:2,von:1080,bis:1170},{art:'Mannschaftstraining',tag:4,von:1080,bis:1170},{art:'Krafttraining',tag:1,von:990,bis:1035},{art:'Spiel',tag:6,von:840,bis:930}]}];
let termineHier=[[-9,'Darius','Kaiserslautern','Dribbling'],[4,'Arman','Homburg','Abschluss'],[11,'Darius','Landstuhl','Erster Kontakt']].map(([n,trainer,ort,schwerpunkt],i)=>({id:'AXH-BEISPIEL'+(i+1),status:'gebucht',name:'Max Muster',spieler:'1',trainer,ort,schwerpunkt,tag:morgen(n),von:930,minuten:60,angebot:'Einzeltraining',preis:4500}));
const speichereHier=(d,id)=>{const neu={...profilText(d),id:id||String(nummer++),plan:d.plan};spielerHier=id?spielerHier.map(s=>s.id===id?neu:s):[...spielerHier,neu];return neu.id};
globalThis.VORSCHAU=async(weg,d)=>{
  await new Promise(r=>setTimeout(r,250));
  if(weg==='termine')return{ok:true,trainer:BEISPIEL.trainer,tage:28,angebote:BEISPIEL.angebote.map(a=>({...a,termine:freieTermine(BEISPIEL,belegtHier,Date.now(),a)}))};
  const kontoHier=()=>({ok:true,angemeldet,...(angemeldet&&{email:mailHier,heute:morgen(0),termine:[...termineHier].sort((a,b)=>a.tag<b.tag?-1:1),spieler:spielerHier.map(s=>({...s}))})});
  if(weg==='konto/code'){mailHier=d.email;return{ok:true,hinweis:'Vorschau: Es geht keine E-Mail raus. Gib einfach 123456 ein.'}}
  if(weg==='konto/anmelden'){if(d.code!=='123456')return{ok:false,fehler:'Der Code stimmt nicht oder ist abgelaufen.'};angemeldet=true;return kontoHier()}
  if(weg==='konto/lesen')return kontoHier();
  if(weg==='konto/speichern'){const id=speichereHier(d,d.id);return{...kontoHier(),id}}
  if(weg==='konto/loeschen'){spielerHier=spielerHier.filter(s=>s.id!==d.id);if(!spielerHier.length)angemeldet=false;return kontoHier()}
  if(weg==='konto/abmelden'){angemeldet=false;return kontoHier()}
  viertel(d.von,d.minuten).forEach(v=>belegtHier.add(`${d.trainer}|${d.tag}|${v}`));
  const buchung={...d,angebot:BEISPIEL.angebote.find(a=>a.id===d.angebot).name,id:'AXH-BEISPIEL'+(termineHier.length+1)};
  const spieler=angemeldet?speichereHier(d,spielerHier.find(s=>s.name===d.name)?.id):'';
  if(angemeldet)termineHier.push({...buchung,status:'gebucht',spieler});
  return{ok:true,mail:true,angemeldet,buchung};
};
