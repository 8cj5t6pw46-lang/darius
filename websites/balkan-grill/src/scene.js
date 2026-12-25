import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as scans from 'scans';
import food from './photo/food.json';
import meatImage from './photo/meat.webp';
import sidesImage from './photo/sides.webp';
import rugImage from './photo/rug.webp';

// Seeded random, so the plate looks the same on every visit
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rr = (a, b) => a + (b - a) * rnd();
const C = (h) => new THREE.Color(h);
const smooth = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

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
  scene.environmentIntensity = .42;
  const cam = new THREE.PerspectiveCamera(30, 1, 6, 70);
  const key = new THREE.DirectionalLight('#fff0dc', 2.7);
  key.position.set(-5, 10, 4); key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: 1, far: 26 });
  key.shadow.bias = -.002; key.shadow.normalBias = .05; key.shadow.radius = 7;
  scene.add(key);
  const root = new THREE.Group(); scene.add(root);

  const mesh = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent && parent.add(o); return o; };
  const std = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .6, ...o });

  /* Photos */
  let waiting = 3, ready = false;
  const picture = (src) => { const t = new THREE.Texture(), i = new Image(); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; i.onload = () => { t.image = i; t.needsUpdate = true; if (!--waiting) { ready = true; if (still) { step(0); draw(); } } }; i.src = src; return t; };
  const meatPic = picture(meatImage), sidesPic = picture(sidesImage), rugPic = picture(rugImage);
  const shade = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), a = g.createRadialGradient(64, 64, 0, 64, 64, 64); a.addColorStop(0, 'rgba(0,0,0,1)'); a.addColorStop(.62, 'rgba(0,0,0,.85)'); a.addColorStop(.82, 'rgba(0,0,0,.3)'); a.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = a; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  // Soft shadow under the food, laid along the curve of the plate
  const curve = [[0, .05], [2.3, .05], [2.45, .07], [2.62, .16], [2.9, .25], [3.32, .33], [9, .33]];
  const plateY = (x, z) => { const r = Math.hypot(x / 1.14, z); for (let i = 1; i < curve.length; i++) if (r <= curve[i][0]) { const [a, b] = [curve[i - 1], curve[i]]; return a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0]); } return .33; };
  const contact = (w, d, x, y, z, o, parent) => {
    const g = new THREE.PlaneGeometry(w, d, 28, 28).rotateX(-Math.PI / 2), p = g.attributes.position;
    if (y > .05) for (let i = 0; i < p.count; i++) p.setY(i, plateY(p.getX(i) + x, p.getZ(i) + z) - .05);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: shade, color: '#2a160b', transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(x, y, z); m.renderOrder = 1; parent.add(m); return m;
  };

  /* Kilim: a cloth that unrolls, lies in soft waves and gives way under the mouse */
  const RW = 14.6, RD = RW * food.rug[1] / food.rug[0], NX = small ? 90 : 120, NZ = small ? 44 : 60;
  const rugGeo = new THREE.PlaneGeometry(RW, RD, NX, NZ).rotateX(-Math.PI / 2), rugPos = rugGeo.attributes.position, N = rugPos.count;
  const rug = new THREE.Mesh(rugGeo, new THREE.MeshStandardMaterial({ map: rugPic, bumpMap: rugPic, bumpScale: 2.5, roughness: 1, envMapIntensity: .6, alphaTest: .4, side: THREE.DoubleSide }));
  rug.castShadow = rug.receiveShadow = true; rug.frustumCulled = false; root.add(rug);
  const bowls = { ajvar: [-4.95, 1.75], kraut: [-4.9, -1.75], sopska: [4.95, -1.2] };
  const rest = Array.from({ length: N }, (_, i) => {
    const x = rugPos.getX(i), z = rugPos.getZ(i); let free = smooth(3.7, 5.4, Math.hypot(x / 1.14, z));
    for (const [bx, bz] of Object.values(bowls)) free *= smooth(1.15, 2.2, Math.hypot(x - bx, z - bz));
    const edge = Math.max(smooth(5, 7.3, Math.abs(x)), smooth(2.8, 4.3, Math.abs(z)));
    return { x, z, free, base: free * edge * (.07 + .07 * Math.sin(x * 1.3 + z * .9) * Math.cos(z * 1.7 - x * .4)) };
  });
  const ground = mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: '#04120c', opacity: .5 }), root, 0, -.05, 0);
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false;

  /* Plate */
  const table = new THREE.Group(); table.position.y = .11; root.add(table);
  const lathe = (pts, seg = 96) => new THREE.LatheGeometry([...pts].reverse().map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const china = std('#fbfbf8', { roughness: .16, clearcoat: .7, clearcoatRoughness: .12, side: THREE.DoubleSide });
  const plate = mesh(lathe([[0, .05], [2.3, .05], [2.45, .07], [2.62, .16], [2.9, .25], [3.32, .33], [3.38, .31], [3.34, .24], [2.9, .08], [2.4, -.1], [0, -.1]]), china, table);
  plate.scale.set(1.14, 1, 1);
  const line = (r, y, t, c) => { const o = mesh(new THREE.TorusGeometry(r, t, 6, 128), std(c, { roughness: .25, clearcoat: .6 }), table, 0, y); o.rotation.x = Math.PI / 2; o.scale.set(1.14, 1, .35); o.castShadow = false; };
  line(3.2, .315, .035, '#1b2a63'); line(3.06, .287, .014, '#1b2a63');

  const plateShade = contact(8.9, 7.9, .12, .012, .1, .55, root);

  const items = {}, add = (name, parts, hot, ao) => { items[name] = { hot, ao: ao && contact(...ao, 0, table), on: false, parts: parts.map((o, i) => ({ o, y0: o.position.y, y: 7, v: 0, s: 0, wait: i * .06 })) }; parts.forEach(o => { o.visible = false; table.add(o); }); };

  /* Food: photos wrapped around real shapes */
  const photo = (map, o = {}) => new THREE.MeshPhysicalMaterial({ map, vertexColors: true, roughness: .78, clearcoat: .08, clearcoatRoughness: .5, envMapIntensity: .8, ...o });
  const F = Object.fromEntries(Object.entries(food.foods).map(([k, f]) => [k, { ...f, h: Uint8Array.from(atob(f.h), (c) => c.charCodeAt(0)) }]));
  const relief = (f, x, y) => { const q = (v) => Math.min(62.99, Math.max(0, (v + 1) * 31.5)), u = q(x), v = q(y), i = u | 0, j = v | 0, a = u - i, b = v - j, h = (p, r) => f.h[r * 64 + p]; return ((h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b) / 127.5 - 1; };
  const uvOf = (px, py) => [px / food.w, 1 - py / food.h];
  const surface = (cols, rows, at) => {
    const P = [], T = [], I = [], D = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [x, y, z, px, py, dim = 1] = at(i / cols, j / rows, j); P.push(x, y, z); D.push(dim, dim * (dim * .12 + .88), dim * (dim * .2 + .8)); T.push(...uvOf(px, py)); if (i < cols && j < rows) { const q = j * (cols + 1) + i; I.push(q, q + cols + 1, q + 1, q + 1, q + cols + 1, q + cols + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(D, 3)); g.setIndex(I); g.computeVertexNormals();
    // close the seam in the shading
    const n = g.attributes.normal; for (let j = 0; j <= rows; j++) { const p = j * (cols + 1), e = p + cols; const x = n.getX(p) + n.getX(e), y = n.getY(p) + n.getY(e), z = n.getZ(p) + n.getZ(e), l = Math.hypot(x, y, z) || 1; n.setXYZ(p, x / l, y / l, z / l); n.setXYZ(e, x / l, y / l, z / l); }
    return g;
  };
  // Mound or patty: follows the outline in the photo. crop < 1 leaves out the bowl rim
  const mound = (name, R, height, profile, bump, crop = .985, round = 0) => {
    const f = F[name], K = small ? 38 : 54, U = 3;
    return surface(small ? 96 : 144, K + U, (u, _, j) => {
      const t = -u * Math.PI * 2, rho = Math.min(1, j / K), e = ((t / (Math.PI * 2) + 1) % 1) * 96, i = e | 0, o = round || (f.outline[i % 96] * (1 - e + i) + f.outline[(i + 1) % 96] * (e - i)) * crop;
      const under = Math.max(0, j - K) / U, r = o * rho, x = Math.cos(t) * r, y = Math.sin(t) * r;
      const top = height * profile(rho) + bump * relief(f, x, y) * smooth(1, .86, rho);
      const k = R / (round || crop); // darker towards the plate
      return [x * k * (1 - under * .1), top * (1 - under), y * k * (1 - under * .1), f.cx + x * f.r, f.cy + y * f.r, round ? .62 + .38 * smooth(1, .8, rho) : (.5 + .5 * smooth(1.02, .78, rho)) * (1 - under * .5)];
    });
  };
  const patty = (r) => .42 + .58 * Math.pow(Math.max(0, 1 - Math.pow(r, 7)), .5), heap = (r) => .1 + .9 * Math.pow(Math.max(0, 1 - Math.pow(r, 2.3)), .62);

  // Rolls and fries: each strip of the photo is wrapped around its own piece
  const piece = ([l, r, t, b], w, h, len, pow, bump, bend, cols, rows) => surface(cols, rows, (u, v) => {
    const a = -u * Math.PI * 2, k = Math.sin((v - .5) * Math.PI), end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(k), 12)), .5), c = Math.cos(a), n = Math.sin(a), q = Math.pow(Math.pow(Math.abs(c), pow) + Math.pow(Math.abs(n), pow), -1 / pow);
    const px = (l + r) / 2 + c * q * end * (r - l) / 2 * .84, py = (t + b) / 2 + k * (b - t) / 2 * (.86 + .08 * end), lump = 1 + bump * (Math.sin(k * 9 + l + a * 2) * .5 + Math.sin(k * 21 - a * 3 + l * 2) * .5);
    return [c * q * w * end * lump + bend * k * k, n * q * h * end * lump, k * len, px, py, .42 + .58 * smooth(-.75, .55, n)];
  });
  // Ćevapčići
  { const parts = [], mat = photo(meatPic, { roughness: .66, clearcoat: .16 }), rolls = food.strips.cevapcici.map((s, i) => piece(s, .27, .25, .92, 2.3, .045, (i - 2) * .015, 28, 46));
    [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [.55, 1], [1.6, 1], [2.55, 1]].forEach(([k, l], i) => {
      const o = mesh(rolls[(i * 3 + l) % 5], mat, null, -1.42 + k * .57 + rr(-.02, .02), .3 + l * .45, 1.32 + rr(-.13, .13)); o.rotation.y = rr(-.1, .1) + (i % 2 ? Math.PI : 0); o.rotation.x = l ? rr(-.05, .05) : 0; parts.push(o);
    }); add('cevapcici', parts, true, [3.7, 2.7, -.25, .075, 1.36]); }
  const one = (name, geo, mat, x, y, z, turn, w) => { const o = mesh(geo, mat, null, x, y, z); o.rotation.y = turn; add(name, [o], true, [w, w, x + .06, .072, z + .06]); };
  one('pljeskavica', mound('pljeskavica', 1.42, .36, patty, .06), photo(meatPic, { roughness: .66, clearcoat: .16, color: '#fff6ee' }), -1.42, .06, -.88, .5, 3.45);
  one('reis', mound('reis', 1.14, .66, heap, .07), photo(sidesPic), 2.14, .05, .84, .8, 2.85);
  // Fries: stacked one by one
  { const g = new THREE.Group(), mat = photo(meatPic, { roughness: .7 }), n = small ? 56 : 72, per = Math.ceil(n / 8), geos = food.strips.pommes.map((s, i) => piece(s, .088, .08, .56, 5, .03, (i % 3 - 1) * .05, 14, 14)), sets = geos.map((x) => { const o = new THREE.InstancedMesh(x, mat, per); o.castShadow = o.receiveShadow = true; g.add(o); return o; });
    const q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), m = new THREE.Matrix4();
    for (let i = 0; i < per * 8; i++) { const l = i / (per * 8), rad = (1 - l * .8) * .98 * Math.sqrt(rnd()), a = rr(0, 6.28); q.setFromEuler(eu.set(rr(-.15, .15) * (l > .15 ? 1 : .2), rr(0, 6.28), rr(-.5, .5), 'YXZ')); sets[i % 8].setMatrixAt(i / 8 | 0, m.compose(p.set(Math.cos(a) * rad, .09 + l * .62, Math.sin(a) * rad * .8), q, sc.set(1, 1, rr(.78, 1.12)))); }
    g.position.set(1.2, .05, -1.36); add('pommes', [g], true, [3, 2.6, 1.26, .072, -1.3]); }
  // Flat things: thin layers of the cut-out photo give them thickness
  const leaf = (name, size, lift, layers, gap, o) => {
    const f = F[name], g = new THREE.Group(), geo = new THREE.PlaneGeometry(size, size, 24, 24), p = geo.attributes.position, t = geo.attributes.uv, h = size / 2;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / h, y = p.getY(i) / h; t.setXY(i, ...uvOf(f.cx + x * f.r * 1.03, f.cy - y * f.r * 1.03)); p.setZ(i, lift * Math.max(0, 1 - x * x - y * y) + lift * .18 * relief(f, x, -y)); }
    geo.computeVertexNormals(); const mat = photo(sidesPic, { vertexColors: false, alphaTest: .5, alphaToCoverage: true, side: THREE.DoubleSide, ...o });
    for (let l = 0; l < layers; l++) { const m = mesh(geo, mat, g, 0, l * gap, 0); m.rotation.x = -Math.PI / 2; }
    return g;
  };
  { const g = leaf('zwiebeln', 1.6, .24, 5, .012, { color: '#fbf3ea', roughness: .4 }); g.position.set(-2.42, .09, .86); add('zwiebeln', [g], false, [1.7, 1.6, -2.4, .072, .9]); }
  const parsley = leaf('petersilie', 1.15, .16, 2, .008, { roughness: .6 }); parsley.position.set(.95, .1, 2.02); parsley.rotation.y = -.9; table.add(parsley);
  // Bowls
  const bowlGeo = lathe([[0, .06], [.5, .06], [.8, .22], [1, .55], [1.06, .56], [1.03, .48], [.84, .14], [.55, 0], [0, 0]], 64);
  for (const [name, height, bump, turn, color] of [['ajvar', .2, .06, 0, '#ffffff'], ['kraut', .36, .07, 1, '#dedfd6'], ['sopska', .36, .055, 2, '#e2e2de']]) {
    const g = new THREE.Group(); mesh(bowlGeo, china, g); g.position.set(bowls[name][0], .02, bowls[name][1]); if (name === 'sopska') g.scale.setScalar(1.15);
    const o = mesh(mound(name, .985, height, (r) => Math.max(0, 1 - r * r), bump, 1, .86), photo(sidesPic, { color, clearcoat: name === 'ajvar' ? .3 : .05 }), g, 0, .46, 0); o.rotation.y = turn;
    const w = name === 'sopska' ? 2.75 : 2.4; add(name, [g], false, [w, w, bowls[name][0] + .06, .014 - .11, bowls[name][1] + .06]);
  }

  /* Real scans replace the drawn food: [x, y, z, width] on the plate */
  const spots = { cevapcici: [-.36, .06, 1.3, 2.7], pljeskavica: [-1.42, .06, -.86, 2.76], reis: [2.14, .07, .84, 2.25], pommes: [1.2, .06, -1.36, 2.75], zwiebeln: [-2.35, .06, .85, 1.4], ajvar: [...bowls.ajvar, 2.12], kraut: [...bowls.kraut, 2.12], sopska: [...bowls.sopska, 2.5] };
  const fitted = async (name, [x, y, z, w]) => {
    const inner = await scans.load(name), box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = w / Math.max(size.x, size.z), g = new THREE.Group();
    inner.position.sub(new THREE.Vector3(mid.x, box.min.y, mid.z)); g.add(inner); g.scale.setScalar(k); g.position.set(x, y, z);
    g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    return g;
  };
  let whole = null;
  for (const name of scans.names) (async () => {
    // The opening shows the scanned grill plate with rice next to it, on our own china
    if (name === 'teller') { const g = new THREE.Group(), meat = await fitted(name, [.52, .06, .06, 5.0]); meat.rotation.y = -2.75; g.add(meat, contact(5.7, 5, .56, .075, .12, .32, g)); if (scans.names.includes('reis')) { const r = await fitted('reis', [-2.12, .07, .55, 2.1]); r.rotation.y = 2; g.add(r, contact(2.7, 2.7, -2.08, .075, .6, .45, g)); } whole = g; table.add(g); }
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
    : [{ d: 24, p: .8, a: -.3, x: .235, y: .0 }, { d: 27, p: .6, a: .07, x: -.262, y: 0 }];
  let W = 1, H = 1, view = 0, want = 0, power = 0, goal = 0, spin = 0, held = false, settled = false, t = 0, introDone = still;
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
    // Unrolling: everything past the front is still wound up
    const go = still || introDone ? 1 : smooth(.1, 1.7, t), front = -RW / 2 + RW * go, arr = rugPos.array;
    const moving = go < 1 || waves.length > 0 || power > .004; // a rug at rest costs nothing
    if (moving || !settled) for (let i = 0; i < N; i++) {
      const c = rest[i]; let x = c.x, y = c.base;
      if (!still) {
        const d = Math.hypot(c.x - hit.x, c.z - hit.z);
        y += c.free * power * .3 * Math.exp(-d * d * .55);
        for (const w of waves) { const e = Math.hypot(c.x - w.x, c.z - w.z) - w.t * 7; y += c.free * .14 * Math.exp(-e * e * .9) * Math.max(0, 1 - w.t / 1.3); }
        if (go < 1 && x > front) { const s = x - front, R = .2 + .42 * (1 - go) * Math.max(0, 1 - s / (RW * (1 - go) + .01)) + .03, a = s / R; x = front + R * Math.sin(a); y = .02 + .62 * (1 - go) + .2 - R * Math.cos(a) + (a < 1.5 ? -(.62 * (1 - go) + .2 - R) * (1 - a / 1.5) : 0); }
      }
      arr[i * 3] = x; arr[i * 3 + 1] = Math.max(0, y); arr[i * 3 + 2] = c.z;
    }
    if (moving || !settled) { rugPos.needsUpdate = true; rugGeo.computeVertexNormals(); }
    settled = !moving;
    if (t > 2.4) introDone = true;
    const land = still || introDone ? 1 : smooth(1.25, 1.9, t); table.visible = land > 0; table.position.y = .11 + (1 - land) * 5; plateShade.visible = land > .8;
    for (let i = waves.length; i--;) if ((waves[i].t += dt) > 1.5) waves.splice(i, 1);
    let hot = 0;
    for (const it of Object.values(items)) {
      if (it.ao) { const p = it.parts[0]; it.ao.material.opacity = .5 * p.s * Math.max(0, 1 - p.y / 1.4); it.ao.visible = p.s > .01; }
      if (it.hot && it.on) hot = 1;
      for (const p of it.parts) {
        if (it.on && ready) {
          if (still) { p.y = 0; p.s = 1; }
          else if (p.w > 0) { p.w -= dt; continue; }
          else { p.s = Math.min(1, p.s + dt * 6); p.v -= 32 * dt; p.y += p.v * dt; if (p.y < 0) { p.y = 0; if (!p.hit) { p.hit = 1; if (p === it.parts[0]) waves.push({ x: p.o.position.x, z: p.o.position.z, t: 0 }); } p.v = p.v < -1.5 ? -p.v * .22 : 0; } }
        } else { p.s = still ? 0 : Math.max(0, p.s - dt * 5); p.y += dt * 9; }
        p.o.visible = p.s > .01; p.o.position.y = p.y0 + p.y;
        const b = p.o.userData.b ??= p.o.scale.clone(); p.o.scale.copy(b).multiplyScalar(Math.max(.001, p.s));
      }
    }
    if (whole) {
      const show = view < .4; whole.visible = show; parsley.visible = !show;
      for (const it of Object.values(items)) {
        // Leaving the opening: the chosen dishes drop onto the empty plate
        if (show) { for (const p of it.parts) { p.o.visible = false; p.y = 6; p.v = 0; p.w = p.wait; p.s = 0; p.hit = 0; } if (it.ao) it.ao.visible = false; }
        else if (still && it.on && ready) for (const p of it.parts) { p.y = 0; p.s = 1; const b = p.o.userData.b ??= p.o.scale.clone(); p.o.scale.copy(b); p.o.position.y = p.y0; p.o.visible = true; if (it.ao) { it.ao.visible = true; it.ao.material.opacity = .5; } }
      }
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
    set(name, on) { const it = items[name]; if (!it || it.on === on) return; it.on = on; if (on) it.parts.forEach((p) => { p.y = 6; p.v = 0; p.w = p.wait + (introDone ? 0 : 1.9); p.s = 0; p.hit = 0; }); if (still) { step(0); draw(); } },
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
