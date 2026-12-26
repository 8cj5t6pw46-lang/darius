/* Nur für die Vorschau: Beispieldaten statt Server */
const BEISPIEL={trainer:TRAINER,vorlaufStunden:24,tage:28,frei:[],
  angebote:[{id:'einzel',name:'Einzeltraining',minuten:60,preis:4500},{id:'zwei',name:'Training zu zweit',minuten:60,preis:6500},{id:'lang',name:'Intensivtraining',minuten:90,preis:6500}],
  zeiten:[['Darius',1,960,1140,'Kaiserslautern'],['Darius',3,960,1140,'Landstuhl'],['Darius',6,600,780,'Kaiserslautern'],['Arman',2,960,1140,'Kirkel'],['Arman',4,960,1140,'Homburg'],['Hussain',2,990,1170,'Saarbrücken'],['Hussain',5,960,1140,'Neunkirchen'],['Emre',1,990,1170,'Homburg'],['Kenan',4,960,1080,'Zweibrücken'],['Marc-Noah',3,990,1170,'Kirkel'],['Marc-Noah',6,600,720,'St. Ingbert']].map(([trainer,tag,von,bis,ort])=>({trainer,tag,von,bis,ort}))};
const belegtHier=new Set();const morgen=n=>plusTage(ortszeit(Date.now()).tag,n);
let profilHier={name:'Max Muster',alter:14,eltern:'Eva Muster',notiz:'Mittelfeld, U15',plan:[{art:'Mannschaftstraining',tag:2,von:1080,bis:1170},{art:'Mannschaftstraining',tag:4,von:1080,bis:1170},{art:'Krafttraining',tag:1,von:990,bis:1035},{art:'Spiel',tag:6,von:840,bis:930}],
  termine:[[-9,'Darius','Kaiserslautern','Dribbling'],[4,'Arman','Homburg','Abschluss'],[11,'Darius','Landstuhl','Erster Kontakt']].map(([n,trainer,ort,schwerpunkt],i)=>({id:'AXH-BEISPIEL'+(i+1),status:'gebucht',trainer,ort,schwerpunkt,tag:morgen(n),von:930,minuten:60,angebot:'Einzeltraining',preis:4500}))};
globalThis.VORSCHAU=async(weg,d)=>{
  await new Promise(r=>setTimeout(r,250));
  if(weg==='termine')return{ok:true,trainer:BEISPIEL.trainer,tage:28,angebote:BEISPIEL.angebote.map(a=>({...a,termine:freieTermine(BEISPIEL,belegtHier,Date.now(),a)}))};
  if(weg==='profil/lesen')return profilHier?{ok:true,profil:profilHier,heute:morgen(0)}:{ok:false,fehler:'In der Vorschau gibt es dieses Profil nicht mehr.'};
  if(weg==='profil/loeschen'){profilHier=null;return{ok:true}}
  const mitProfil=d.plan?.length||d.schluessel;if(mitProfil)profilHier={termine:[],...profilHier,...profilText(d),plan:d.plan};
  if(weg==='profil/speichern')return{ok:true};
  viertel(d.von,d.minuten).forEach(v=>belegtHier.add(`${d.trainer}|${d.tag}|${v}`));
  return{ok:true,mail:true,profil:mitProfil?'BEISPIEL':'',buchung:{...d,angebot:BEISPIEL.angebote.find(a=>a.id===d.angebot).name,id:'AXH-BEISPIEL'}};
};
