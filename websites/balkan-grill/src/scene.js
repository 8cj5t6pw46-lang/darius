import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as scans from 'scans';

// Seeded random, so the plate looks the same on every visit
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rr = (a, b) => a + (b - a) * rnd();
const C = (h) => new THREE.Color(h);
const hash = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
const vnoise = (x, y, z) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (v) => v * v * (3 - 2 * v), u = f(x - X), v = f(y - Y), w = f(z - Z), m = (a, b, k) => a + (b - a) * k;
  const h = (a, b, c) => hash(X + a, Y + b, Z + c);
  return m(m(m(h(0, 0, 0), h(1, 0, 0), u), m(h(0, 1, 0), h(1, 1, 0), u), v), m(m(h(0, 0, 1), h(1, 0, 1), u), m(h(0, 1, 1), h(1, 1, 1), u), v), w) * 2 - 1;
};
const wob = (x, y, z) => vnoise(x * 4, y * 4, z * 4) * .5 + vnoise(x * 10, y * 10, z * 10) * .4 + vnoise(x * 24, y * 24, z * 24) * .35;
const smooth = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

function meat(geo, amp, mark) {
  const p = geo.attributes.position, n = geo.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const lo = C('#43190c'), hi = C('#8c4524'), burnt = C('#120604'), o = rr(0, 50), uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = wob(x + o, y, z);
    c.copy(lo).lerp(hi, .5 + w * .6);
    c.lerp(burnt, mark(x, y, z) * (.7 + w * .3));
    col.set([c.r, c.g, c.b], i * 3);
    const f = w * amp;
    uv.setXY(i, (x + y) * .55, (z + y * .5) * .55);
    p.setXYZ(i, x + n.getX(i) * f, y + n.getY(i) * f, z + n.getZ(i) * f);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// Light block with chamfered top edges: 18 triangles instead of over 100
function block(w, h, c) {
  const a = w / 2, b = a - c, t = h / 2, k = t - c, v = [];
  const quad = (p, q, r, s) => v.push(...p, ...q, ...r, ...p, ...r, ...s);
  quad([-b, t, b], [b, t, b], [b, t, -b], [-b, t, -b]);
  for (let i = 0; i < 4; i++) {
    const cs = [1, 0, -1, 0][i], sn = [0, 1, 0, -1][i], R = (x, y, z) => [x * cs + z * sn, y, -x * sn + z * cs];
    quad(R(-a, k, a), R(a, k, a), R(b, t, b), R(-b, t, b));
    quad(R(-a, -t, a), R(a, -t, a), R(a, k, a), R(-a, k, a));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
}

export function createScene(canvas, { small, still }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, small ? 1.75 : 2);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .5;
  const cam = new THREE.PerspectiveCamera(30, 1, 6, 70);
  const key = new THREE.DirectionalLight('#fff0d8', 3);
  key.position.set(-5, 10, 4); key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 26 });
  key.shadow.bias = -.002; key.shadow.normalBias = .05; key.shadow.radius = 4;
  scene.add(key);
  const root = new THREE.Group(); scene.add(root);

  const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent && parent.add(o); return o; };
  const std = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .6, ...o });

  /* Kilim: one block per knot */
  const NX = 52, NZ = 40, S = .25, N = NX * NZ;
  const wool = { i: C('#1b2a63'), w: C('#f3f1ea'), y: C('#eda921'), r: C('#c4231d'), g: C('#2f7d5b') };
  const knot = (a, b) => {
    const x = Math.min(a, NX - 1 - a), z = Math.min(b, NZ - 1 - b), e = Math.min(x, z);
    if (e < 1) return 'w';
    if (e < 4) { const t = ((x < z ? b : a) + 100) % 6; return Math.abs(t - 2.5) < e - .4 ? 'r' : 'y'; }
    if (e < 5) return 'w';
    const cx = Math.abs(((a - 5) % 21) - 10), cz = Math.abs(b - 19.5) - .5, d = Math.floor(cx * 1.15) + cz;
    if (d < 2) return 'y'; if (d < 4) return 'r'; if (d < 5) return 'w'; if (d < 8) return 'g'; if (d < 9) return 'y';
    if (d < 12) return 'r'; if (d < 13) return 'w';
    return (d % 6 < 1 && (a + b) % 2) ? 'y' : 'i';
  };
  const rug = new THREE.InstancedMesh(block(S * .95, .34, .03), new THREE.MeshStandardMaterial({ roughness: .92 }), N);
  rug.castShadow = rug.receiveShadow = true; rug.frustumCulled = false;
  const v0 = new THREE.Vector3(0, 0, 0), tiles = [], m4 = new THREE.Matrix4();
  const bowls = { ajvar: [-4.75, 1.75], kraut: [-4.7, -1.75], sopska: [4.85, -1.2] };
  for (let b = 0; b < NZ; b++) for (let a = 0; a < NX; a++) {
    const i = b * NX + a, x = (a - NX / 2 + .5) * S, z = (b - NZ / 2 + .5) * S;
    let free = smooth(3.9, 5.2, Math.hypot(x / 1.12, z));
    for (const [bx, bz] of Object.values(bowls)) free *= smooth(1.25, 2.1, Math.hypot(x - bx, z - bz));
    tiles.push({ x, z, free, delay: Math.hypot(x, z) * .11 + rnd() * .25 });
    m4.makeTranslation(x, -.17, z);
    if (Math.hypot(x / 1.14, z + .2) < 2.98) m4.scale(v0); // hidden by the plate, would shimmer through
    rug.setMatrixAt(i, m4);
    const c = wool[knot(a, b)].clone(); c.multiplyScalar(rr(.86, 1.08)); rug.setColorAt(i, c);
  }
  root.add(rug);
  const fringe = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.035, .5, 3, 6), new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 1 }), 80);
  const q = new THREE.Quaternion(), eu = new THREE.Euler(), v1 = new THREE.Vector3(), v3 = new THREE.Vector3(1, 1, 1);
  const place = (inst, i, x, y, z, a = 0, b = 0, c = 0, s = 1) => { q.setFromEuler(eu.set(a, b, c)); inst.setMatrixAt(i, m4.compose(v1.set(x, y, z), q, v3.setScalar(s))); };
  for (let i = 0; i < 80; i++) { const s = i < 40 ? -1 : 1; place(fringe, i, s * (NX * S / 2 + .24), -.2, ((i % 40) - 19.5) * S, 0, rr(-.25, .25), Math.PI / 2); }
  fringe.castShadow = true; root.add(fringe);
  const ground = mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: '#4a0503', opacity: .42 }), root, 0, -1.1, 0);
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false;

  /* Plate */
  const table = new THREE.Group(); table.position.y = .11; root.add(table);
  const lathe = (pts, seg = 96) => new THREE.LatheGeometry([...pts].reverse().map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const china = std('#fbfbf8', { roughness: .16, clearcoat: .7, clearcoatRoughness: .12, side: THREE.DoubleSide });
  const plate = mesh(lathe([[0, .05], [2.3, .05], [2.45, .07], [2.62, .16], [2.9, .25], [3.32, .33], [3.38, .31], [3.34, .24], [2.9, .08], [2.4, -.1], [0, -.1]]), china, table);
  plate.scale.set(1.14, 1, 1);
  const line = (r, y, t, c) => { const o = mesh(new THREE.TorusGeometry(r, t, 6, 128), std(c, { roughness: .25, clearcoat: .6 }), table, 0, y); o.rotation.x = Math.PI / 2; o.scale.set(1.14, 1, .35); o.castShadow = false; };
  line(3.2, .315, .035, '#1b2a63'); line(3.06, .287, .014, '#1b2a63');

  const items = {}, add = (name, parts, hot) => { items[name] = { hot, on: false, parts: parts.map((o, i) => ({ o, y0: o.position.y, y: 7, v: 0, s: 0, wait: i * .06 })) }; parts.forEach(o => { o.visible = false; table.add(o); }); };
  const fat = { vertexColors: true, roughness: .48, clearcoat: .55, clearcoatRoughness: .35 };
  const bumpy = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#888'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 900; i++) { const k = rnd() * 255 | 0; g.fillStyle = `rgba(${k},${k},${k},.5)`; g.beginPath(); g.arc(rnd() * 128, rnd() * 128, rr(1, 4), 0, 7); g.fill(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 3); return t; })();
  const meatMat = new THREE.MeshPhysicalMaterial({ ...fat, color: '#fff', bumpMap: bumpy, bumpScale: 3 });

  // Ćevapčići
  { const parts = [];
    [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [.5, 1], [1.5, 1], [2.5, 1], [3.5, 1], [1.5, 2]].forEach(([k, l]) => {
      const g = meat(new THREE.CapsuleGeometry(.215, .95, 7, 20, 34), .022, (x, y) => smooth(.8, .97, Math.sin(y * 21 + k)));
      const o = mesh(g, meatMat, null, -1.05 + k * .45 + rr(-.02, .02), .27 + l * .36, 1.18 + rr(-.07, .07));
      o.rotation.set(Math.PI / 2, 0, rr(-.09, .09)); o.rotation.order = 'YXZ'; o.rotation.y = rr(-.09, .09); parts.push(o);
    }); add('cevapcici', parts, true); }
  // Pljeskavica
  { const g = meat(new THREE.SphereGeometry(1.08, 72, 40), .04, (x, y, z) => smooth(.72, .93, Math.sin((x + z * .5) * 11)));
    g.scale(1, .23, .95); g.computeVertexNormals(); const o = mesh(g, meatMat, null, -1.3, .32, -.72); o.rotation.set(.05, .3, -.05); add('pljeskavica', [o], true); }
  // Pommes
  { const n = 46, o = new THREE.InstancedMesh(new RoundedBoxGeometry(.15, .15, 1.05, 2, .035), std('#ffffff', { roughness: .55, clearcoat: .15 }), n);
    for (let i = 0; i < n; i++) { const l = i / n, r = (1 - l * .75) * .62; place(o, i, rr(-r, r), .1 + l * .82, rr(-r, r) * .7, rr(-.3, .3), rr(0, 3.14), rr(-.3, .3), rr(.75, 1.05)); o.setColorAt(i, C('#f0b63a').lerp(C('#d98a1e'), rnd() * .8)); }
    o.castShadow = o.receiveShadow = true; o.position.set(.85, .06, -1.25); add('pommes', [o], true); }
  // Đuveč-Reis
  { const gr = new THREE.Group(), n = small ? 520 : 800, o = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.034, .09, 2, 5), std('#ffffff', { roughness: .45, clearcoat: .3 }), n);
    const h = (r) => .72 * Math.sqrt(Math.max(0, 1 - r * r));
    for (let i = 0; i < n; i++) { const r = Math.sqrt(rnd()) * .99, t = rr(0, 6.283); place(o, i, Math.cos(t) * r * .92, h(r) + rr(-.02, .03), Math.sin(t) * r * .92, rr(0, 3), rr(0, 3), rr(0, 3)); o.setColorAt(i, C('#ee7a26').lerp(C('#f7b35a'), rnd())); }
    o.castShadow = o.receiveShadow = true; gr.add(o);
    const base = mesh(new THREE.SphereGeometry(.9, 40, 20, 0, 6.29, 0, 1.57), std('#dd6a1c'), gr); base.scale.y = .78;
    for (let i = 0; i < 26; i++) { const r = Math.sqrt(rnd()) * .85, t = rr(0, 6.28), pea = i % 2; const p = mesh(pea ? new THREE.SphereGeometry(.065, 14, 10) : new RoundedBoxGeometry(.13, .06, .1, 1, .02), std(pea ? '#5c9b2f' : '#c4231d', { roughness: .3, clearcoat: .4 }), gr, Math.cos(t) * r * .92, h(r) + .04, Math.sin(t) * r * .92); p.rotation.set(rr(-.5, .5), rr(0, 3), rr(-.5, .5)); }
    gr.position.set(2, .06, .45); add('reis', [gr], true); }
  // Zwiebeln
  { const parts = []; const mt = std('#fdf8f6', { roughness: .22, clearcoat: .6, transmission: 0 });
    for (let i = 0; i < 10; i++) { const o = mesh(new THREE.TorusGeometry(rr(.17, .33), .042, 8, 40), mt, null, -1.95 + rr(-.32, .32), .15 + i * .035, .72 + rr(-.38, .38)); o.rotation.set(Math.PI / 2 + rr(-.3, .3), rr(-.3, .3), 0); o.scale.z = 1.5; parts.push(o); } add('zwiebeln', parts); }
  // Bowls
  const bowlGeo = lathe([[0, .06], [.5, .06], [.8, .22], [1, .55], [1.06, .56], [1.03, .48], [.84, .14], [.55, 0], [0, 0]], 64);
  const bowl = (name, col) => { const g = new THREE.Group(); mesh(bowlGeo, std(col, { roughness: .2, clearcoat: .7, side: THREE.DoubleSide }), g); g.position.set(bowls[name][0], 0, bowls[name][1]); return g; };
  { const g = bowl('ajvar', '#fbfbf8'), s = new THREE.CircleGeometry(.93, 64); const disc = new THREE.RingGeometry(.001, .93, 48, 20), p = disc.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x); p.setZ(i, (Math.sin(r * 15 - a * 1) * .045 + wob(x * 2, y * 2, 1) * .02) * smooth(.95, .7, r) + .06 * (1 - r)); } disc.computeVertexNormals(); s.dispose();
    const o = mesh(disc, std('#d3330f', { roughness: .3, clearcoat: .55, bumpMap: bumpy, bumpScale: 1.4 }), g, 0, .47); o.rotation.x = -Math.PI / 2; add('ajvar', [g]); }
  { const g = bowl('kraut', '#fbfbf8'), n = 260, o = new THREE.InstancedMesh(new THREE.TorusGeometry(.3, .022, 4, 9, 1.9), std('#ffffff', { roughness: .35, clearcoat: .4 }), n);
    for (let i = 0; i < n; i++) { const r = Math.sqrt(rnd()) * .68, t = rr(0, 6.28); place(o, i, Math.cos(t) * r, .4 + (1 - r) * .32 + rr(-.05, .05), Math.sin(t) * r, Math.PI / 2 + rr(-.6, .6), rr(-.5, .5), rr(0, 6.28), rr(.6, 1)); o.setColorAt(i, i % 11 ? C('#eff0cf').lerp(C('#cfdc98'), rnd()) : C('#ee8a2c')); }
    o.castShadow = o.receiveShadow = true; g.add(o); add('kraut', [g]); }
  { const g = bowl('sopska', '#1b2a63'); g.scale.setScalar(1.2);
    const tom = std('#d6281b', { roughness: .2, clearcoat: .8 }), rim = std('#2f6b2c', { roughness: .4 }), cut = std('#d9e8a8', { roughness: .3, clearcoat: .5 }), feta = std('#ffffff', { roughness: .85 });
    for (let i = 0; i < 30; i++) { const r = Math.sqrt(rnd()) * .7, t = rr(0, 6.28), y = .42 + (1 - r) * .26; let o; if (i % 2) o = mesh(new THREE.SphereGeometry(.21, 20, 12, 0, 3.14), tom, g); else o = mesh(new THREE.CylinderGeometry(.19, .19, .06, 28), [rim, cut, cut], g); o.position.set(Math.cos(t) * r, y, Math.sin(t) * r); o.rotation.set(rr(-.7, .7), rr(0, 6), rr(-.7, .7)); }
    const f = new THREE.InstancedMesh(new THREE.BoxGeometry(.075, .075, .15), feta, 95); for (let i = 0; i < 95; i++) { const r = Math.pow(rnd(), .7) * .5, t = rr(0, 6.28); place(f, i, Math.cos(t) * r, .72 + (1 - r / .58) * .3 + rr(-.05, .03), Math.sin(t) * r, rr(0, 3), rr(0, 3), rr(0, 3)); } f.castShadow = f.receiveShadow = true; g.add(f); add('sopska', [g]); }

  /* Real scans replace the drawn food: [x, y, z, width] on the plate */
  const spots = { cevapcici: [-.15, .06, 1.18, 2.3], pljeskavica: [-1.3, .06, -.72, 2.2], reis: [2, .06, .45, 1.8], pommes: [.85, .06, -1.25, 1.6], zwiebeln: [-1.95, .06, .72, 1], ajvar: [...bowls.ajvar, 2.12], kraut: [...bowls.kraut, 2.12], sopska: [...bowls.sopska, 2.5] };
  const fitted = async (name, [x, y, z, w]) => {
    const inner = await scans.load(name), box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = w / Math.max(size.x, size.z), g = new THREE.Group();
    inner.position.sub(new THREE.Vector3(mid.x, box.min.y, mid.z)); g.add(inner); g.scale.setScalar(k); g.position.set(x, y, z);
    g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    return g;
  };
  let whole = null;
  const drawn = table.children.slice(0, 3);
  for (const name of scans.names) (async () => {
    if (name === 'teller') { whole = await fitted(name, [0, -.1, 0, 7.6]); table.add(whole); }
    else {
      const p = spots[name], g = await fitted(name, p.length === 3 ? [p[0], 0, p[1], p[2]] : p), it = items[name];
      it.parts.forEach((q) => table.remove(q.o));
      it.parts = [{ o: g, y0: g.position.y, y: 7, v: 0, s: 0, w: 0, wait: 0 }]; g.visible = false; table.add(g);
    }
    if (still) { step(0); draw(); }
  })().catch((e) => console.error('Scan could not be shown:', name, e));

  /* Steam */
  const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), a = g.createRadialGradient(32, 32, 0, 32, 32, 32); a.addColorStop(0, 'rgba(255,255,255,.8)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const puffs = still ? [] : Array.from({ length: 9 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })); s.userData = { o: i / 9, x: rr(-1.6, 1.6), z: rr(-1, 1.2) }; root.add(s); return s; });

  /* Camera: view 0 = opening, view 1 = build a plate */
  const views = small
    ? [{ d: 25.5, p: .8, a: -.42, x: 0, y: .22 }, { d: 21.8, p: .62, a: .12, x: 0, y: -.245 }]
    : [{ d: 25, p: .86, a: -.3, x: .23, y: .0 }, { d: 26, p: .6, a: .08, x: -.245, y: 0 }];
  let W = 1, H = 1, view = 0, want = 0, power = 0, goal = 0, spin = 0, held = false, t = 0, introDone = still;
  const hit = new THREE.Vector3(99, 0, 99), hitT = new THREE.Vector3(99, 0, 99), ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const waves = [];

  function camera() {
    // short phones and narrow windows need more room for the text
    const short = small && H < 570, mid = !small && W < 1150;
    const k = view * view * (3 - 2 * view), L = (n) => views[0][n] + (views[1][n] - views[0][n]) * k;
    const fit = small ? Math.max(1, .52 / (W / H)) : Math.max(1, 1.6 / (W / H)), d = L('d') * fit * (mid ? 1.08 : 1), p = L('p'), a = L('a');
    cam.aspect = W / H;
    cam.position.set(Math.sin(a) * Math.sin(p) * d, Math.cos(p) * d, Math.cos(a) * Math.sin(p) * d);
    cam.lookAt(0, .1, 0);
    cam.setViewOffset(W, H, -(L('x') + (mid ? -.03 * k + .015 * (1 - k) : 0)) * W, -(L('y') + (short ? .07 * (1 - k) - .02 * k : 0)) * H, W, H);
  }
  function step(dt) {
    t += dt;
    view = still ? want : view + (want - view) * (1 - Math.exp(-dt * 7));
    if (!held) spin *= Math.exp(-dt * 2.2); root.rotation.y = Math.tanh(spin) * .55;
    hit.lerp(hitT, 1 - Math.exp(-dt * 9)); power += (goal - power) * (1 - Math.exp(-dt * 5));
    const arr = rug.instanceMatrix.array;
    let settled = true;
    for (let i = 0; i < N; i++) {
      const c = tiles[i]; let y = -.17;
      if (!still) {
        const d = Math.hypot(c.x - hit.x, c.z - hit.z);
        y += c.free * (Math.sin(c.x * .9 + t * 1.1) * Math.cos(c.z * .8 - t * .8) * .05 + power * .5 * Math.exp(-d * d * .6));
        for (const w of waves) { const e = Math.hypot(c.x - w.x, c.z - w.z) - w.t * 7; y += c.free * .4 * Math.exp(-e * e * 1.6) * Math.max(0, 1 - w.t / 1.5); }
        if (!introDone) { const e = Math.min(1, Math.max(0, (t - c.delay) / .8)); if (e < 1) settled = false; y -= Math.pow(1 - e, 3) * 9; }
      }
      arr[i * 16 + 13] = y;
    }
    if (settled) introDone = true;
    fringe.position.y = introDone ? 0 : -9 * Math.pow(1 - smooth(1, 1.9, t), 3); plate.parent.visible = still || t > .45;
    rug.instanceMatrix.needsUpdate = true;
    for (let i = waves.length; i--;) if ((waves[i].t += dt) > 1.5) waves.splice(i, 1);
    let hot = 0;
    for (const it of Object.values(items)) {
      if (it.hot && it.on) hot = 1;
      for (const p of it.parts) {
        if (it.on) {
          if (still) { p.y = 0; p.s = 1; }
          else if (p.w > 0) { p.w -= dt; continue; }
          else { p.s = Math.min(1, p.s + dt * 6); p.v -= 32 * dt; p.y += p.v * dt; if (p.y < 0) { p.y = 0; if (!p.hit) { p.hit = 1; if (p === it.parts[0]) waves.push({ x: p.o.position.x, z: p.o.position.z, t: 0 }); } p.v = p.v < -1.5 ? -p.v * .22 : 0; } }
        } else { p.s = still ? 0 : Math.max(0, p.s - dt * 5); p.y += dt * 9; }
        p.o.visible = p.s > .01; p.o.position.y = p.y0 + p.y;
        const b = p.o.userData.b ??= p.o.scale.clone(); p.o.scale.copy(b).multiplyScalar(Math.max(.001, p.s));
      }
    }
    if (whole) {
      const show = view < .5; whole.visible = show; drawn.forEach((o) => { o.visible = !show; });
      if (show) for (const n of ['cevapcici', 'pljeskavica', 'reis', 'pommes', 'zwiebeln']) items[n].parts.forEach((p) => { p.o.visible = false; });
    }
    for (const s of puffs) { const u = (t * .16 + s.userData.o) % 1; s.position.set(s.userData.x + Math.sin(t * .6 + s.userData.o * 9) * .25, .9 + u * 3, s.userData.z); s.scale.setScalar(.9 + u * 1.9); s.material.opacity += (hot * .13 * Math.sin(u * Math.PI) - s.material.opacity) * .1; }
  }
  const draw = () => { camera(); renderer.render(scene, cam); };
  let raf = 0, last = 0;
  // Slow device: lower the resolution step by step, then refresh shadows less often
  let slow = 0, seen = 0, tick = 0, thrift = false;
  const pace = (ms) => {
    if (ms > 250) return;
    seen++; if (ms > 21) slow++;
    if (seen < 45) return;
    if (slow > 22) { if (ratio > 1) { ratio = Math.max(1, ratio * .8); renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); } else if (!thrift) { thrift = true; renderer.shadowMap.autoUpdate = false; } }
    seen = slow = 0;
  };
  const loop = (n) => {
    raf = requestAnimationFrame(loop);
    const ms = last ? n - last : 16; last = n;
    if (introDone) pace(ms);
    if (thrift && ++tick % 3 === 0) renderer.shadowMap.needsUpdate = true;
    step(Math.min(.05, ms / 1000)); draw();
  };
  const api = {
    set(name, on) { const it = items[name]; if (!it || it.on === on) return; it.on = on; if (on) it.parts.forEach((p) => { p.y = 6; p.v = 0; p.w = p.wait + (introDone ? 0 : 1.1); p.s = 0; p.hit = 0; }); if (still) { step(0); draw(); } },
    view(v) { want = v; if (still) { step(0); draw(); } },
    point(x, y) { ray.setFromCamera(new THREE.Vector2(x / W * 2 - 1, 1 - y / H * 2), cam); const h = ray.ray.intersectPlane(floor, new THREE.Vector3()); if (h) { root.worldToLocal(h); if (power < .05) hit.copy(h); hitT.copy(h); goal = 1; } },
    leave() { goal = 0; },
    hold(on) { held = on; if (!on && still) { spin = 0; step(0); draw(); } },
    drag(dx) { spin = Math.max(-1.6, Math.min(1.6, spin + dx * .005)); if (still) { step(0); draw(); } },
    size(w, h) { if (!w || !h || (w === W && h === H)) return; W = w; H = h; renderer.setSize(w, h, false); step(0); draw(); },
    run(on) { if (still) return; if (on && !raf) { last = 0; raf = requestAnimationFrame(loop); } else if (!on && raf) { cancelAnimationFrame(raf); raf = 0; } },
  };
  return api;
}
