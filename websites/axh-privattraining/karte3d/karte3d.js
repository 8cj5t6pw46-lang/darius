// 3D-Karte: Saarland und Rheinland-Pfalz als Spielfeld. Beim Scrollen wird der Ball von Ort zu Ort
// gepasst, und an jedem Ort fällt ein Pin. Bauen: siehe README. Maße: 100 Kartenpunkte = 1.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Fog, HemisphereLight, DirectionalLight, PCFShadowMap, Group, Mesh, InstancedMesh,
  Shape, ExtrudeGeometry, PlaneGeometry, SphereGeometry, LatheGeometry, CylinderGeometry, ConeGeometry, Color, RingGeometry, BufferGeometry, Float32BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, ShadowMaterial, CanvasTexture, RepeatWrapping, SRGBColorSpace, Vector2, Vector3, Quaternion, Matrix4,
} from 'three';
import laender from './laender.json';

const M = 100, KREIDE = 0xf2f5f0, LIME = 0x96d546, RADIUS = .2;
const klemme = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), weich = x => x * x * (3 - 2 * x), misch = (a, b, t) => a + (b - a) * t;
const innen = (x, y, r) => r.reduce((an, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return (y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1 ? !an : an; }, false);

function rasen(hell, dunkel, winkel) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = dunkel; g.fillRect(0, 0, 256, 256); g.fillStyle = hell; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)'; g.fillRect(Math.random() * 256, Math.random() * 256, 1, 4); }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.repeat.set(1.15, 1.15); t.rotation = winkel; t.anisotropy = 8;
  return t;
}

function land(punkte, oben, textur) {
  const g = new Group();
  const form = new Shape(punkte.map(([x, y]) => new Vector2(x / M, -y / M)));
  const koerper = new Mesh(new ExtrudeGeometry(form, { depth: oben + .42, bevelEnabled: false }),
    [new MeshStandardMaterial({ map: textur, roughness: 1 }), new MeshStandardMaterial({ color: 0x063c24, roughness: 1 })]);
  koerper.rotation.x = -Math.PI / 2; koerper.position.y = -.42; koerper.castShadow = koerper.receiveShadow = true;
  // Kreidelinie entlang der Grenze
  const v = [], b = .022, n = punkte.length;
  const ecke = i => {
    const [p, q, r] = [punkte[(i + n - 1) % n], punkte[i % n], punkte[(i + 1) % n]], d = new Vector2(r[0] - p[0], r[1] - p[1]).normalize();
    return [[q[0] / M - d.y * b, q[1] / M + d.x * b], [q[0] / M + d.y * b, q[1] / M - d.x * b]];
  };
  for (let i = 0; i < n; i++) { const [a, c] = ecke(i), [d, e] = ecke(i + 1); for (const [x, z] of [a, d, c, c, d, e]) v.push(x, oben + .006, z); }
  const linie = new BufferGeometry(); linie.setAttribute('position', new Float32BufferAttribute(v, 3));
  const strich = new Mesh(linie, new MeshBasicMaterial({ color: 0xffffff, side: 2 }));
  g.add(koerper, strich);
  return g;
}

function schriftzug(text, oben) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 200;
  const g = c.getContext('2d'); g.font = '150px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(text.toUpperCase(), 512, 104, 1000);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  const m = new Mesh(new PlaneGeometry(1, 200 / 1024), new MeshBasicMaterial({ map: t, transparent: true, opacity: .5, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = oben + .008;
  return m;
}

// Fußball aus 12 Fünfecken und 20 Sechsecken, im Shader gezeichnet: bleibt auch aus der Nähe scharf
function fussball() {
  const f = (1 + Math.sqrt(5)) / 2, ecken = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) ecken.push(new Vector3(0, a, b), new Vector3(a, b, 0), new Vector3(b, 0, a));
  ecken.forEach(e => e.normalize());
  const seiten = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++)
    if (ecken[i].dot(ecken[j]) > .4 && ecken[j].dot(ecken[k]) > .4 && ecken[i].dot(ecken[k]) > .4) seiten.push(ecken[i].clone().add(ecken[j]).add(ecken[k]).normalize());
  // Abstände der Flächen vom Mittelpunkt, Fünfeck zu Sechseck
  const flaechen = [...ecken.map(e => e.clone().multiplyScalar(1 / .9393)), ...seiten.map(e => e.clone().multiplyScalar(1 / .9149))];
  const stoff = new MeshStandardMaterial({ color: 0xffffff, roughness: .42 });
  stoff.onBeforeCompile = s => {
    s.uniforms.flaechen = { value: flaechen };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOrt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOrt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOrt;\nuniform vec3 flaechen[32];')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 r = normalize(vOrt); float a = -1., b = -1.; int wer = 0;
        for (int i = 0; i < 32; i++) { float d = dot(r, flaechen[i]); if (d > a) { b = a; a = d; wer = i; } else if (d > b) b = d; }
        float naht = a - b, w = fwidth(naht);
        vec3 farbe = wer < 12 ? vec3(.008, .011, .009) : vec3(.93);
        diffuseColor.rgb = mix(vec3(.12, .14, .12), farbe, smoothstep(.012 - w, .02 + w, naht));`);
  };
  const m = new Mesh(new SphereGeometry(RADIUS, 48, 32), stoff); m.castShadow = true;
  return m;
}

// Pfälzerwald, Hunsrück, Eifel und Westerwald als kleine Nadelbäume, grob dort, wo sie wirklich stehen
function wald(orte) {
  let z = 7; const zufall = () => (z = z * 16807 % 2147483647) / 2147483647;
  const m = new InstancedMesh(new ConeGeometry(.062, .2, 7).translate(0, .1, 0), new MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 680), x = new Matrix4(), f = new Color(); let n = 0;
  for (const [mx, my, rx, ry, zahl] of [[850, 325, 125, 145, 250], [430, -90, 200, 60, 90], [720, -190, 150, 60, 90], [170, -450, 130, 170, 130], [760, -800, 150, 110, 110]])
    for (let i = 0; i < zahl; i++) {
      const w = zufall() * 2 * Math.PI, r = Math.sqrt(zufall()), a = mx + Math.cos(w) * r * rx, b = my + Math.sin(w) * r * ry, g = .7 + zufall() * .6;
      if (!innen(a, b, laender.pfalz) || innen(a, b, laender.saarland) || (Math.abs(a - 560) < 285 && Math.abs(b + 345) < 75) || orte.some(o => Math.hypot(o.x - a, o.y - b) < 42)) continue;
      m.setMatrixAt(n, x.makeScale(g, g, g).setPosition(a / M, 0, b / M)); m.setColorAt(n++, f.set(['#0a5a37', '#0d6b41', '#064a2d'][i % 3]));
    }
  m.count = n; m.castShadow = true; m.frustumCulled = false;
  return m;
}

function pinform() {
  const r = .15, p = [new Vector2(0, 0)];
  for (let i = 0; i <= 22; i++) { const w = -.62 + i / 22 * (Math.PI / 2 + .62); p.push(new Vector2(Math.max(0, Math.cos(w) * r), .4 + Math.sin(w) * r)); }
  return new LatheGeometry(p, 32);
}

export function starte({ flaeche, namen, orte, waehlen, ruhig }) {
  const r = new WebGLRenderer({ canvas: flaeche, antialias: true, alpha: true, powerPreference: 'low-power' });
  r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap;
  const abschnitt = flaeche.closest('section'), halt = flaeche.closest('.halt'), szene = new Scene(), kamera = new PerspectiveCamera(30, 1, .1, 80);
  szene.fog = new Fog(KREIDE, 10, 30);
  szene.add(new HemisphereLight(0xffffff, 0xb8cdb8, 1.75));
  const sonne = new DirectionalLight(0xfffaf0, 2.3); sonne.position.set(-1, 15, 4.5); sonne.target.position.set(5.4, 0, -2.5);
  sonne.castShadow = true; sonne.shadow.mapSize.set(2048, 2048); sonne.shadow.radius = 5; sonne.shadow.bias = -.0006; sonne.shadow.normalBias = .02;
  Object.assign(sonne.shadow.camera, { left: -8.5, right: 8.5, top: 10, bottom: -9.5, near: 1, far: 34 });
  szene.add(sonne, sonne.target);
  const HOCH = { saarland: .12, pfalz: 0 };
  szene.add(land(laender.pfalz, HOCH.pfalz, rasen('#0b7a47', '#086439', .5)), land(laender.saarland, HOCH.saarland, rasen('#10925a', '#0b7f4a', -.45)));
  const schriften = [schriftzug('Saarland', HOCH.saarland), schriftzug('Rheinland-Pfalz', HOCH.pfalz)]; szene.add(...schriften, wald(orte));
  const boden = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: .16 })); boden.rotation.x = -Math.PI / 2; boden.position.y = -.75; boden.receiveShadow = true; szene.add(boden);

  const ball = fussball(); szene.add(ball);
  const form = pinform(), kern = new CylinderGeometry(.06, .06, .312, 24).rotateX(Math.PI / 2 - .7).translate(0, .4, 0), schwarz = new MeshStandardMaterial({ color: 0x050605, roughness: .9 });
  const linien = namen.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg')); linien.setAttribute('aria-hidden', 'true');
  const pins = orte.map(o => {
    const y = innen(o.x, o.y, laender.saarland) ? HOCH.saarland : HOCH.pfalz, ort = new Vector3(o.x / M, y, o.y / M);
    const pin = new Group(), k = new Mesh(form, new MeshStandardMaterial({ color: LIME, roughness: .35 })); k.castShadow = true;
    pin.add(k, new Mesh(kern, schwarz)); pin.position.copy(ort); pin.visible = false;
    const ring = new Mesh(new RingGeometry(.045, .075, 28), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8 })); ring.rotation.x = -Math.PI / 2; ring.position.copy(ort); ring.position.y += .012;
    const welle = new Mesh(new RingGeometry(.17, .2, 40), new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })); welle.rotation.x = -Math.PI / 2; welle.position.copy(ort); welle.position.y += .016; welle.visible = false;
    szene.add(pin, ring, welle);
    const linie = linien.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'line')), knopf = document.createElement('button'); knopf.type = 'button'; knopf.textContent = o.name; knopf.onclick = () => waehlen(o.name); namen.append(knopf);
    return { ...o, ort, pin, ring, welle, knopf, linie, fall: 0, gross: 1 };
  });

  let schaerfe = Math.min(devicePixelRatio, 2), dauer = .016, gezeichnet = false, mass = 1, ausschnitt = null, weg = [], striche = null, gewaehlt = '', p = null, letzte = 0, B = 0, H = 0, unruhig = true, laeuft = false;

  // Reihenfolge der Pässe: ab Kaiserslautern immer zum nächsten Ort
  function zeige(da, wahl) {
    const mit = pins.filter(o => da.has(o.name)), schluessel = mit.map(o => o.name).join();
    gewaehlt = wahl;
    pins.forEach(o => { o.an = da.has(o.name); o.knopf.disabled = !o.an; o.knopf.setAttribute('aria-pressed', o.an && o.name === wahl); });
    unruhig = true;
    if (weg.schluessel !== schluessel) {
      const rest = mit.length ? [...mit] : pins.filter(o => !o.neben), start = Math.max(0, rest.findIndex(o => o.name === 'Kaiserslautern'));
      weg = [{ o: rest.splice(start, 1)[0], q: new Quaternion() }]; weg.schluessel = schluessel;
      while (rest.length) { const v = weg.at(-1).o.ort; rest.sort((a, b) => a.ort.distanceTo(v) - b.ort.distanceTo(v)); weg.push({ o: rest.shift(), q: new Quaternion() }); }
      for (let besser = true; besser;) { // Umwege herausnehmen: Teilstücke umdrehen, solange der Weg kürzer wird
        besser = false; const l = (a, b) => a && b ? a.o.ort.distanceTo(b.o.ort) : 0;
        for (let i = 1; i < weg.length - 1; i++) for (let j = i + 1; j < weg.length; j++)
          if (l(weg[i - 1], weg[j]) + l(weg[i], weg[j + 1]) < l(weg[i - 1], weg[i]) + l(weg[j], weg[j + 1]) - 1e-6) { weg.splice(i, j - i + 1, ...weg.slice(i, j + 1).reverse()); besser = true; }
      }
      pins.forEach(o => { o.nr = weg.findIndex(w => w.o === o); });
      if (striche) { szene.remove(striche); striche.dispose(); }
      const orteStrich = [], hoch = new Vector3(0, 1, 0);
      for (let i = 1; i < weg.length; i++) {
        const a = weg[i - 1].o.ort, b = weg[i].o.ort, l = a.distanceTo(b), n = Math.max(1, Math.round((l - .24) / .15)), q = new Quaternion().setFromAxisAngle(hoch, Math.atan2(a.z - b.z, b.x - a.x));
        for (let j = 0; j < n; j++) { const t = (.12 + (j + .5) / n * (l - .24)) / l, x = misch(a.x, b.x, t), z = misch(a.z, b.z, t); orteStrich.push([i - 1 + t, new Matrix4().compose(new Vector3(x, (innen(x * M, z * M, laender.saarland) ? HOCH.saarland : HOCH.pfalz) + .014, z), q, new Vector3(1, 1, 1))]); }
      }
      striche = new InstancedMesh(new PlaneGeometry(.08, .032).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xffffff }), Math.max(1, orteStrich.length));
      orteStrich.forEach(([, x], i) => striche.setMatrixAt(i, x)); striche.stellen = orteStrich.map(s => s[0]); striche.frustumCulled = false; szene.add(striche);
      ausschnitt = null;
    }
  }
  function dreh(a, b, t) {
    const d = b.wo.clone().sub(a.wo), l = d.length() || 1;
    return new Quaternion().setFromAxisAngle(new Vector3(d.z, 0, -d.x).normalize(), -l / RADIUS * .55 * t * -1).multiply(a.q);
  }

  function groesse() {
    const b = flaeche.clientWidth, h = flaeche.clientHeight;
    if (!b || (b === B && h === H)) return;
    B = b; H = h; unruhig = true; ausschnitt = null;
    r.setPixelRatio(schaerfe); r.setSize(B, H, false); kamera.aspect = B / H;
  }

  const ziel = new Vector3(), punkt = new Vector3(), ecke = new Vector3();
  const aufBild = v => { punkt.copy(v).project(kamera); return [(punkt.x + 1) / 2 * B, (1 - punkt.y) / 2 * H]; };
  function kameraAn({ ziel, weit, hoehe, dreher, mx, my }) {
    kamera.position.set(Math.sin(dreher) * Math.cos(hoehe), Math.sin(hoehe), Math.cos(dreher) * Math.cos(hoehe)).multiplyScalar(weit).add(ziel); kamera.lookAt(ziel);
    szene.fog.near = weit + 7; szene.fog.far = weit + 24;
    kamera.setViewOffset(B, H, B / 2 - mx, H / 2 - my, B, H); kamera.updateMatrixWorld();
    // Von weit weg bleiben Pins und Ball groß genug zum Erkennen und Antippen
    mass = Math.max(1, 8.5 * weit * 2 * Math.tan(kamera.fov * Math.PI / 360) / H / .15);
  }
  // Sucht Blickpunkt und Abstand, bei denen alle Punkte in das Feld x0..x1, y0..y1 passen
  function einpassen(punkte, [x0, x1, y0, y1], hoehe, dreher) {
    const a = { ziel: new Vector3(5, 0, 2), weit: 14, hoehe, dreher, mx: (x0 + x1) / 2, my: (y0 + y1) / 2 };
    for (let i = 0; i < 16; i++) {
      kameraAn(a);
      const p = punkte.map(aufBild), xs = p.map(q => q[0]), ys = p.map(q => q[1]), l = Math.min(...xs), r = Math.max(...xs), o = Math.min(...ys), u = Math.max(...ys), je = a.weit * 2 * Math.tan(kamera.fov * Math.PI / 360) / H;
      const dx = ((l + r) / 2 - a.mx) * je, dy = ((o + u) / 2 - a.my) * je / Math.sin(hoehe);
      a.ziel.x += Math.cos(dreher) * dx + Math.sin(dreher) * dy; a.ziel.z += -Math.sin(dreher) * dx + Math.cos(dreher) * dy;
      a.weit = klemme(a.weit * Math.max((r - l) / (x1 - x0), (u - o) / (y1 - y0)), 6.5, 70);
    }
    return a;
  }
  // Zwei Einstellungen: nah (die Trainingsorte) und fern (beide Länder ganz). Auf dem Handy steht die Karte
  // in der Nähe etwas schräg, so liegen die Orte im Hochformat weiter auseinander.
  function einrichten() {
    const schmal = innerWidth <= 900, links = Math.max(B * .36, B / 2 - 210), rand = Math.min(62, B * .15), d = schmal ? -.5 : -.12;
    weg.forEach((w, i) => { // Der Ball wartet vom Betrachter aus rechts vor dem Pin
      w.wo = w.o.ort.clone().add(new Vector3(Math.cos(d) * .16 + Math.sin(d) * .3, 0, -Math.sin(d) * .16 + Math.cos(d) * .3)); if (i) w.q = dreh(weg[i - 1], w, 1);
    });
    const punkte = [...weg.map(w => w.o.ort), weg.at(-1).wo]; if (!schmal) punkte.push(new Vector3(.4, 0, .9), new Vector3(2.8, 0, 4.4));
    const alles = [...laender.pfalz, ...laender.saarland].map(([x, y]) => new Vector3(x / M, 0, y / M));
    schriften.forEach((m, i) => { const [x, y, b] = [[262, 226, 1.75], [540, -345, 5.2]][i]; m.position.x = x / M; m.position.z = y / M; m.scale.setScalar(b); });
    ausschnitt = {
      nah: einpassen(punkte, schmal ? [rand, B - rand, 100, H - 92] : [links, B - 80, 90, H - 110], schmal ? .98 : .92, d),
      fern: einpassen(alles, schmal ? [16, B - 16, 34, H - 84] : [links + 30, B - 40, 30, H - 92], schmal ? 1 : .95, 0),
    };
    pins.forEach(o => { o.pin.rotation.y = d / 2; o.b = o.knopf.offsetWidth; o.h = o.knopf.offsetHeight; });
    kameraAn(ausschnitt.nah); beschriften();
    kameraAn(ausschnitt.fern); auslagern();
  }

  // Platz für jeden Namen: rund um den Pin, ohne andere Namen, Pins, den Ball oder den Rand zu treffen
  const SEITEN = [[1, 0], [-1, 0], [0, -1], [0, 1], [.9, -1], [-.9, -1], [.9, 1], [-.9, 1], [.55, -1], [-.55, -1], [.55, 1], [-.55, 1]];
  function namensplatz(o, [sx, sy]) {
    const g = o.an ? o.gross * mass : 0; ecke.copy(o.ort); ecke.y += .4 * g; const [x, y] = aufBild(ecke), r = o.an ? .15 * g * H / 2 / Math.tan(kamera.fov * Math.PI / 360) / kamera.position.distanceTo(ecke) : 7, fuss = o.an ? aufBild(o.ort)[1] : y + 6;
    return [sy ? x + sx * o.b / 2 : x + sx * (r + 5 + o.b / 2), sy < 0 ? y - r - 4 - o.h / 2 : sy > 0 ? fuss + 4 + o.h / 2 : y, x, y, r, fuss];
  }
  function beschriften() {
    const an = pins.filter(o => o.an), aus = pins.filter(o => !o.an), schnitt = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const fest = pins.map(o => { const [, , x, y, r, f] = namensplatz(o, [1, 0]); return [x - r - 1, y - r - 1, x + r + 1, f, o]; }), l = weg.at(-1);
    if (l) { const [x, y] = aufBild(l.wo), r = RADIUS * .85 * (fest.find(f => f[4] === l.o)[2] - fest.find(f => f[4] === l.o)[0]) / .3; fest.push([x - r, y - 2 * r, x + r, y]); }
    const kasten = (o, s) => { const [x, y] = namensplatz(o, s); return [x - o.b / 2 - 2, y - o.h / 2 - 2, x + o.b / 2 + 2, y + o.h / 2 + 2]; };
    const kosten = (o, i, liste) => {
      const k = kasten(o, SEITEN[i]), rand = Math.max(0, 6 - k[0]) + Math.max(0, k[2] - B + 6) + Math.max(0, 6 - k[1]) + Math.max(0, k[3] - H + 40);
      return i * 2 + rand * 60 + fest.reduce((n, f) => n + (f[4] === o ? 0 : schnitt(k, f) * 1.5 + schnitt(k, [f[0] - 12, f[1] - 5, f[2] + 12, f[3] + 2]) * 1.2), 0) + liste.reduce((n, p) => n + (p === o || p.platz == null ? 0 : schnitt(k, kasten(p, SEITEN[p.platz])) * 3), 0);
    };
    const beste = (o, liste) => SEITEN.map((_, i) => [kosten(o, i, liste), i]).sort((a, b) => a[0] - b[0])[0];
    const summe = () => an.reduce((n, o) => n + kosten(o, o.platz, an), 0); let gut = Infinity, merke = [];
    for (let v = 0; v < 24; v++) { // mehrere Anläufe, der beste zählt
      an.forEach((o, i) => { o.platz = v ? (v * 5 + i * 7 * v) % SEITEN.length : null; });
      for (let i = 0; i < 6; i++) an.forEach(o => { o.platz = beste(o, an)[1]; });
      const s = summe(); if (s < gut) { gut = s; merke = an.map(o => o.platz); }
    }
    an.forEach((o, i) => { o.platz = merke[i]; }); aus.forEach(o => { o.platz = null; });
    aus.forEach(o => { const [k, i] = beste(o, pins); if (k < 30) o.platz = i; });
  }

  // In der Fernsicht liegen die Pins dicht beieinander: Namen rücken nach außen und zeigen mit einer Linie auf ihren Pin
  function auslagern() {
    const an = pins.filter(o => o.an).map(o => { const [, , x, y, r, f] = namensplatz(o, [1, 0]); return { o, x, y, r, f }; });
    const plaetze = [], schnitt = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    for (const l of [30, 50, 72, 96, 124]) for (let i = 0; i < 20; i++) plaetze.push([Math.cos(i / 10 * Math.PI) * l * 1.35, Math.sin(i / 10 * Math.PI) * l, l]);
    const kasten = (q, [dx, dy]) => [q.x + dx - q.o.b / 2 - 3, q.y + dy - q.o.h / 2 - 3, q.x + dx + q.o.b / 2 + 3, q.y + dy + q.o.h / 2 + 3];
    const kreuzt = (a, b, c, d) => { const w = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return w(a, b, c) !== w(a, b, d) && w(c, d, a) !== w(c, d, b); };
    const trifft = (a, b, k) => { for (let i = 0; i <= 10; i++) { const x = misch(a[0], b[0], i / 10), y = misch(a[1], b[1], i / 10); if (x > k[0] && x < k[2] && y > k[1] && y < k[3]) return true; } return false; };
    const kosten = (q, p) => {
      const k = kasten(q, p), a = [q.x, q.y], e = [q.x + p[0], q.y + p[1]];
      let n = p[2] * .35 + 80 * (Math.max(0, 8 - k[0]) + Math.max(0, k[2] - B + 8) + Math.max(0, 26 - k[1]) + Math.max(0, k[3] - H + 30));
      for (const z of an) {
        n += schnitt(k, [z.x - z.r - 2, z.y - z.r - 2, z.x + z.r + 2, z.f + 2]) * 2;
        if (z === q) continue;
        if (trifft(a, e, [z.x - z.r * .7, z.y - z.r * .7, z.x + z.r * .7, z.y + z.r * .7])) n += 60;
        if (!z.p) continue;
        const zk = kasten(z, z.p), ze = [z.x + z.p[0], z.y + z.p[1]];
        n += schnitt(k, zk) * 4 + (kreuzt(a, e, [z.x, z.y], ze) ? 120 : 0) + (trifft(a, e, zk) ? 150 : 0) + (trifft([z.x, z.y], ze, k) ? 150 : 0);
      }
      return n;
    };
    let gut = Infinity, merke = [];
    for (let v = 0; v < 8; v++) {
      an.forEach((q, i) => { q.p = v ? plaetze[(v * 37 + i * 13) % plaetze.length] : null; });
      for (let i = 0; i < 5; i++) for (const q of an) { let b = Infinity, w; for (const p of plaetze) { const k = kosten(q, p); if (k < b) { b = k; w = p; } } q.p = w; }
      const n = an.reduce((n, q) => n + kosten(q, q.p), 0); if (n < gut) { gut = n; merke = an.map(q => q.p); }
    }
    an.forEach((q, i) => { q.o.fern = merke[i]; });
  }

  function bild(zeit) {
    if (!laeuft) return;
    requestAnimationFrame(bild);
    groesse(); if (!B || !weg.length) return;
    const dt = Math.min(.2, letzte ? (zeit - letzte) / 1000 : .016);
    // Kommt das Gerät nicht mit, wird die Auflösung kleiner statt die Bewegung ruckelig
    if (letzte && gezeichnet) { dauer = misch(dauer, dt, .08); if (dauer > .03 && schaerfe > 1) { schaerfe = Math.max(1, schaerfe * .75); dauer = .016; r.setPixelRatio(schaerfe); r.setSize(B, H, false); } }
    letzte = zeit; gezeichnet = false;
    const k = abschnitt.getBoundingClientRect(), sicht = halt.clientHeight, oben = k.top - parseFloat(getComputedStyle(halt).top), strecke = Math.max(1, k.height - sicht), soll = ruhig ? 1 : oben > 0 ? -klemme(oben / sicht) : klemme(-oben / strecke);
    if (!ausschnitt) einrichten();
    const vorher = p;
    if (p === null) p = soll; else { // folgt dem Scrollen weich und nie schneller, als man zuschauen kann
      const tempo = dt * (p < 0 ? 1.6 : .3), d = soll - p; p = Math.abs(d) < .0004 ? soll : p + klemme(d * (1 - Math.exp(-dt * 7)), -tempo, tempo);
    }
    let bewegt = p !== vorher || unruhig; unruhig = false;

    const n = weg.length - 1, stelle = klemme((p - .2) / .56) * n, i = Math.min(Math.floor(stelle), Math.max(0, n - 1)), u = n ? weich(klemme((stelle - i - .12) / .76)) : 0, a = weg[i], b = weg[Math.min(i + 1, n)];
    // Erst beide Länder ganz, dann nah an die Orte, zum Schluss wieder ganz
    const w = klemme(1 - weich(klemme((p - .03) / .17)) + weich(klemme((p - .8) / .18))), { nah, fern } = ausschnitt, kam = { ziel: ziel.lerpVectors(nah.ziel, fern.ziel, w ** 1.4), weit: nah.weit * (fern.weit / nah.weit) ** w };
    for (const k of ['hoehe', 'dreher', 'mx', 'my']) kam[k] = misch(nah[k], fern[k], w);
    kameraAn(kam);
    pins.forEach(o => {
      // Der Pin fällt schon, während der Ball anfliegt
      const da = o.nr >= 0 && p >= -.1 && stelle >= o.nr - .45, f = klemme(o.fall + (da ? dt / .6 : -dt / .3)), g = misch(o.gross, o.an && o.name === gewaehlt ? 1.2 : 1, 1 - Math.exp(-dt * 12));
      if (f !== o.fall || Math.abs(g - o.gross) > .001) bewegt = true;
      o.fall = f; o.gross = g; o.pin.visible = f > 0; o.ring.visible = o.nr < 0;
      const t = da ? f : f * .5, h = t < .5 ? 1.7 * (1 - (t / .5) ** 2) : .1 * Math.sin(klemme((t - .5) / .3) * Math.PI), d = t >= .5 && t < .72 ? 1 - .16 * Math.sin((t - .5) / .22 * Math.PI) : 1, auf = klemme(f * 5);
      o.pin.position.y = o.ort.y + h; o.pin.scale.set(auf * g / Math.sqrt(d) * mass, auf * g * d * mass, auf * g / Math.sqrt(d) * mass);
      const w = klemme((f - .5) / .5); o.welle.visible = da && w > 0 && w < 1; o.welle.scale.setScalar((1 + w * 1.8) * mass); o.welle.material.opacity = .8 * (1 - w);
    });
    if (!bewegt) return;

    const l = a.wo.distanceTo(b.wo), kugel = .85 * misch(1, mass, .8);
    ball.position.lerpVectors(a.wo, b.wo, u); ball.position.y += RADIUS * kugel + 4 * u * (1 - u) * (.12 + l * .24); ball.scale.setScalar(kugel);
    if (p < 0) { const e = klemme(1 + p), s = klemme((e - .25) / .75); ball.position.y += s < .8 ? 5 * (1 - (s / .8) ** 2) : .4 * Math.sin((s - .8) / .2 * Math.PI); }
    ball.quaternion.copy(u ? dreh(a, b, u) : a.q);
    let zahl = 0; for (const s of striche.stellen) if (s < i + u - .06 / (l || 1)) zahl++; striche.count = zahl;
    r.render(szene, kamera); gezeichnet = true;
    pins.forEach(o => {
      const sicht = o.nr >= 0 ? klemme((o.fall - .45) * 4) : o.platz == null || p < .1 ? 0 : 1 - klemme(w * 4), k = o.knopf.style;
      k.visibility = sicht ? 'visible' : 'hidden'; o.linie.style.opacity = o.fern && sicht ? klemme(w * 1.6 - .6) * sicht : 0; if (!sicht) return;
      const [nx, ny, hx, hy] = namensplatz(o, SEITEN[o.platz ?? 0]), t = o.fern ? weich(klemme((w - .02) / .14)) : 0, x = Math.min(B - o.b / 2 - 6, Math.max(o.b / 2 + 6, misch(nx, hx + (o.fern?.[0] || 0), t))), y = misch(ny, hy + (o.fern?.[1] || 0), t);
      k.opacity = sicht * klemme(Math.abs(2 * t - 1) * 2 - .6); k.transform = `translate(${(x - o.b / 2).toFixed(1)}px,${(y - o.h / 2).toFixed(1)}px)`;
      if (t) for (const [n, v] of [['x1', hx], ['y1', hy], ['x2', x], ['y2', y]]) o.linie.setAttribute(n, v.toFixed(1));
    });
  }

  // Auch der Pin selbst lässt sich antippen, nicht nur der Name
  flaeche.addEventListener('click', e => {
    const k = flaeche.getBoundingClientRect(); let beste = null, nah = 34;
    pins.forEach(o => { if (!o.an || o.fall < 1) return; ecke.copy(o.ort); ecke.y += .35 * mass; const [x, y] = aufBild(ecke), d = Math.hypot(x - e.clientX + k.left, y - e.clientY + k.top); if (d < nah) { nah = d; beste = o; } });
    if (beste) waehlen(beste.name);
  });
  new IntersectionObserver(([e]) => { const an = e.isIntersecting; if (an && !laeuft) { laeuft = true; letzte = 0; unruhig = true; requestAnimationFrame(bild); } laeuft = an; }).observe(flaeche);
  return { zeige };
}
