import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import formen from './modell/szene.bin'; import kopf from './modell/szene.json'; import raum from './modell/raum.hdr';
import wand from './modell/wand.webp'; import wandT from './modell/wand-tag.webp'; 
import ziegel from './modell/ziegel.webp'; import ziegelT from './modell/ziegel-tag.webp'; import ziegelF from './modell/ziegel-feuer.webp';
import kuppel from './modell/kuppel.webp'; import kuppelT from './modell/kuppel-tag.webp'; import kuppelF from './modell/kuppel-feuer.webp';
import boden from './modell/boden.webp'; import bodenT from './modell/boden-tag.webp'; import bodenF from './modell/boden-feuer.webp';
import theke from './modell/theke.webp'; import thekeT from './modell/theke-tag.webp'; import thekeF from './modell/theke-feuer.webp';
import holz from './modell/holz.webp'; import schaufel from './modell/schaufel.webp'; import pizza from './modell/pizza.webp'; import pizzaN from './modell/pizza-normal.webp'; import schatten from './modell/schatten.webp';

// Holzofen mit Pizza auf der Schaufel. Das Licht ist in Blender ausgerechnet (LIESMICH.md): einmal Tageslicht, einmal Feuer.
// So kann das Feuer flackern. Die Pizza hat Licht für fünf Stellen auf ihrem Weg aus dem Ofen, dazwischen wird gemischt.
const ORTE = [9.6, 5, 1, -3.2, -8.5];
const STOFF = {
  wand: { bild: wand, licht: [wandT], farbe: [.92, .8, .68] }, ziegel: { bild: ziegel, licht: [ziegelT, ziegelF] }, moertel: { bild: ziegel },
  kuppel: { bild: kuppel, licht: [kuppelT, kuppelF], farbe: [.75, .62, .55] }, boden: { bild: boden, licht: [bodenT, bodenF], farbe: [1.5, 1.3, 1.1] }, sims: { bild: boden, farbe: [1.5, 1.3, 1.1] },
  theke: { bild: theke, licht: [thekeT, thekeF], farbe: [.8, .68, .58], glanz: .1, rau: .6 }, holz: { bild: holz, farbe: [.8, .62, .5] }, kohle: { farbe: [.06, .05, .045] },
  schaufel: { bild: schaufel, farbe: [1, .86, .68], glanz: .35, rau: .55 }, pizza: { bild: pizza, normal: pizzaN, glanz: .75, rau: .5 },
};
const puffer = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), klemme = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), weich = (a, b, x) => { x = klemme((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const RAUSCHEN = `float z(vec2 p){p=mod(p,289.);p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float r(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(z(i),z(i+vec2(1,0)),f.x),mix(z(i+vec2(0,1)),z(i+vec2(1,1)),f.x),f.y);}
float w(vec2 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*r(p);p=p*2.03+17.;a*=.5;}return s*1.07;}`;

window.pizza3d = async (canvas, { ruhig, weg }) => {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); let dichte = Math.min(devicePixelRatio, 2);
  R.setPixelRatio(dichte); R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.05;
  const S = new THREE.Scene(), kam = new THREE.PerspectiveCamera(34, 1, 2, 90); S.background = new THREE.Color('#1c130d');
  const pause = () => new Promise(r => setTimeout(r)), scharf = Math.min(8, R.capabilities.getMaxAnisotropy()), U = { flack: { value: 1 }, ort: { value: 0 }, zeit: { value: 0 } };
  const bild = async (q, { zahlen, ebene = 0, kacheln = true } = {}) => {
    const i = new Image(); i.src = q; await i.decode(); const t = new THREE.Texture(i); t.needsUpdate = true; t.flipY = false; t.anisotropy = scharf; t.channel = ebene; if (!zahlen) t.colorSpace = THREE.SRGBColorSpace; if (kacheln) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  };
  // szene.bin: Unterschiede zum Nachbarn, spaltenweise und byteweise (siehe packen.py). Reihenfolge der Teile wie in szene.json
  const roh = unzlibSync(formen); let stelleBin = 0;
  const lies = (n, k, bytes, breite = k) => {
    const N = n * k, a = new (bytes === 2 ? Uint16Array : Uint8Array)(n * breite), o = stelleBin; stelleBin += N * bytes;
    for (let c = 0; c < k; c++) for (let i = 0, v = 0; i < n; i++) { const q = o + c * n + i; v += bytes === 2 ? roh[q] | roh[q + N] << 8 : roh[q]; a[i * breite + c] = v; }
    return a;
  };
  const formAus = T => {
    const g = new THREE.BufferGeometry(), setze = (name, a, k, norm) => g.setAttribute(name, new THREE.BufferAttribute(a, k, norm));
    g.setIndex(new THREE.BufferAttribute(lies(T.i, 1, 2), 1));
    const p = lies(T.n, 3, 2), n = new Int8Array(lies(T.n, 3, 1).buffer), u = lies(T.n, 2, 2), P = new Float32Array(T.n * 3), B = new Float32Array(T.n * 2), N = new Int8Array(T.n * 4);
    for (let i = 0; i < T.n; i++) {
      const a = i * 3, w = k => T.plo[k] + p[a + k] / 65535 * T.pd[k]; P[a] = w(0); P[a + 1] = w(2); P[a + 2] = -w(1);
      N[i * 4] = n[a]; N[i * 4 + 1] = n[a + 2]; N[i * 4 + 2] = -n[a + 1];
      B[i * 2] = T.ulo[0] + u[i * 2] / 65535 * T.ud[0]; B[i * 2 + 1] = 1 - (T.ulo[1] + u[i * 2 + 1] / 65535 * T.ud[1]);
    }
    setze('position', P, 3); setze('normal', N, 4, true); setze('uv', B, 2);
    if (T.uv1) { const b = lies(T.n, 2, 2); for (let i = 1; i < b.length; i += 2) b[i] = 65535 - b[i]; setze('uv1', b, 2, true); }
    if (T.ton) setze('ton', lies(T.n, 4, 1), 4, true);
    for (let i = 0; i < (T.l || 0); i++) setze('l' + i, lies(T.n, 3, 1, 4), 4, true);
    return g;
  };
  const form = {}; for (const [name, T] of Object.entries(kopf.teile)) { await pause(); form[name] = formAus(T); }
  const teile = {};
  await Promise.all(Object.entries(STOFF).map(async ([name, s]) => {
    const T = kopf.teile[name], [map, lt, lf, nm] = await Promise.all([s.bild && bild(s.bild), s.licht && bild(s.licht[0], { ebene: 1, kacheln: false }), s.licht && s.licht[1] && bild(s.licht[1], { ebene: 1, kacheln: false }), s.normal && bild(s.normal, { zahlen: true })]);
    const m = new THREE.MeshStandardMaterial({ map: map || null, lightMap: lt || null, normalMap: nm || null, roughness: s.rau || .9, envMapIntensity: s.glanz || 0, side: THREE.DoubleSide }); if (s.farbe) m.color.setRGB(...s.farbe); if (nm) m.normalScale.set(.5, .5);
    const f = x => x.toFixed(5), bewegt = T.l === 5, ton = !!T.ton;
    m.onBeforeCompile = p => {
      Object.assign(p.uniforms, U, { feuerMap: { value: lf || null } });
      const mix = bewegt ? `float o=clamp(ort,0.,3.9999);int k=int(o);vec3 L[5];${T.m.map((x, i) => `L[${i}]=l${i}.rgb*l${i}.rgb*${f(x)}*mix(1.,flack,${f([1, .8, .5, .2, .06][i])});`).join('')}vLicht=mix(L[k],L[k+1],fract(o));`
        : T.l ? `vLicht=l0.rgb*l0.rgb*${f(T.m[0])}+l1.rgb*l1.rgb*${f(T.m[1])}*flack;` : '';
      p.vertexShader = p.vertexShader.replace('#include <common>', `#include <common>\nuniform float flack,ort;varying vec3 vLicht,vOrt;varying vec4 vTon;${ton ? 'attribute vec4 ton;' : ''}${Array.from({ length: T.l || 0 }, (_, i) => `attribute vec4 l${i};`).join('')}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOrt=position;vTon=${ton ? 'vec4(ton.rgb*ton.rgb*1.5,ton.a)' : 'vec4(1.,1.,1.,0.)'};${mix || 'vLicht=vec3(0.);'}`);
      p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nuniform float flack,zeit;uniform sampler2D feuerMap;varying vec3 vLicht,vOrt;varying vec4 vTon;`)
        .replace('#include <color_fragment>', 'diffuseColor.rgb*=vTon.rgb;')
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nirradiance=PI*(${lt ? `texture2D(lightMap,vLightMapUv).rgb*${f(T.m[0])}${lf ? `+texture2D(feuerMap,vLightMapUv).rgb*${f(T.m[1])}*flack` : ''}` : 'vLicht'});`)
        // Glut: glimmt langsam auf und ab
        .replace('#include <emissivemap_fragment>', name === 'kohle' || name === 'holz' ? `float gl=pow(vTon.a,${name === 'holz' ? '2.6' : '1.7'})*(.75+.35*sin(zeit*1.7+vOrt.x*5.+vOrt.y*3.));totalEmissiveRadiance+=vec3(1.,.2,.025)*gl*${name === 'holz' ? '1.4' : '2.6'};` : '');
    };
    m.customProgramCacheKey = () => name; const o = teile[name] = new THREE.Mesh(form[name], m); o.frustumCulled = false; S.add(o);
  }));
  const h = new HDRLoader().parse(puffer(raum)), env = new THREE.DataTexture(h.data, h.width, h.height, THREE.RGBAFormat, h.type); env.mapping = THREE.EquirectangularReflectionMapping; env.minFilter = env.magFilter = THREE.LinearFilter; env.flipY = true; env.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(R); S.environment = pm.fromEquirectangular(env).texture; pm.dispose(); env.dispose();
  // Schatten unter der Schaufel
  const sch = new THREE.Mesh(new THREE.PlaneGeometry(14, 26), new THREE.ShaderMaterial({ uniforms: { bild: { value: await bild(schatten, { kacheln: false, zahlen: true }) }, stark: { value: 1 } }, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 v;void main(){v=vec2(uv.x,1.-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D bild;uniform float stark;varying vec2 v;void main(){gl_FragColor=vec4(mix(vec3(1.),texture2D(bild,v).rgb,stark),1.);}' }));
  sch.rotation.x = -Math.PI / 2; sch.renderOrder = 1; S.add(sch);
  // Flammen: drei Ebenen hintereinander, die Form rechnet die Grafikkarte
  const flamme = (x, y, z, b, h, saat, kraft) => {
    const m = new THREE.ShaderMaterial({ uniforms: { zeit: U.zeit }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float zeit;varying vec2 v;${RAUSCHEN}
void main(){float t=zeit*1.15+${saat.toFixed(1)};vec2 p=vec2((v.x-.5)*2.,v.y);
p.x+=(w(vec2(p.x*1.6+${saat.toFixed(1)},p.y*1.9-t*1.1))-.47)*(.25+1.15*p.y)*p.y*1.5;
float zunge=.42+.58*w(vec2(p.x*2.6+${saat.toFixed(1)}*3.,t*.55));float hoch=zunge*(1.-pow(abs(p.x)*1.12,2.4));
float n=w(vec2(p.x*4.2,p.y*2.3-t*2.1));float d=hoch*1.12-p.y-(n-.45)*(.25+.75*p.y);
float k=smoothstep(0.,.42,d)*smoothstep(1.,.72,abs(p.x))*smoothstep(1.,.6,abs(v.x-.5)*2.)*smoothstep(0.,.06,v.y)*smoothstep(1.,.82,v.y);k*=.72+.5*n;
vec3 c=mix(vec3(.75,.09,.008),vec3(1.,.36,.045),smoothstep(.05,.5,k));c=mix(c,vec3(1.,.74,.3),smoothstep(.5,1.05,k));
gl_FragColor=vec4(c*pow(k,1.25)*${kraft.toFixed(2)},1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(b, h), m); o.position.set(x, z + h / 2, -y); o.renderOrder = 2; S.add(o); return o;
  };
  flamme(-4.5, 18.9, .3, 7.4, 7.6, 3.1, .72); flamme(-3.3, 17.6, .5, 6.2, 6.4, 11.7, .62); flamme(-4.4, 16.4, .25, 5., 4.2, 23.9, .6);
  // Dampf über der Pizza
  const dampf = new THREE.Mesh(new THREE.PlaneGeometry(7, 7.5), new THREE.ShaderMaterial({ uniforms: { zeit: U.zeit, stark: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float zeit,stark;varying vec2 v;${RAUSCHEN}
void main(){float t=zeit*.32;vec2 p=vec2((v.x-.5)*3.,v.y*1.8);p.x+=(w(p*1.1-vec2(0.,t))-.47)*1.6*v.y;float s=w(vec2(p.x*2.2,p.y*.9-t*1.6));s=smoothstep(.5,.82,s)*smoothstep(1.,.35,abs(v.x-.5)*2.)*smoothstep(0.,.25,v.y)*smoothstep(1.,.45,v.y);gl_FragColor=vec4(vec3(.95,.9,.84),s*stark);}` })); dampf.renderOrder = 3; S.add(dampf);

  const hochkant = matchMedia('(max-aspect-ratio:11/10)'); // wie in index.html
  let W = 0, H = 0, blick = 0, ziel = 0, sichtbar = false, raf = 0, zuletzt = 0, mittel = 16, bilder = 0; const A = new THREE.Vector3(), B = new THREE.Vector3();
  const stelle = () => {
    const p = blick, k = weich(.02, 1, p), raus = weich(.01, .93, p), y = ORTE[0] + (ORTE[4] - ORTE[0]) * raus, heb = .06 + .45 * Math.sin(Math.PI * weich(.03, .92, p)); let i = 0; while (i < 3 && y < ORTE[i + 1]) i++;
    U.ort.value = i + klemme((ORTE[i] - y) / (ORTE[i] - ORTE[i + 1]));
    for (const n of ['schaufel', 'pizza']) teile[n].position.set(0, heb - (y < -2 ? .1 * klemme((-2 - y) / 4) : 0), -y);
    sch.position.set(0, .035, -(y - 7)); sch.material.uniforms.stark.value = .45 + .3 * raus; R.toneMappingExposure = 1.05 + .6 * k; dampf.position.set(0, 3.6, -y + .6); dampf.material.uniforms.stark.value = .2 * weich(.6, .95, p); weg.classList.toggle('raus', p > .8);
    const breit = !hochkant.matches, f = W / H, eng = breit ? Math.max(1, 1.55 / f) : Math.max(1, .6 / f);
    // Blick: erst frontal in den Ofen, dann von schräg oben auf die Pizza
    A.set(0, 8.2 + (breit ? 3.3 : 7.4) * k, breit ? 25 - 1 * k : 31 - 3.5 * k); B.set(0, 3.9 - (breit ? 1.7 : 3) * k, -1 + (breit ? 5.4 : 6.8) * k); A.sub(B).multiplyScalar(eng * (breit ? 1 + .12 * k : 1)).add(B); kam.position.copy(A); kam.aspect = f; kam.lookAt(B); dampf.quaternion.copy(kam.quaternion);
    kam.setViewOffset(W, H, breit ? -.2 * W : 0, breit ? 0 : -(.17 - .02 * k) * H, W, H);
  };
  const zeichnen = () => { if (W) { stelle(); R.render(S, kam); } };
  const lauf = n => {
    raf = 0; weiter(); if (n - zuletzt < 12) return; // höchstens rund 80 Bilder pro Sekunde
    const d = n - zuletzt, dt = zuletzt ? Math.min(.1, d / 1000) : .016; zuletzt = n;
    blick += (ziel - blick) * (1 - Math.exp(-dt * 7)); if (Math.abs(ziel - blick) < .0002) blick = ziel;
    const t = U.zeit.value = (n / 1000) % 3600; U.flack.value = 1 + .07 * Math.sin(t * 6.1) * Math.sin(t * 2.3) + .04 * Math.sin(t * 9.7 + 1) + .05 * Math.sin(t * 3.1); zeichnen();
    // Kommt das Gerät nicht mit, sinkt die Auflösung, bis es flüssig läuft
    if (d < 250) { mittel += (d - mittel) * .06; if (++bilder > 40 && mittel > 22 && dichte > .8) { bilder = 0; mittel = 16; dichte = Math.max(.8, Math.min(dichte, R.getPixelRatio()) * .78); passend(); zeichnen(); } }
  };
  const weiter = () => { if (!raf && sichtbar && !ruhig && !document.hidden) raf = requestAnimationFrame(lauf); };
  const rollen = () => { const k = weg.getBoundingClientRect(), b = canvas.getBoundingClientRect(); ziel = ruhig ? 1 : klemme((b.top - k.top) / Math.max(1, k.height - b.height)); };
  document.addEventListener('visibilitychange', () => { zuletzt = 0; bilder = 0; weiter(); }); addEventListener('scroll', rollen, { passive: true });
  const passend = () => { R.setPixelRatio(Math.min(dichte, Math.sqrt(2.6e6 / (W * H)))); R.setSize(W, H, false); }; // höchstens 2,6 Millionen Bildpunkte
  const groesse = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (w === W && h === H)) return; W = w; H = h; passend(); rollen(); zeichnen(); };
  rollen(); blick = ziel; U.zeit.value = 4; await R.compileAsync(S, kam);
  // Alles einzeln und klein vorzeichnen: so landet es nach und nach auf der Grafikkarte statt mit einem Ruck
  const alles = S.children.slice(); R.setPixelRatio(1); R.setSize(32, 32, false); for (const o of alles) o.visible = false;
  for (const o of alles) { await pause(); o.visible = true; R.render(S, kam); o.visible = false; } for (const o of alles) o.visible = true;
  groesse(); new ResizeObserver(groesse).observe(canvas);
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !sichtbar) { rollen(); blick = ziel; } sichtbar = e.isIntersecting; zuletzt = 0; weiter(); }).observe(canvas);
  // Zum Prüfen: eine bestimmte Stelle (0 bis 1) zu einer festen Zeit zeichnen
  return { zeige: (p, t = 4) => { ruhig = true; cancelAnimationFrame(raf); raf = 0; blick = ziel = p; U.zeit.value = t; U.flack.value = 1; zeichnen(); } };
};
