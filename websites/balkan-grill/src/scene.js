import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import hero from './hero/hero.glb';
import room from './hero/room.hdr';
import light from './hero/light.json';
import woodPic from './hero/wood.webp'; import woodLit from './hero/wood-light.webp';
import rugPic from './photo/rug.webp'; import rugLit from './hero/rug-light.webp';
import platePic from './hero/plate.webp'; import plateLit from './hero/plate-light.webp';
import grillPic from './hero/teller.webp';

// Real scans on a real table. The light was calculated in Blender (see hero/README.md) and is stored
// in the *-light pictures and, for the food, in the model itself, so nothing is simulated here: the page only draws when the view changes.
const LOOK = {
  wood: { pic: woodPic, lit: woodLit, rough: .62, shine: .45, color: [.56, .5, .46], tile: 84 / 18 },
  rug: { pic: rugPic, lit: rugLit, rough: 1, cut: true, shine: .3 },
  plate: { pic: platePic, lit: plateLit, rough: .14 },
  teller: { pic: grillPic, rough: .42, both: true },
};

export function createScene(canvas, { small, still }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 6, 90);
  scene.background = new THREE.Color('#2b241e');

  const loader = new THREE.TextureLoader(), sharp = renderer.capabilities.getMaxAnisotropy();
  const picture = async (src, tile) => {
    const t = await loader.loadAsync(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, sharp); t.flipY = false;
    if (tile) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(tile, tile); }
    return t;
  };
  async function load() {
    const gltf = new GLTFLoader().parseAsync(hero.buffer.slice(hero.byteOffset, hero.byteOffset + hero.byteLength), '');
    const looks = Object.fromEntries(await Promise.all(Object.entries(LOOK).map(async ([name, l]) => {
      const [map, lightMap] = await Promise.all([l.pic ? picture(l.pic, l.tile) : null, l.lit ? picture(l.lit) : null]);
      const m = new THREE.MeshStandardMaterial({ map, lightMap, lightMapIntensity: light[name] * Math.PI, roughness: l.rough, vertexColors: !l.lit, envMapIntensity: l.shine ?? 1, alphaTest: l.cut ? .45 : 0, alphaToCoverage: !!l.cut, side: l.cut || l.both ? THREE.DoubleSide : THREE.FrontSide });
      if (l.color) m.color.setRGB(...l.color);
      // The stored light already holds the room's soft light. Only reflections come from the room picture.
      const base = l.lit ? 'lightMapIrradiance' : `vec3(${(light[name] * Math.PI).toFixed(4)})`;
      m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nirradiance = ${base};`); };
      m.customProgramCacheKey = () => name;
      return [name, m];
    })));
    const h = new HDRLoader().parse(room.buffer.slice(room.byteOffset, room.byteOffset + room.byteLength));
    const env = new THREE.DataTexture(h.data, h.width, h.height, THREE.RGBAFormat, h.type);
    env.mapping = THREE.EquirectangularReflectionMapping; env.minFilter = env.magFilter = THREE.LinearFilter; env.flipY = true; env.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(env).texture; pm.dispose(); env.dispose();
    const model = (await gltf).scene;
    model.traverse((o) => { if (o.isMesh) o.material = looks[o.name] || looks[o.parent.name]; });
    scene.add(model);
    camera(); await renderer.compileAsync(scene, cam);
    for (const m of Object.values(looks)) for (const t of [m.map, m.lightMap]) if (t) renderer.initTexture(t);
  }

  /* Camera: view 0 = opening, view 1 = order */
  const views = small
    ? [{ d: 25.5, p: .8, a: -.42, x: 0, y: .22 }, { d: 21.8, p: .62, a: .12, x: 0, y: -.245 }]
    : [{ d: 24, p: .8, a: -.3, x: .235, y: 0 }, { d: 27, p: .6, a: .07, x: -.262, y: 0 }];
  let W = 1, H = 1, view = 0, want = 0, spin = 0, held = false, ready = false, running = false, raf = 0, last = 0;
  function camera() {
    // short phones and narrow windows need more room for the text
    const short = small && H < 570, mid = !small && W < 1150;
    const k = view * view * (3 - 2 * view), L = (n) => views[0][n] + (views[1][n] - views[0][n]) * k;
    const fit = small ? Math.max(1, .52 / (W / H)) : Math.max(1, 1.6 / (W / H)), d = L('d') * fit * (mid ? 1.08 : 1), p = L('p'), a = L('a') - Math.tanh(spin) * .55;
    cam.aspect = W / H;
    cam.position.set(Math.sin(a) * Math.sin(p) * d, Math.cos(p) * d, Math.cos(a) * Math.sin(p) * d);
    cam.lookAt(0, .1, 0);
    cam.setViewOffset(W, H, -(L('x') + (mid ? -.03 * k + .015 * (1 - k) : 0)) * W, -(L('y') + (short ? .07 * (1 - k) - .02 * k : 0)) * H, W, H);
  }
  const draw = () => { if (!ready) return; camera(); renderer.render(scene, cam); };
  const frame = (n) => {
    raf = 0; const dt = last ? Math.min(.05, (n - last) / 1000) : .016; last = n;
    view = still ? want : view + (want - view) * (1 - Math.exp(-dt * 9)); if (Math.abs(want - view) < .0004) view = want;
    if (!held) { spin = still ? 0 : spin * Math.exp(-dt * 3); if (Math.abs(spin) < .0004) spin = 0; }
    draw();
    if (view !== want || (!held && spin)) wake(); else last = 0;
  };
  function wake() { if (ready && running && !raf) raf = requestAnimationFrame(frame); }

  return {
    ready: load().then(() => { ready = true; view = want; draw(); }),
    view(v) { want = v; wake(); },
    hold(on) { held = on; wake(); },
    drag(dx) { spin = Math.max(-1.6, Math.min(1.6, spin + dx * .005)); wake(); },
    size(w, h) { if (!w || !h || (w === W && h === H)) return; W = w; H = h; renderer.setSize(w, h, false); draw(); },
    run(on) { running = on; if (on) wake(); else if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; } },
  };
}
