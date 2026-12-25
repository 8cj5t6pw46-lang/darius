// node pack.mjs in.glb hero/hero.glb : stores the Blender scene in compact numbers
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { weld, quantize, prune } from '@gltf-transform/functions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(process.argv[2]);
await doc.transform(weld(), quantize({ quantizePosition: 16, quantizeTexcoord: 14, quantizeColor: 12, quantizeNormal: 10 }), prune({ keepAttributes: true }));
await io.write(process.argv[3], doc); console.log(doc.getRoot().listNodes().map((n) => n.getName()).join(), doc.getRoot().listMeshes().map((m) => m.listPrimitives()[0].listSemantics().join('+')).join(' | '));
