import fs from 'fs';import zlib from 'zlib';import sharp from 'sharp';import * as THREE from 'three';import {MeshoptSimplifier as S} from 'meshoptimizer';
await S.ready;const b=fs.readFileSync('m4.glb'),n=b.readUInt32LE(12),g=JSON.parse(b.slice(20,20+n)),o=28+n;
const acc=i=>{const a=g.accessors[i],v=g.bufferViews[a.bufferView],c={SCALAR:1,VEC2:2,VEC3:3}[a.type],st=v.byteStride||0,off=o+(v.byteOffset||0)+(a.byteOffset||0),sz=a.componentType==5126||a.componentType==5125?4:2,R=new (a.componentType==5126?Float32Array:Uint32Array)(a.count*c);
 for(let k=0;k<a.count;k++)for(let j=0;j<c;j++){const p=off+k*(st||sz*c)+j*sz;R[k*c+j]=a.componentType==5126?b.readFloatLE(p):sz==4?b.readUInt32LE(p):b.readUInt16LE(p)}return R};
const tex=[];for(let i=0;i<12;i++){const r=await sharp(`tx/${String(i).padStart(2,'0')}.png`).removeAlpha().raw().toBuffer({resolveWithObject:true});tex.push({d:r.data,w:r.info.width,h:r.info.height})}
const lin=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
// groups: 0 paint 1 parts 2 carbon 3 rim 4 tyre 5 glass 6 lens.  parts carry colour, roughness, metal
const D={ // material: [group, keep ratio, roughness, metal]
0:[1,.6,.45,0],1:[1,1,.35,.2],2:[0,1],3:[1,.6,.5,.3],4:[1,1,.7,.2],5:[1,.35,.75,0],6:[1,.6,.16,0],7:[6,.8],9:[1,1,.4,0],10:[1,1,.3,.8],11:[1,1,.2,0],12:[1,.4,.8,0],13:[1,.35,.8,0],14:[1,.6,.2,.5],15:[1,.5,.6,.2],16:[1,.7,.25,.3],17:[2,.9],18:[1,.6,.25,.1],19:[5,1],21:[1,.6,.15,.7],22:[0,1],23:[1,1,.6,0],24:[1,.8,.3,.3],25:[1,.7,.3,.2],26:[3,.75],27:[4,1]};
const root=new THREE.Matrix4(),sc=new THREE.Scene();const parts=[];
const walk=(i,M)=>{const N=g.nodes[i],m=M.clone();if(N.matrix)m.multiply(new THREE.Matrix4().fromArray(N.matrix));if(N.mesh!=null)for(const p of g.meshes[N.mesh].primitives)parts.push({p,m});for(const c of N.children||[])walk(c,m)};for(const r of g.scenes[0].nodes)walk(r,root);
const all=[];const B=new THREE.Box3(),V=new THREE.Vector3();
for(const {p,m} of parts){const P=acc(p.attributes.POSITION),N=acc(p.attributes.NORMAL),U=acc(p.attributes.TEXCOORD_0),I=acc(p.indices),nm=new THREE.Matrix3().getNormalMatrix(m);
 for(let i=0;i<P.length;i+=3){V.fromArray(P,i).applyMatrix4(m).toArray(P,i);if(p.material!=8&&p.material!=20)B.expandByPoint(V);V.fromArray(N,i).applyMatrix3(nm).normalize().toArray(N,i)}all.push({mt:p.material,P,N,U,I})}
const C=B.getCenter(new THREE.Vector3()),k=4.8/(B.max.z-B.min.z);console.log('size',B.getSize(new THREE.Vector3()).multiplyScalar(k).toArray());
for(const a of all)for(let i=0;i<a.P.length;i+=3){a.P[i]=(a.P[i]-C.x)*k;a.P[i+1]=(a.P[i+1]-B.min.y)*k;a.P[i+2]=(a.P[i+2]-C.z)*k}
// blank tyres and hubs (brand lettering), before anything is sampled
const NO=new Set([8,20]);
// raised model badges: boot and both side vents
const badge=(x,y,z)=>(x<-.32&&x>-.46&&y>.93&&y<.99&&z<-2.25&&z>-2.3)||(Math.abs(x)>.893&&Math.abs(x)<.925&&y>.685&&y<.715&&z>.995&&z<1.065);
for(const a of all)if(a.mt==0){const z=[];for(let t=0;t<a.I.length;t+=3)if(![0,1,2].every(j=>{const i=a.I[t+j]*3;return badge(a.P[i],a.P[i+1],a.P[i+2])}))z.push(a.I[t],a.I[t+1],a.I[t+2]);console.log('badge triangles removed',(a.I.length-z.length)/3);a.I=new Uint32Array(z)}
const G=[...Array(7)].map(()=>({P:[],N:[],U:[],C:[],R:[],I:[],r:[]}));
for(const a of all){if(NO.has(a.mt)||!D[a.mt])continue;const [gi,ratio,ro=.3,me=0]=D[a.mt]||[1,1,.3,0],q=G[gi],M=g.materials[a.mt].pbrMetallicRoughness||{},f=M.baseColorFactor||[1,1,1],T=M.baseColorTexture&&gi==1?tex[M.baseColorTexture.index]:null;
 const map=new Map(),idx=new Uint32Array(a.I.length),oP=[],oN=[],oU=[],oC=[];const texd=gi==2||gi==3||gi==4;
 // colour per triangle centre keeps swatches clean
 for(let t=0;t<a.I.length;t+=3){let c=[f[0],f[1],f[2]];if(T){let u=0,v=0;for(let j=0;j<3;j++){u+=a.U[a.I[t+j]*2]/3;v+=a.U[a.I[t+j]*2+1]/3}u-=Math.floor(u);v-=Math.floor(v);const e=(Math.min(T.h-1,v*T.h|0)*T.w+Math.min(T.w-1,u*T.w|0))*3;c=[0,1,2].map(j=>f[j]*lin(T.d[e+j]/255))}
  c=c.map(x=>Math.round(255*Math.sqrt(Math.min(1,x))));
  for(let j=0;j<3;j++){const i=a.I[t+j],K=[a.P[i*3],a.P[i*3+1],a.P[i*3+2]].map(x=>Math.round(x*5000)).join()+'|'+[0,1,2].map(j=>Math.round(a.N[i*3+j]*24)).join()+'|'+(texd?Math.round(a.U[i*2]*2048)+','+Math.round(a.U[i*2+1]*2048):gi==1?c.join():'');
   let w=map.get(K);if(w==null){w=oP.length/3;map.set(K,w);oP.push(a.P[i*3],a.P[i*3+1],a.P[i*3+2]);oN.push(a.N[i*3],a.N[i*3+1],a.N[i*3+2]);oU.push(a.U[i*2],a.U[i*2+1]);oC.push(...c)}idx[t+j]=w}}
 let I2=idx.filter(()=>1);{const z=[];for(let t=0;t<idx.length;t+=3)if(idx[t]!=idx[t+1]&&idx[t+1]!=idx[t+2]&&idx[t]!=idx[t+2])z.push(idx[t],idx[t+1],idx[t+2]);I2=new Uint32Array(z)}
 const n0=I2.length/3;if(ratio<1){const A=new Float32Array(oN);I2=S.simplifyWithAttributes(I2,new Float32Array(oP),3,A,3,[.4,.4,.4],null,Math.floor(I2.length*ratio/3)*3,.004/4.8*2.2)[0]}
 const base=q.P.length/3;for(const x of oP)q.P.push(x);for(const x of oN)q.N.push(x);for(const x of oU)q.U.push(x);for(const x of oC)q.C.push(x);for(let i=0;i<oP.length/3;i++)q.R.push(ro,me);for(const x of I2)q.I.push(x+base);console.log(a.mt,'->',gi,n0,I2.length/3)}
// ambient occlusion + hidden parts
const OP=[],OI=[];for(const gi of [0,1,2,3,4]){const q=G[gi],s=OP.length/3;for(const x of q.P)OP.push(x);for(const i of q.I)OI.push(i+s)}
const {Worker}=await import('worker_threads');const opA=new Float32Array(OP),oiA=new Uint32Array(OI);
for(const [gi,q] of G.entries()){const nv=q.P.length/3;q.AO=new Float32Array(nv);q.vis=new Uint8Array(nv);q.used=new Uint8Array(nv);for(const i of q.I)q.used[i]=1}
await Promise.all([0,1,2,3].map(w=>new Promise((ok,no)=>{const k=new Worker('./ao.mjs',{workerData:{w,opA,oiA,g:G.map(q=>({P:new Float32Array(q.P),N:new Float32Array(q.N),used:q.used}))}});k.on('error',no);k.on('message',m=>{m.forEach((r,gi)=>{for(let i=w;i<r.a.length;i+=4){G[gi].AO[i]=r.a[i];G[gi].vis[i]=r.v[i]}});ok()})})));
for(const [gi,q] of G.entries()){
 const z=[];for(let t=0;t<q.I.length;t+=3)if(q.vis[q.I[t]]||q.vis[q.I[t+1]]||q.vis[q.I[t+2]])z.push(q.I[t],q.I[t+1],q.I[t+2]);console.log('group',gi,'tris',q.I.length/3,'visible',z.length/3);q.I=z}
// dirt grid
const cell=.06,X0=-1.14,Y0=-.06,Z0=-2.52,NX=38,NY=26,NZ=84,GN=new Float32Array(NX*NY*NZ*4);
for(const gi of [0,1,2,3,4,5,6]){const q=G[gi];for(let t=0;t<q.I.length;t+=3){const a=[0,1,2].map(j=>new THREE.Vector3().fromArray(q.P,q.I[t+j]*3)),ar=new THREE.Vector3().subVectors(a[1],a[0]).cross(new THREE.Vector3().subVectors(a[2],a[0])).length()/2,ns=Math.min(4000,Math.ceil(ar/(.02*.02))+1);
 if(gi<5&&Math.max(...[0,1,2].map(j=>q.AO[q.I[t+j]]))<.12)continue;const no=new THREE.Vector3().fromArray(q.N,q.I[t]*3);
 for(let s=0;s<ns;s++){let u=((s+.5)*.754877666)%1,v=((s+.5)*.569840296)%1;if(u+v>1){u=1-u;v=1-v}V.copy(a[0]).multiplyScalar(1-u-v).addScaledVector(a[1],u).addScaledVector(a[2],v);
  const fx=(V.x-X0)/cell-.5,fy=(V.y-Y0)/cell-.5,fz=(V.z-Z0)/cell-.5;for(let c=0;c<8;c++){const x=Math.floor(fx)+(c&1),y=Math.floor(fy)+(c>>1&1),z=Math.floor(fz)+(c>>2);if(x<0||y<0||z<0||x>=NX||y>=NY||z>=NZ)continue;const e=(x+NX*(y+NY*z))*4,w=ar/ns;GN[e]+=no.x*w;GN[e+1]+=no.y*w;GN[e+2]+=no.z*w;GN[e+3]+=w}}}}
const vox=[];for(let e=0;e<NX*NY*NZ;e++)if(GN[e*4+3]>0){V.set(GN[e*4],GN[e*4+1],GN[e*4+2]);const l=V.length()/GN[e*4+3];V.normalize();if(l<.2)V.set(0,0,0);vox.push([e,...V.toArray(),GN[e*4+3]>8e-4&&l>.35?1:0])}console.log('voxels',vox.length,'counted',vox.filter(v=>v[4]).length);
// write: json head + blocks
const blocks=[],add=t=>{let l=blocks.reduce((s,x)=>s+x.length,0);let bf=Buffer.from(t.buffer,t.byteOffset,t.byteLength);const pad=(4-bf.length%4)%4;if(pad)bf=Buffer.concat([bf,Buffer.alloc(pad)]);blocks.push(bf);return [l,t.length]};
const lo=[-1.3,-.1,-2.6],sp=5.2,head={g:[],lo,sp,grid:[NX,NY,NZ,X0,Y0,Z0,cell]};let TT=0,VV=0;
for(const [gi,q] of G.entries()){const re=new Map(),ord=[],I=[];for(const i of q.I){if(!re.has(i)){re.set(i,ord.length);ord.push(i)}I.push(re.get(i))}const nv=ord.length;TT+=I.length/3;VV+=nv;
 // sorted planes gzip better
 const P=new Uint16Array(nv*3),N=new Int8Array(nv*4),Cc=new Uint8Array(nv*4),U=new Float32Array(nv*2);let us=1;const texd=gi>=2&&gi<=4;
 ord.forEach((i,j)=>{for(let c=0;c<3;c++){P[j+c*nv]=Math.round((q.P[i*3+c]-lo[c])/sp*65535);N[j+c*nv]=Math.round(q.N[i*3+c]*127)}N[j+3*nv]=Math.round(q.AO[i]*127);for(let c=0;c<3;c++)Cc[j+c*nv]=q.C[i*3+c];Cc[j+3*nv]=Math.round(q.R[i*2]*15)*16+Math.round(q.R[i*2+1]*15);U[j]=q.U[i*2];U[j+nv]=q.U[i*2+1]});
 for(let c=0;c<3;c++)for(let j=nv-1;j>0;j--)P[j+c*nv]-=P[j+c*nv-1];
 // indices as gap to the highest seen so far
 const X=new Uint32Array(I.length);let hi=0;I.forEach((i,j)=>{X[j]=hi-i;if(i==hi)hi++});const xl=new Uint8Array(X.length),xm=new Uint8Array(X.length),xh=new Uint8Array(X.length);X.forEach((x,j)=>{xl[j]=x&255;xm[j]=x>>8&255;xh[j]=x>>16});
 const pl=new Uint8Array(nv*3),ph=new Uint8Array(nv*3);P.forEach((x,j)=>{const z=((x<<1)^(x&32768?65535:0))&65535;pl[j]=z&255;ph[j]=z>>8});
 head.g.push({nv,ni:I.length,pl:add(pl)[0],ph:add(ph)[0],n:add(N)[0],c:gi==1?add(Cc)[0]:-1,u:texd?add(U)[0]:-1,xl:add(xl)[0],xm:add(xm)[0],xh:add(xh)[0]})}
const vi=new Uint32Array(vox.map(v=>v[0])),vn=new Int8Array(vox.length*4);vox.forEach((v,j)=>{vn[j*4]=v[1]*127;vn[j*4+1]=v[2]*127;vn[j*4+2]=v[3]*127;vn[j*4+3]=v[4]});head.vox=[vox.length,add(vi)[0],add(vn)[0]];
let H=Buffer.from(JSON.stringify(head));H=Buffer.concat([H,Buffer.alloc((4-(H.length+4)%4)%4,32)]);const L=Buffer.alloc(4);L.writeUInt32LE(H.length);const raw=Buffer.concat([L,H,...blocks]),gz=zlib.gzipSync(raw,{level:9});fs.writeFileSync(process.argv[2]||'m4.bin',gz);console.log('tris',TT,'verts',VV,'raw',raw.length,'gz',gz.length);
