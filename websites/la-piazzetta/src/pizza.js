import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import D from './pizza.json';
import bild from './pizza.webp';

const G = 3, ZWEI = Math.PI * 2; // Radius der Pizza in der Szene
const glatt = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const relief = Uint8Array.from(atob(D.relief), c => c.charCodeAt(0));
const rel = (px, py) => {
  const u = Math.min(D.n - 1.01, Math.max(0, px / D.w * D.n - .5)), v = Math.min(D.n - 1.01, Math.max(0, py / D.h * D.n - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, h = (x, y) => relief[y * D.n + x];
  return ((h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b) / 255;
};
const rand = w => { const e = ((w / ZWEI) % 1 + 1) % 1 * D.um.length, i = e | 0, n = D.um.length; return D.um[i] * (1 - e + i) + D.um[(i + 1) % n] * (e - i); };

// Ein Punkt der Oberfläche: Winkel und Abstand vom Schnittpunkt, r = 1 ist der Rand
function punkt(w, r) {
  const o = rand(w), px = D.m[0] + Math.cos(w) * o * r, py = D.m[1] + Math.sin(w) * o * r, e = (1 - r) * o / D.radius;
  const kruste = e < .07 ? .135 * Math.sqrt(Math.max(0, 1 - ((e - .07) / .07) ** 2)) : .05 + .085 * (1 - glatt(.07, .17, e));
  const y = kruste + (rel(px, py) - .4) * .085 * glatt(.03, .16, e);
  // Am steilen Rand das Foto entlang der Wölbung verteilen, sonst zieht es Streifen
  const f = e < .07 ? .012 + .058 * Math.acos(Math.min(1, 1 - e / .07)) / (Math.PI / 2) : e, q = 1 - f * D.radius / o;
  return [(px - D.mitte[0]) / D.radius * G, Math.max(0, y) * G, (py - D.mitte[1]) / D.radius * G, (D.m[0] + Math.cos(w) * o * q) / D.w, 1 - (D.m[1] + Math.sin(w) * o * q) / D.h, e];
}

function stueck(w0, w1, fein) {
  const S = Math.max(8, Math.round((w1 - w0) * (fein ? 46 : 30))), R = fein ? 84 : 56;
  const P = [], T = [], C = [], I = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) {
    const r = 1 - (1 - j / R) ** 1.35, [x, y, z, u, v, e] = punkt(w0 + (w1 - w0) * i / S, r);
    P.push(x, y, z); T.push(u, v); const d = .55 + .45 * glatt(-.01, .035, e); C.push(d, d * (.9 + .1 * d), d * (.8 + .2 * d));
    if (i < S && j < R) { const q = j * (S + 1) + i; I.push(q, q + 1, q + S + 1, q + 1, q + S + 2, q + S + 1); }
  }
  const oben = new THREE.BufferGeometry();
  oben.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); oben.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); oben.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  oben.setIndex(I); oben.computeVertexNormals();
  // Schnittflächen: oben Belag, in der Mitte Teig, unten gebacken
  const Q = [], F = [], K = [], farben = [['#8a3a1c', 0], ['#d98f45', .16], ['#f0d9a6', .34], ['#efd6a0', .8], ['#a8713a', 1]].map(([c, t]) => [new THREE.Color(c), t]);
  for (const w of [w0, w1]) { const o = Q.length / 3; for (let j = 0; j <= R; j++) { const [x, y, z] = punkt(w, 1 - (1 - j / R) ** 1.35); farben.forEach(([c, t], k) => { Q.push(x, y * (1 - t), z); F.push(c.r, c.g, c.b); if (j < R && k < 4) { const q = o + j * 5 + k; K.push(q, q + 5, q + 1, q + 1, q + 5, q + 6); } }); } }
  const seite = new THREE.BufferGeometry();
  seite.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); seite.setAttribute('color', new THREE.Float32BufferAttribute(F, 3)); seite.setIndex(K); seite.computeVertexNormals();
  return [oben, seite];
}

window.pizza3d = (canvas, { ruhig, klein, bereit, weg }) => {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  let dichte = Math.min(devicePixelRatio, klein ? 1.75 : 2); R.setPixelRatio(dichte);
  R.toneMapping = THREE.NeutralToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  const szene = new THREE.Scene(), pm = new THREE.PMREMGenerator(R);
  szene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; szene.environmentIntensity = .5;
  const kam = new THREE.PerspectiveCamera(28, 1, 4, 60);
  const licht = new THREE.DirectionalLight('#fff0dc', 2.5); licht.position.set(-6, 8, -3); licht.castShadow = true;
  licht.shadow.mapSize.setScalar(klein ? 1024 : 2048); Object.assign(licht.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 24 });
  licht.shadow.bias = -.001; licht.shadow.normalBias = .03; licht.shadow.radius = 5; szene.add(licht);
  const alles = new THREE.Group(); szene.add(alles);
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: '#1d0507', opacity: .5 })); boden.rotation.x = -Math.PI / 2; boden.position.y = -.34; boden.receiveShadow = true; szene.add(boden);
  const profil = [[0, 0], [3.02, 0], [3.1, .015], [3.2, .07], [3.42, .15], [3.47, .13], [3.4, .06], [3, -.12], [2.4, -.32], [0, -.32]].reverse().map(([x, y]) => new THREE.Vector2(x, y));
  const teller = new THREE.Mesh(new THREE.LatheGeometry(profil, 128), new THREE.MeshPhysicalMaterial({ color: '#f4f4f2', roughness: .2, clearcoat: .6, clearcoatRoughness: .15, side: THREE.DoubleSide }));
  teller.castShadow = teller.receiveShadow = true; alles.add(teller);

  const foto = new THREE.Texture(); foto.colorSpace = THREE.SRGBColorSpace; foto.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy());
  const belag = new THREE.MeshPhysicalMaterial({ map: foto, vertexColors: true, roughness: .55, clearcoat: .12, clearcoatRoughness: .45, envMapIntensity: .8 });
  const teig = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide });
  const s = D.schnitte, stuecke = s.map((a, i) => {
    const b = i + 1 < s.length ? s[i + 1] : s[0] + ZWEI, g = new THREE.Group(), m = (a + b) / 2, [oben, seite] = stueck(a, b, !klein);
    for (const [geo, mat] of [[oben, belag], [seite, teig]]) { const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; o.userData.i = i; g.add(o); }
    g.visible = false; alles.add(g);
    return { g, r: [Math.cos(m), Math.sin(m)], da: false, hoch: 0, v: 0, warte: 0, fort: 0, hebt: 0 };
  });

  let W = 0, H = 0, blick = 0, zielBlick = 0, dreh = -.35, schwung = 0, neig = [0, 0], zielNeig = [0, 0], zeigt = -1, haelt = false, raf = 0, zuletzt = 0, sichtbar = false, fertig = false, gestartet = false;
  const strahl = new THREE.Raycaster();
  const legen = () => stuecke.forEach((t, i) => Object.assign(t, { da: true, fort: 0, hebt: 0, v: 0, hoch: ruhig ? 0 : 5, warte: ruhig ? 0 : i * .09 }));
  function schritt(dt) {
    let lebt = false; const nah = (a, b, k) => { const n = a + (b - a) * (1 - Math.exp(-dt * k)); if (Math.abs(n - b) > .0008) { lebt = true; return n; } return b; };
    blick = ruhig ? zielBlick : nah(blick, zielBlick, 6);
    neig = neig.map((v, i) => nah(v, zielNeig[i], 5));
    if (!haelt && schwung) { dreh += schwung * dt; schwung *= Math.exp(-dt * 2.6); if (Math.abs(schwung) < .02) schwung = 0; lebt = true; }
    stuecke.forEach((t, i) => {
      if (t.da) {
        if (t.warte > 0) { t.warte -= dt; lebt = true; }
        else if (t.hoch > 0 || t.v) { t.v -= 30 * dt; t.hoch += t.v * dt; if (t.hoch <= 0) { t.hoch = 0; t.v = t.v < -2 ? -t.v * .16 : 0; } lebt = true; }
        t.hebt = nah(t.hebt, zeigt === i && t.hoch === 0 ? 1 : 0, 12);
      } else if (t.fort < 1) { t.fort = Math.min(1, t.fort + (ruhig ? 1 : dt * 1.7)); lebt = true; }
      const f = t.fort * t.fort * (3 - 2 * t.fort), aus = .008 + t.hebt * .16 + f * 2.6;
      t.g.visible = t.da ? t.warte <= 0 : t.fort > 0 && t.fort < 1;
      t.g.position.set(t.r[0] * aus, .012 + t.hoch + t.hebt * .16 + f * 3.4, t.r[1] * aus); t.g.scale.setScalar(1 - glatt(.55, 1, t.fort) * .999);
    });
    alles.rotation.y = dreh + blick * .9;
    return lebt;
  }
  function zeichnen() {
    if (!W) return;
    const p = .95 - blick * .5 + neig[1] * .12, a = neig[0] * .16, d = 14.7 * Math.max(1, 1.08 / (W / H));
    kam.aspect = W / H; kam.position.set(Math.sin(a) * Math.sin(p) * d, Math.cos(p) * d, Math.cos(a) * Math.sin(p) * d); kam.lookAt(0, .1, 0); kam.updateProjectionMatrix();
    R.render(szene, kam);
  }
  // Gezeichnet wird nur, solange sich etwas bewegt
  let lahm = 0, zahl = 0;
  const lauf = n => {
    raf = 0; const ms = zuletzt ? n - zuletzt : 16, lebt = schritt(Math.min(.04, ms / 1000)); zuletzt = n; zeichnen();
    if (ms < 250 && ++zahl && ms > 24) lahm++;
    if (zahl > 40) { if (lahm > 24 && dichte > 1) { dichte = Math.max(1, dichte * .8); R.setPixelRatio(dichte); R.setSize(W, H, false); zeichnen(); } zahl = lahm = 0; }
    if (lebt || haelt) weiter(); else zuletzt = 0;
  };
  const weiter = () => { if (!raf && sichtbar && fertig && !document.hidden) raf = requestAnimationFrame(lauf); };
  document.addEventListener('visibilitychange', () => { zuletzt = 0; weiter(); });

  const treffer = (x, y) => {
    const k = canvas.getBoundingClientRect(); strahl.setFromCamera(new THREE.Vector2((x - k.left) / k.width * 2 - 1, 1 - (y - k.top) / k.height * 2), kam);
    const h = strahl.intersectObjects(stuecke.filter(t => t.da && !t.hoch && t.warte <= 0).map(t => t.g), true)[0]; return h ? h.object.userData.i : -1;
  };
  const rest = () => stuecke.filter(t => t.da).length;
  const nimm = i => { const t = stuecke[i]; if (!t || !t.da || !gestartet) return; t.da = false; t.fort = .001; zeigt = -1; weg(rest()); weiter(); };
  let start = null, x0 = 0, t0 = 0;
  canvas.addEventListener('pointerdown', e => { if (e.button) return; start = [e.clientX, e.clientY]; x0 = e.clientX; t0 = e.timeStamp; });
  addEventListener('pointermove', e => {
    if (start && (haelt || Math.abs(e.clientX - start[0]) > 6)) {
      if (!haelt) { haelt = true; zeigt = -1; canvas.classList.add('dreht'); }
      const d = (e.clientX - x0) * .009, zeit = Math.max(8, e.timeStamp - t0) / 1000; dreh += d; schwung = ruhig ? 0 : Math.max(-6, Math.min(6, d / zeit)); x0 = e.clientX; t0 = e.timeStamp; weiter();
    }
  });
  addEventListener('pointerup', e => {
    if (start && !haelt && e.target === canvas && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 8) nimm(treffer(e.clientX, e.clientY));
    if (haelt && e.timeStamp - t0 > 90) schwung = 0; los();
  });
  const los = () => { start = null; haelt = false; canvas.classList.remove('dreht'); };
  addEventListener('pointercancel', los); addEventListener('blur', los);
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || haelt) return; const k = canvas.getBoundingClientRect();
    if (!ruhig) zielNeig = [(e.clientX - k.left) / k.width * 2 - 1, (e.clientY - k.top) / k.height * 2 - 1];
    zeigt = treffer(e.clientX, e.clientY); canvas.classList.toggle('trifft', zeigt >= 0); weiter();
  });
  canvas.addEventListener('pointerleave', () => { zielNeig = [0, 0]; zeigt = -1; weiter(); });

  const groesse = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (w === W && h === H)) return; W = w; H = h; R.setSize(w, h, false); if (fertig) zeichnen(); };
  new ResizeObserver(groesse).observe(canvas);
  const rollen = () => { const k = canvas.getBoundingClientRect(); zielBlick = Math.min(1, Math.max(0, 1 - (k.top + k.height / 2) / innerHeight)); weiter(); };
  addEventListener('scroll', rollen, { passive: true });
  new IntersectionObserver(([e]) => { sichtbar = e.isIntersecting; if (e.intersectionRatio > .3 && !gestartet) { gestartet = true; legen(); } zuletzt = 0; weiter(); }, { threshold: [0, .31] }).observe(canvas);
  const i = new Image();
  i.onload = () => { foto.image = i; foto.needsUpdate = true; fertig = true; groesse(); rollen(); schritt(0); zeichnen(); bereit(); weiter(); };
  i.src = bild;
  return { nimm: () => nimm(stuecke.findIndex(t => t.da)), neu: () => { legen(); weg(rest()); weiter(); }, rest };
};
