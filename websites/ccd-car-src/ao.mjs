import {workerData as W,parentPort} from 'worker_threads';import * as THREE from 'three';import {MeshBVH} from 'three-mesh-bvh';
const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(W.opA.slice(),3));geo.setIndex(new THREE.BufferAttribute(W.oiA.slice(),1));const bvh=new MeshBVH(geo);
const dirs=[];for(let i=0;i<96;i++){const y=1-2*(i+.5)/96,r=Math.sqrt(1-y*y),a=i*2.399963;dirs.push(new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r))}
const ray=new THREE.Ray(),nn=new THREE.Vector3();
parentPort.postMessage(W.g.map((q,gi)=>{const nv=q.used.length,A=new Float32Array(nv),v=new Uint8Array(nv);for(let i=W.w;i<nv;i+=4){if(!q.used[i])continue;nn.fromArray(q.N,i*3);let s=0,w=0,back=0;for(const d of dirs){const c=d.dot(nn);ray.origin.fromArray(q.P,i*3).addScaledVector(nn,c>0?.004:-.004);ray.direction.copy(d);const h=bvh.raycastFirst(ray,2,.0005,3);if(!h)back++;if(c>0){w+=c;s+=c*(h?0:d.y<-.02?.35:1)}}A[i]=s/w;v[i]=back>1||gi>4?1:0}return {a:A,v}}));
