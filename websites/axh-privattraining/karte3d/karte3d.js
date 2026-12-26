// 3D-Karte: Saarland und Rheinland-Pfalz als Spielfeld. Beim Scrollen wird der Ball von Ort zu Ort
// gepasst, und an jedem Ort fällt ein Pin. Bauen: siehe README. Maße: 100 Kartenpunkte = 1.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Fog, HemisphereLight, DirectionalLight, PCFShadowMap, Group, Mesh, InstancedMesh,
  Shape, ExtrudeGeometry, PlaneGeometry, SphereGeometry, LatheGeometry, CylinderGeometry, RingGeometry, BufferGeometry, Float32BufferAttribute,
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

function schriftzug(text, x, y, breite, oben) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 200;
  const g = c.getContext('2d'); g.font = '150px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(text.toUpperCase(), 512, 104, 1000);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  const m = new Mesh(new PlaneGeometry(breite, breite * 200 / 1024), new MeshBasicMaterial({ map: t, transparent: true, opacity: .5, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x / M, oben + .008, y / M);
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
  const sonne = new DirectionalLight(0xfffaf0, 2.3); sonne.position.set(-1, 9, 5.5); sonne.target.position.set(5, 0, 1.5);
  sonne.castShadow = true; sonne.shadow.mapSize.set(2048, 2048); sonne.shadow.radius = 5; sonne.shadow.bias = -.0006; sonne.shadow.normalBias = .02;
  Object.assign(sonne.shadow.camera, { left: -7, right: 7, top: 7, bottom: -6, near: 1, far: 26 });
  szene.add(sonne, sonne.target);
  const HOCH = { saarland: .12, pfalz: 0 };
  szene.add(land(laender.pfalz, HOCH.pfalz, rasen('#0b7a47', '#086439', .5)), land(laender.saarland, HOCH.saarland, rasen('#10925a', '#0b7f4a', -.45)));
  szene.add(schriftzug('Saarland', 262, 226, 1.75, HOCH.saarland), schriftzug('Rheinland-Pfalz', 690, -40, 2.9, HOCH.pfalz));
  const boden = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: .16 })); boden.rotation.x = -Math.PI / 2; boden.position.y = -.75; boden.receiveShadow = true; szene.add(boden);

  const ball = fussball(); szene.add(ball);
  const form = pinform(), kern = new CylinderGeometry(.06, .06, .312, 24).rotateX(Math.PI / 2 - .7).translate(0, .4, 0), schwarz = new MeshStandardMaterial({ color: 0x0c0f0d, roughness: .6 });
  const pins = orte.map(o => {
    const y = innen(o.x, o.y, laender.saarland) ? HOCH.saarland : HOCH.pfalz, ort = new Vector3(o.x / M, y, o.y / M);
    const pin = new Group(), k = new Mesh(form, new MeshStandardMaterial({ color: LIME, roughness: .35 })); k.castShadow = true;
    pin.add(k, new Mesh(kern, schwarz)); pin.position.copy(ort); pin.visible = false;
    const ring = new Mesh(new RingGeometry(.045, .075, 28), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8 })); ring.rotation.x = -Math.PI / 2; ring.position.copy(ort); ring.position.y += .012;
    szene.add(pin, ring);
    const knopf = document.createElement('button'); knopf.type = 'button'; knopf.append(Object.assign(document.createElement('span'), { textContent: o.name })); knopf.dataset.seite = o.seite; if (o.neben) knopf.className = 'neben'; knopf.onclick = () => waehlen(o.name); namen.append(knopf);
    return { ...o, ort, pin, ring, knopf, fall: 0, gross: 1 };
  });

  let weg = [], striche = null, gewaehlt = '', p = null, letzte = 0, B = 0, H = 0, unruhig = true, laeuft = false;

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
      pins.forEach(o => { o.nr = weg.findIndex(w => w.o === o); });
      weg.forEach((w, i) => { w.wo = w.o.ort.clone().add(new Vector3(.26, 0, .3)); if (i) w.q = dreh(weg[i - 1], w, 1); });
      if (striche) { szene.remove(striche); striche.dispose(); }
      const orteStrich = [], m = new Matrix4(), hoch = new Vector3(0, 1, 0);
      for (let i = 1; i < weg.length; i++) {
        const a = weg[i - 1].wo, b = weg[i].wo, l = a.distanceTo(b), n = Math.max(2, Math.round(l / .15)), q = new Quaternion().setFromAxisAngle(hoch, Math.atan2(a.z - b.z, b.x - a.x));
        for (let j = 0; j < n; j++) { const t = (j + .5) / n, x = misch(a.x, b.x, t), z = misch(a.z, b.z, t); orteStrich.push([i - 1 + t, new Matrix4().compose(new Vector3(x, (innen(x * M, z * M, laender.saarland) ? HOCH.saarland : HOCH.pfalz) + .014, z), q, new Vector3(1, 1, 1))]); }
      }
      striche = new InstancedMesh(new PlaneGeometry(.08, .032).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xffffff }), Math.max(1, orteStrich.length));
      orteStrich.forEach(([, x], i) => striche.setMatrixAt(i, x)); striche.stellen = orteStrich.map(s => s[0]); striche.frustumCulled = false; szene.add(striche);
    }
  }
  function dreh(a, b, t) {
    const d = b.wo.clone().sub(a.wo), l = d.length() || 1;
    return new Quaternion().setFromAxisAngle(new Vector3(d.z, 0, -d.x).normalize(), -l / RADIUS * .55 * t * -1).multiply(a.q);
  }

  function groesse() {
    const b = flaeche.clientWidth, h = flaeche.clientHeight;
    if (!b || (b === B && h === H)) return;
    B = b; H = h; unruhig = true;
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(B, H, false); kamera.aspect = B / H;
  }

  const ziel = new Vector3(), richtung = new Vector3(), punkt = new Vector3();
  function stelleKamera(k) {
    const schmal = innerWidth <= 900, mitte = schmal ? [506, 215] : [470, 236];
    // Ausschnitt, in den die Karte passen soll: rechts neben dem Text, auf dem Handy darunter
    const breit = schmal ? B * .93 : Math.min(B * .66, 1100), platz = schmal ? H * .8 : H * .84;
    const dreiecke = Math.tan(kamera.fov * Math.PI / 360), hoehe = misch(.62, schmal ? 1.05 : .93, k), dreher = misch(.42, 0, k);
    const ganz = Math.max((schmal ? 7.8 : 8.3) / 2 / dreiecke / (breit / H), 5 / 2 / dreiecke / (platz / H)), weit = misch(Math.min(ganz * .42, 5.4), ganz, k);
    ziel.set(misch(weg[0].wo.x, mitte[0] / M, k), misch(.35, 0, k), misch(weg[0].wo.z - .2, mitte[1] / M, k));
    richtung.set(Math.sin(dreher) * Math.cos(hoehe), Math.sin(hoehe), Math.cos(dreher) * Math.cos(hoehe));
    kamera.position.copy(ziel).addScaledVector(richtung, weit); kamera.lookAt(ziel);
    szene.fog.near = weit + 3; szene.fog.far = weit + 12;
    kamera.setViewOffset(B, H, schmal ? 0 : -B * .19, schmal ? -H * .11 : 0, B, H); // rückt die Karte aus der Bildmitte
    kamera.updateMatrixWorld();
  }

  function bild(zeit) {
    if (!laeuft) return;
    requestAnimationFrame(bild);
    groesse(); if (!B || !weg.length) return;
    const dt = Math.min(.05, (zeit - letzte) / 1000 || .016); letzte = zeit;
    const k = abschnitt.getBoundingClientRect(), sicht = halt.clientHeight, oben = k.top - parseFloat(getComputedStyle(halt).top), strecke = Math.max(1, k.height - sicht), soll = ruhig ? 1 : oben > 0 ? -klemme(oben / sicht) : klemme(-oben / strecke);
    const vorher = p; p = p === null ? soll : misch(p, soll, 1 - Math.exp(-dt * 9)); if (Math.abs(p - soll) < .0004) p = soll;
    let bewegt = p !== vorher || unruhig; unruhig = false;

    const n = weg.length - 1, stelle = klemme(p / .84) * n, i = Math.min(Math.floor(stelle), Math.max(0, n - 1)), u = n ? weich(klemme((stelle - i - .16) / .8)) : 0, a = weg[i], b = weg[Math.min(i + 1, n)];
    pins.forEach(o => {
      const da = o.nr >= 0 && p >= -.12 && stelle >= o.nr - .04, f = klemme(o.fall + (da ? dt / .75 : -dt / .3)), g = misch(o.gross, o.an && o.name === gewaehlt ? 1.4 : 1, 1 - Math.exp(-dt * 12));
      if (f !== o.fall || Math.abs(g - o.gross) > .001) bewegt = true;
      o.fall = f; o.gross = g; o.pin.visible = f > 0; o.ring.visible = o.nr < 0;
      // fallen, kurz abfedern, stehen
      const t = da ? f : f * .5, h = t < .5 ? 2.6 * (1 - (t / .5) ** 2) : .22 * Math.sin(klemme((t - .5) / .32) * Math.PI), d = t >= .5 && t < .72 ? 1 - .18 * Math.sin((t - .5) / .22 * Math.PI) : 1;
      o.pin.position.y = o.ort.y + h; o.pin.scale.set(g / Math.sqrt(d), g * d, g / Math.sqrt(d));
    });
    if (!bewegt) return;

    const l = a.wo.distanceTo(b.wo);
    ball.position.lerpVectors(a.wo, b.wo, u); ball.scale.setScalar(misch(1, .72, weich(klemme(p / .7)))); ball.position.y += RADIUS * ball.scale.x + 4 * u * (1 - u) * (.35 + l * .32);
    if (p < 0) { const e = klemme(1 + p), s = klemme((e - .25) / .75); ball.position.y += s < .8 ? 4.2 * (1 - (s / .8) ** 2) : .3 * Math.sin((s - .8) / .2 * Math.PI); }
    ball.quaternion.copy(u ? dreh(a, b, u) : a.q);
    let zahl = 0; for (const s of striche.stellen) if (s < i + u - .1 / (l || 1)) zahl++; striche.count = zahl;

    const nah = weich(klemme(p / .7)); stelleKamera(nah); r.render(szene, kamera);
    pins.forEach(o => {
      punkt.copy(o.ort); punkt.y += o.seite === 'o' ? .58 * o.gross : .02; punkt.project(kamera);
      const sicht = o.nr >= 0 ? klemme((o.fall - .5) * 4) : nah > .9 ? 1 : 0;
      o.knopf.style.transform = `translate(${((punkt.x + 1) / 2 * B).toFixed(1)}px,${((1 - punkt.y) / 2 * H).toFixed(1)}px)`; o.knopf.style.opacity = sicht; o.knopf.style.visibility = sicht ? 'visible' : 'hidden';
    });
  }

  // Auch der Pin selbst lässt sich antippen, nicht nur der Name
  flaeche.addEventListener('click', e => {
    const k = flaeche.getBoundingClientRect(); let beste = null, nah = 34;
    pins.forEach(o => { if (!o.an || o.fall < 1) return; punkt.copy(o.ort); punkt.y += .32; punkt.project(kamera); const d = Math.hypot((punkt.x + 1) / 2 * B - e.clientX + k.left, (1 - punkt.y) / 2 * H - e.clientY + k.top); if (d < nah) { nah = d; beste = o; } });
    if (beste) waehlen(beste.name);
  });
  new IntersectionObserver(([e]) => { const an = e.isIntersecting; if (an && !laeuft) { laeuft = true; letzte = 0; unruhig = true; requestAnimationFrame(bild); } laeuft = an; }).observe(flaeche);
  return { zeige };
}
