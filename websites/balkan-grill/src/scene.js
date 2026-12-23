import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as scans from 'scans';
import food from './photo/food.json';
import foodImage from './photo/food.webp';

// Seeded random, so the plate looks the same on every visit
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rr = (a, b) => a + (b - a) * rnd();
const C = (h) => new THREE.Color(h);
const smooth = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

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

  /* Food: photos wrapped around real shapes */
  const atlas = new THREE.Texture(); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8;
  const img = new Image(); img.onload = () => { atlas.image = img; atlas.needsUpdate = true; ready = true; if (still) { step(0); draw(); } }; img.src = foodImage;
  const photo = (o = {}) => new THREE.MeshPhysicalMaterial({ map: atlas, roughness: .62, clearcoat: .22, clearcoatRoughness: .4, ...o });
  const F = Object.fromEntries(Object.entries(food.foods).map(([k, f]) => [k, { ...f, h: Uint8Array.from(atob(f.h), (c) => c.charCodeAt(0)) }]));
  const relief = (f, x, y) => { const q = (v) => Math.min(62.99, Math.max(0, (v + 1) * 31.5)), u = q(x), v = q(y), i = u | 0, j = v | 0, a = u - i, b = v - j, h = (p, r) => f.h[r * 64 + p]; return ((h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b) / 127.5 - 1; };
  const uvOf = (px, py) => [px / food.w, 1 - py / food.h];
  const surface = (cols, rows, at) => {
    const P = [], T = [], I = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [x, y, z, px, py] = at(i / cols, j / rows, j); P.push(x, y, z); T.push(...uvOf(px, py)); if (i < cols && j < rows) { const q = j * (cols + 1) + i; I.push(q, q + cols + 1, q + 1, q + 1, q + cols + 1, q + cols + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals();
    // close the seam in the shading
    const n = g.attributes.normal; for (let j = 0; j <= rows; j++) { const p = j * (cols + 1), e = p + cols; const x = n.getX(p) + n.getX(e), y = n.getY(p) + n.getY(e), z = n.getZ(p) + n.getZ(e), l = Math.hypot(x, y, z) || 1; n.setXYZ(p, x / l, y / l, z / l); n.setXYZ(e, x / l, y / l, z / l); }
    return g;
  };
  // Mound or patty: follows the outline in the photo. crop < 1 leaves out the bowl rim
  const mound = (name, R, height, profile, bump, crop = .985) => {
    const f = F[name], K = small ? 38 : 54, U = 3;
    return surface(small ? 96 : 144, K + U, (u, _, j) => {
      const t = -u * Math.PI * 2, rho = Math.min(1, j / K), e = ((t / (Math.PI * 2) + 1) % 1) * 96, i = e | 0, o = (f.outline[i % 96] * (1 - e + i) + f.outline[(i + 1) % 96] * (e - i)) * crop;
      const under = Math.max(0, j - K) / U, r = o * rho, x = Math.cos(t) * r, y = Math.sin(t) * r;
      const top = height * profile(rho) + bump * relief(f, x, y) * smooth(1, .86, rho);
      return [x / crop * R * (1 - under * .1), top * (1 - under), y / crop * R * (1 - under * .1), f.cx + x * f.r, f.cy + y * f.r];
    });
  };
  const patty = (r) => .42 + .58 * Math.pow(Math.max(0, 1 - Math.pow(r, 7)), .5), heap = (r) => .1 + .9 * Math.pow(Math.max(0, 1 - Math.pow(r, 2.3)), .62);

  // Ćevapčići: each roll carries its own strip of the photo
  { const f = F.cevapcici, strips = [[50.5, 101], [104, 153.5], [157, 205], [208.5, 256], [260, 307], [311, 358.5]], parts = [], mat = photo({ clearcoat: .35 });
    const rolls = strips.map(([l, r], s) => surface(28, 44, (u, v) => {
      const a = -u * Math.PI * 2, k = v * 2 - 1, end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(k), 9)), .5), c = Math.cos(a), n = Math.sin(a);
      const px = (l + r) / 2 + c * (r - l) / 2 * .9, py = 247.5 + k * 114, rad = .215 * end * (1 + .1 * relief(f, (px - f.cx) / f.r, (py - f.cy) / f.r) + .03 * Math.sin(k * 5 + s * 2));
      return [c * rad, n * rad, k * .67, px, py];
    }));
    [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [.5, 1], [1.5, 1], [2.5, 1], [3.5, 1]].forEach(([k, l], i) => {
      const o = mesh(rolls[(i * 5 + l) % 6], mat, null, -1.42 + k * .53, .31 + l * .41, 1.3 + rr(-.08, .08)); o.scale.setScalar(1.18); o.rotation.y = rr(-.08, .08) + (i % 2 ? Math.PI : 0); parts.push(o);
    }); add('cevapcici', parts, true); }
  const one = (name, geo, mat, x, y, z, turn = 0) => { const o = mesh(geo, mat, null, x, y, z); o.rotation.y = turn; add(name, [o], true); };
  one('pljeskavica', mound('pljeskavica', 1.38, .44, patty, .022), photo({ clearcoat: .35 }), -1.42, .06, -.86, .5);
  one('pommes', mound('pommes', 1.26, .6, heap, .1), photo({ clearcoat: .05 }), 1.18, .05, -1.32, .3);
  one('reis', mound('reis', 1.16, .8, heap, .045), photo(), 2.12, .05, .78, .8);
  // Onions: thin layers of the cut-out photo give the rings their thickness
  { const f = F.zwiebeln, g = new THREE.Group(), geo = new THREE.PlaneGeometry(1.3, 1.3, 16, 16), p = geo.attributes.position, t = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / .65, y = p.getY(i) / .65; t.setXY(i, ...uvOf(f.cx + x * f.r * 1.03, f.cy - y * f.r * 1.03)); p.setZ(i, .16 * Math.max(0, 1 - x * x - y * y)); }
    geo.computeVertexNormals(); const mat = photo({ color: '#e3e8d6', alphaTest: .55, side: THREE.DoubleSide, roughness: .4 });
    for (let l = 0; l < 6; l++) { const o = mesh(geo, mat, g, 0, l * .013, 0); o.rotation.x = -Math.PI / 2; }
    g.position.set(-2.35, .09, .85); g.scale.setScalar(1.12); add('zwiebeln', [g]); }
  // Bowls
  const bowlGeo = lathe([[0, .06], [.5, .06], [.8, .22], [1, .55], [1.06, .56], [1.03, .48], [.84, .14], [.55, 0], [0, 0]], 64);
  for (const [name, height, bump, turn] of [['ajvar', .16, .03, 0], ['kraut', .34, .045, 1], ['sopska', .36, .04, 2]]) {
    const g = new THREE.Group(); mesh(bowlGeo, china, g); g.position.set(bowls[name][0], 0, bowls[name][1]); if (name === 'sopska') g.scale.setScalar(1.15);
    const o = mesh(mound(name, .985, height, (r) => Math.max(0, 1 - r * r), bump, name === 'ajvar' ? .86 : .85), photo({ clearcoat: name === 'ajvar' ? .5 : .1, color: name === 'kraut' ? '#cfcfc6' : name === 'sopska' ? '#dcdcd8' : '#ffffff' }), g, 0, .47, 0); o.rotation.y = turn; add(name, [g]);
  }

  /* Real scans replace the drawn food: [x, y, z, width] on the plate */
  const spots = { cevapcici: [-.36, .06, 1.3, 2.7], pljeskavica: [-1.42, .06, -.86, 2.76], reis: [2.12, .06, .78, 2.3], pommes: [1.18, .06, -1.32, 2.5], zwiebeln: [-2.35, .06, .85, 1.4], ajvar: [...bowls.ajvar, 2.12], kraut: [...bowls.kraut, 2.12], sopska: [...bowls.sopska, 2.5] };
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
    : [{ d: 24, p: .8, a: -.3, x: .235, y: .0 }, { d: 26, p: .6, a: .08, x: -.245, y: 0 }];
  let W = 1, H = 1, view = 0, want = 0, power = 0, goal = 0, spin = 0, held = false, t = 0, introDone = still, ready = false;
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
