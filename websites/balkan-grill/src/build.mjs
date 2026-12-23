// Builds ../index.html as one self-contained file (3D, fonts and styles inside, works offline)
import { build } from 'esbuild'; import { readFileSync as r, writeFileSync, readdirSync } from 'fs';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, textureCompress, quantize, prune, dedup, flatten, join, unpartition } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';

// Real food scans: shrink each GLB in food/ and put it inside the page
const NAMES = ['teller', 'cevapcici', 'pljeskavica', 'reis', 'pommes', 'zwiebeln', 'ajvar', 'kraut', 'sopska'];
const dir = process.env.FOOD_DIR || 'food', out = process.env.OUT || '../index.html', scans = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  const name = file.slice(0, -4), want = name === 'teller' ? 60000 : 15000;
  if (!NAMES.includes(name)) throw new Error(`Unknown food "${file}". Use one of: ${NAMES.join(', ')}`);
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(`${dir}/${file}`);
  let tris = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices() || p.getAttribute('POSITION')).getCount() / 3;
  await doc.transform(dedup(), flatten(), join(), weld());
  if (tris > want) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / tris, error: .01 }));
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, resize: name === 'teller' ? [2048, 2048] : [1024, 1024] }), prune(), quantize(), unpartition());
  const glb = await new NodeIO().registerExtensions(ALL_EXTENSIONS).writeBinary(doc);
  scans[name] = Buffer.from(glb).toString('base64');
  console.log(`${file}: ${Math.round(tris)} triangles in, ${(glb.length / 1e6).toFixed(2)} MB out`);
}
// The loader is only bundled when there are scans
const scanModule = { name: 'scans', setup(b) {
  b.onResolve({ filter: /^scans$/ }, () => ({ path: 'scans', namespace: 'scans' }));
  b.onLoad({ filter: /.*/, namespace: 'scans' }, () => ({ resolveDir: process.cwd(), contents: Object.keys(scans).length
    ? `import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; const data = ${JSON.stringify(scans)};
       export const names = Object.keys(data); export const load = async (n) => (await new GLTFLoader().parseAsync(Uint8Array.from(atob(data[n]), (c) => c.charCodeAt(0)).buffer, '')).scene;`
    : 'export const names = []; export const load = null;' }));
} };
const js = (await build({ entryPoints: ['main.js'], bundle: true, plugins: [scanModule], loader: { '.webp': 'dataurl' }, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none' })).outputFiles[0].text.replaceAll('</script', '<\\/script');
const EXT = 'U+0100-02BA,U+1E00-1E9F,U+20A0-20C0', LAT = 'U+0000-00FF,U+2000-206F,U+20AC';
const f = (fam, file, w, u) => `@font-face{font-family:"${fam}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${r('node_modules/' + file).toString('base64')}) format("woff2");unicode-range:${u}}`;
const t = '@fontsource/tilt-warp/files/tilt-warp-', o = '@fontsource-variable/onest/files/onest-';
const css = [f('Tilt Warp', t + 'latin-400-normal.woff2', 400, LAT), f('Tilt Warp', t + 'latin-ext-400-normal.woff2', 400, EXT), f('Onest Variable', o + 'latin-wght-normal.woff2', '100 900', LAT), f('Onest Variable', o + 'latin-ext-wght-normal.woff2', '100 900', EXT)].join('\n');
writeFileSync(out, r('index.html', 'utf8').replace('/*FONTS*/', () => css).replace('/*JS*/', () => js));
