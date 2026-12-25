// node shrink.mjs in.glb out.glb triangles: makes a big scan small enough for this repository
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, textureCompress, prune, dedup, flatten, join } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
const [src, out, want] = process.argv.slice(2), io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src);
await doc.transform(dedup(), flatten(), join());
for (const m of doc.getRoot().listMeshes()) for (const q of m.listPrimitives()) q.setAttribute('NORMAL', null); // more points can merge without them
await doc.transform(weld());
const p = doc.getRoot().listMeshes()[0].listPrimitives()[0], n = p.getIndices().getCount() / 3;
if (n > want) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / n, error: .1 }));
// Smooth normals, shared by all points at the same place so texture seams do not show
const q = doc.getRoot().listMeshes()[0].listPrimitives()[0], pos = q.getAttribute('POSITION').getArray(), ix = q.getIndices().getArray(), sum = new Map(), nor = new Float32Array(pos.length);
const key = (i) => `${Math.round(pos[i * 3] * 1e5)},${Math.round(pos[i * 3 + 1] * 1e5)},${Math.round(pos[i * 3 + 2] * 1e5)}`;
for (let t = 0; t < ix.length; t += 3) { const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]].map((i) => pos.subarray(i * 3, i * 3 + 3)), u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => c[k] - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  for (let k = 0; k < 3; k++) { const m = key(ix[t + k]), o = sum.get(m) || [0, 0, 0]; n.forEach((x, j) => { o[j] += x; }); sum.set(m, o); } }
for (let i = 0; i < pos.length / 3; i++) { const o = sum.get(key(i)) || [0, 1, 0], l = Math.hypot(...o) || 1; for (let k = 0; k < 3; k++) nor[i * 3 + k] = o[k] / l; }
q.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor).setBuffer(doc.getRoot().listBuffers()[0]));
await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88 }), prune());
await io.write(out, doc); console.log(out, n, '->', doc.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3);
