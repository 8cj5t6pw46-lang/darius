# Balkan Grill hero: real scans on a photographed table, lit by a measured room. three (x,y,z) -> blender (x,-z,y)
import bpy, math, json, os, sys
import numpy as np
from mathutils import Vector
SRC=os.environ.get('SRC','/home/user/darius/websites/balkan-grill/src'); PH=os.environ.get('PH','/tmp/claude-0/s/783908026740/scratchpad/ph')
WOOD=os.environ.get('WOOD','dark_wooden_planks'); HDR=os.environ.get('HDR','lebombo_2k.hdr')
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'
def node(mat): mat.use_nodes=True; return mat.node_tree.nodes,mat.node_tree.links
def img(n,p,cs='sRGB'):
    t=n.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(p); t.image.colorspace_settings.name=cs; return t
def mk(name,V,F,UV,mat):
    m=bpy.data.meshes.new(name); m.from_pydata(V,[],F); u=m.uv_layers.new(name='UV'); li=np.empty(len(m.loops),int); m.loops.foreach_get('vertex_index',li); u.data.foreach_set('uv',np.asarray(UV)[li].ravel())
    m.shade_smooth(); o=bpy.data.objects.new(name,m); S.collection.objects.link(o); m.materials.append(mat); return o
smooth=lambda a,b,v:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
def grid(w,d,nx,ny,h):
    xs=np.linspace(-w/2,w/2,nx+1); ys=np.linspace(-d/2,d/2,ny+1); X,Y=np.meshgrid(xs,ys); Z=h(X,-Y)
    V=np.stack([X,Y,Z],-1).reshape(-1,3); UV=np.stack([X/w+.5,Y/d+.5],-1).reshape(-1,2)
    F=[(j*(nx+1)+i,j*(nx+1)+i+1,(j+1)*(nx+1)+i+1,(j+1)*(nx+1)+i) for j in range(ny) for i in range(nx)]
    return V.tolist(),F,UV
P=lambda n:n['Principled BSDF']
# wood
TILE=float(os.environ.get('TILE','18')); WW=84
m=bpy.data.materials.new('wood'); n,l=node(m); p=P(n)
tc=n.new('ShaderNodeTexCoord'); mp=n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(WW/TILE,)*3; l.new(tc.outputs['UV'],mp.inputs['Vector'])
c=img(n,f'{PH}/{WOOD}_Diffuse_2k.jpg'); r=img(n,f'{PH}/{WOOD}_Rough_2k.jpg','Non-Color'); nn=img(n,f'{PH}/{WOOD}_nor_gl_2k.jpg','Non-Color'); nm=n.new('ShaderNodeNormalMap')
for t in(c,r,nn): l.new(mp.outputs[0],t.inputs[0])
mxx=n.new('ShaderNodeVectorMath'); mxx.operation='MULTIPLY'; mxx.inputs[1].default_value=(.56,.50,.46); l.new(c.outputs[0],mxx.inputs[0]); l.new(mxx.outputs[0],p.inputs['Base Color']); l.new(r.outputs[0],p.inputs['Roughness']); l.new(nn.outputs[0],nm.inputs['Color']); l.new(nm.outputs[0],p.inputs['Normal'])
V,F,UV=grid(WW,WW,2,2,lambda x,z:0*x-.03); wood=mk('wood',V,F,UV,m)
# rug
food=json.load(open(f'{SRC}/photo/food.json')); RW=14.6; RD=RW*food['rug'][1]/food['rug'][0]
def rh(x,z):
    free=smooth(3.7,5.4,np.hypot(x/1.14,z)); e=np.maximum(smooth(5,7.3,abs(x)),smooth(2.8,4.3,abs(z)))
    return np.maximum(0,free*(.35+.65*e)*(.05+.07*np.sin(x*1.3+z*.9)*np.cos(z*1.7-x*.4)))
bpy.ops.wm.save_userpref if 0 else None
from PIL import Image
if not os.path.exists('/tmp/claude-0/s/783908026740/scratchpad/bk/rug.png'): Image.open(f'{SRC}/photo/rug.webp').save('/tmp/claude-0/s/783908026740/scratchpad/bk/rug.png')
m=bpy.data.materials.new('rug'); n,l=node(m); p=P(n); c=img(n,'/tmp/claude-0/s/783908026740/scratchpad/bk/rug.png'); b=n.new('ShaderNodeBump'); b.inputs['Strength'].default_value=.55; b.inputs['Distance'].default_value=.04
l.new(c.outputs[0],p.inputs['Base Color']); l.new(c.outputs[1],p.inputs['Alpha']); l.new(c.outputs[0],b.inputs['Height']); l.new(b.outputs[0],p.inputs['Normal']); p.inputs['Roughness'].default_value=1; p.inputs['Sheen Weight'].default_value=.15
V,F,UV=grid(RW,RD,120,72,rh); rug=mk('rug',V,F,UV,m)
# plate: turned profile; uv radius follows the profile so top and rim never overlap
prof=[(0,.05),(1.9,.05),(2.1,.05),(2.2,.0505),(2.3,.054),(2.42,.066),(2.55,.115),(2.7,.185),(2.9,.25),(3.12,.3),(3.32,.335),(3.36,.335),(3.385,.315),(3.37,.285),(3.3,.255),(2.9,.13),(2.6,.0),(2.42,-.08),(2.38,-.1),(2.3,-.1),(2.27,-.06),(0,-.06)]
def cat(q,k=6):
    q=np.array(q,float); out=[]
    for i in range(1,len(q)-2):
        a,b,c,d=q[i-1],q[i],q[i+1],q[i+2]
        if np.hypot(*(b-a))>3*np.hypot(*(c-b)): a=2*b-c
        if np.hypot(*(d-c))>3*np.hypot(*(c-b)): d=2*c-b
        for t in np.linspace(0,1,k,endpoint=False): out.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return [q[0]]+[np.array(x) for x in np.linspace(q[0],q[1],8)[1:-1]]+out+[q[-2],q[-1]]
pr=np.array(cat(prof)); top=int(np.argmax(pr[:,0])); L=np.r_[0,np.cumsum(np.hypot(*np.diff(pr,axis=0).T))]; s=np.where(L<=L[top],L/L[top]*.92,.92+(L-L[top])/(L[-1]-L[top])*.08)
SEG=160; a=np.arange(SEG+1)/SEG*2*np.pi; V=[];UV=[]
for (rr_,y),q in zip(pr,s):
    for t in a: V.append((rr_*math.cos(t)*1.14,rr_*math.sin(t),y+.11)); UV.append((.5+.5*q*math.cos(t),.5+.5*q*math.sin(t)))
F=[(i*(SEG+1)+j,(i+1)*(SEG+1)+j,(i+1)*(SEG+1)+j+1,i*(SEG+1)+j+1) for i in range(len(pr)-1) for j in range(SEG)]
m=bpy.data.materials.new('china'); n,l=node(m); p=P(n); p.inputs['Roughness'].default_value=.12; p.inputs['Coat Weight'].default_value=.4
u=n.new('ShaderNodeTexCoord'); vm=n.new('ShaderNodeVectorMath'); vm.operation='DISTANCE'; vm.inputs[1].default_value=(.5,.5,0); l.new(u.outputs['UV'],vm.inputs[0])
ramp=n.new('ShaderNodeValToRGB'); mul=n.new('ShaderNodeMath'); mul.operation='MULTIPLY'; mul.inputs[1].default_value=2; l.new(vm.outputs['Value'],mul.inputs[0]); l.new(mul.outputs[0],ramp.inputs[0]); l.new(ramp.outputs[0],p.inputs['Base Color'])
R2=lambda r:float(np.interp(r,pr[:top+1,0],s[:top+1])); W=(.83,.82,.79,1); B=(.018,.032,.135,1); e=.0012; el=ramp.color_ramp.elements; el[0].position=0; el[0].color=W; el[1].position=1; el[1].color=W
for r0,r1 in((3.045,3.075),(3.165,3.235)):
    for q,c_ in((R2(r0)-e,W),(R2(r0)+e,B),(R2(r1)-e,B),(R2(r1)+e,W)): x=el.new(q); x.color=c_
plate=mk('plate',V,F,UV,m)
# scans
SINK=float(os.environ.get('SINK','.09'))
def clean(o):
    # drop leftovers of the scanned plate (pale rags near the bottom) and loose crumbs
    import bmesh
    im=[t.image for t in o.data.materials[0].node_tree.nodes if t.type=='TEX_IMAGE'][0]; w_,h_=im.size; px=np.empty(w_*h_*4,'f4'); im.pixels.foreach_get(px); px=px.reshape(h_,w_,4)
    if im.is_float or px.max()<=1: pass
    b=bmesh.new(); b.from_mesh(o.data); uv=b.loops.layers.uv.active; zs=[v.co.z for v in b.verts]; z0,z1=min(zs),max(zs); bad=[]
    for f in b.faces:
        u=sum((l[uv].uv for l in f.loops),Vector((0,0)))/len(f.loops); c=px[min(h_-1,max(0,int(u.y*h_))),min(w_-1,max(0,int(u.x*w_))),:3]; hi,lo=c.max(),c.min(); s_=(hi-lo)/max(hi,1e-4); t=(f.calc_center_median().z-z0)/(z1-z0)
        if t<.45 and hi>.5 and s_<.3: bad.append(f)
    n=len(b.faces); bmesh.ops.delete(b,geom=bad,context='FACES')
    # pieces joined by position, since the scan is cut along its picture seams
    from collections import defaultdict
    par={}
    def fd(a):
        while par.setdefault(a,a)!=a: par[a]=par[par[a]]; a=par[a]
        return a
    key=lambda v:(round(v.co.x,4),round(v.co.y,4),round(v.co.z,4))
    for f in b.faces:
        k=[key(v) for v in f.verts]; r=fd(k[0]); [par.__setitem__(fd(x),r) for x in k[1:]]
    g=defaultdict(list); [g[fd(key(f.verts[0]))].append(f) for f in b.faces]; small=[f for x in g.values() if len(x)<250 for f in x]
    bmesh.ops.delete(b,geom=small,context='FACES'); bmesh.ops.delete(b,geom=[v for v in b.verts if not v.link_faces],context='VERTS'); # the original plate was curved: lay the cut edge of the scan flat, a little below our china
    cnt=defaultdict(int)
    for f in b.faces:
        k=[key(v) for v in f.verts]
        for x,y in zip(k,k[1:]+k[:1]): cnt[tuple(sorted((x,y)))]+=1
    E=np.array(sorted({p for e_,c in cnt.items() if c==1 for p in e_})); q=lambda P:np.stack([np.ones(len(P)),P[:,0],P[:,1],P[:,0]**2,P[:,0]*P[:,1],P[:,1]**2],1)
    use=np.ones(len(E),bool)
    for _ in range(6):
        cf_=np.linalg.lstsq(q(E[use]),E[use,2],rcond=None)[0]; rs=E[:,2]-q(E)@cf_; use=rs<.35*rs[use].std()+.02
    P_=np.array([v.co for v in b.verts]); fl=q(P_)@cf_; print('EDGE',len(E),use.sum(),'left over',np.percentile(rs,[1,25,50,75,99]).round(3),'curve',np.percentile(fl,[1,50,99]).round(3))
    nz=P_[:,2]-fl+.16-SINK+np.array([float(np.interp(math.hypot(p[0]/1.14,p[1]),[0,2.3,2.55,2.9,3.3],[0,0,.055,.19,.27])) for p in P_])
    # then settle each area by its own lowest edges, smoothly, so nothing hovers
    GX,GY=np.meshgrid(np.linspace(-3,3,31),np.linspace(-3,3,31)); lo=np.zeros(GX.shape)
    for i in np.ndindex(GX.shape):
        d=np.hypot(E[:,0]-GX[i],E[:,1]-GY[i]); r_=rs[d<max(.55,np.partition(d,25)[25])]; lo[i]=np.percentile(r_,22)
    ker=np.exp(-np.arange(-4,5)**2/2/1.6**2); ker/=ker.sum()
    for ax in(0,1): lo=np.apply_along_axis(lambda t:np.convolve(np.pad(t,4,'edge'),ker,'valid'),ax,lo)
    fx=np.clip((P_[:,0]+3)/6*30,0,29.999); fy=np.clip((P_[:,1]+3)/6*30,0,29.999); ix,iy=fx.astype(int),fy.astype(int); tx,ty=fx-ix,fy-iy
    nz-=lo[iy,ix]*(1-tx)*(1-ty)+lo[iy,ix+1]*tx*(1-ty)+lo[iy+1,ix]*(1-tx)*ty+lo[iy+1,ix+1]*tx*ty; print('SETTLE',lo.min().round(2),lo.max().round(2))
    for v,z in zip(b.verts,nz): v.co.z=z
    b.to_mesh(o.data); b.free(); o.data.update(); print('CLEAN',n,len(bad),len(small),sorted(map(len,g.values()))[-8:])
def scan(name,x,y,z,w,turn):
    old=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{SRC}/food/{name}.glb'); new=[o for o in bpy.data.objects if o not in old]; me=[o for o in new if o.type=='MESH']
    o=me[0]; bpy.context.view_layer.update(); o.data.transform(o.matrix_world); o.parent=None; o.matrix_world.identity(); o.name=name
    v=np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co',v); v=v.reshape(-1,3); lo,hi=v.min(0),v.max(0); k=w/max(hi[0]-lo[0],hi[1]-lo[1]); v=(v-[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2]])*k
    c,s_=math.cos(turn),math.sin(turn); v=np.stack([v[:,0]*c-v[:,1]*s_+x,v[:,0]*s_+v[:,1]*c-z,v[:,2]+y+.11],-1); o.data.vertices.foreach_set('co',v.ravel()); o.data.update()
    bpy.context.view_layer.objects.active=o; print(name,len(v),[x.name for x in o.data.color_attributes],[x.name for x in o.data.uv_layers],[t.type for t in o.data.materials[0].node_tree.nodes]); return o
teller=scan('teller',.05,.055-.17,.02,5.35,-2.75); clean(teller)
for o,ro in((teller,.42),):
    n,l=node(o.data.materials[0]); p=P(n)
    for k in('Roughness','Metallic'):
        for x in list(p.inputs[k].links): l.remove(x)
    p.inputs['Metallic'].default_value=0; p.inputs['Roughness'].default_value=ro; p.inputs['Subsurface Weight'].default_value=0
# light
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; n,l=w.node_tree.nodes,w.node_tree.links; e=n.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(f'{PH}/{HDR}'); mp=n.new('ShaderNodeMapping'); tc=n.new('ShaderNodeTexCoord'); l.new(tc.outputs['Generated'],mp.inputs[0]); l.new(mp.outputs[0],e.inputs[0]); l.new(e.outputs[0],n['Background'].inputs[0]); mp.inputs['Rotation'].default_value[2]=math.radians(float(os.environ.get('ROT','0'))); n['Background'].inputs[1].default_value=float(os.environ.get('ENV','.6'))
def area(pos,size,power,col):
    d=bpy.data.lights.new('a','AREA'); d.shape='RECTANGLE'; d.size,d.size_y=size; d.energy=power; d.color=col; o=bpy.data.objects.new('a',d); o.location=pos; o.rotation_euler=(-Vector(pos)).to_track_quat('-Z','Y').to_euler(); S.collection.objects.link(o)
area((-11,8,10),(7,5),float(os.environ.get('KEY','5200')),(1,.86,.7))
S.view_settings.view_transform='Standard'
def view(azi,pol,d,res,lx=0,ly=0):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); S.collection.objects.link(o); S.camera=o; o.location=(math.sin(azi)*math.sin(pol)*d,-math.cos(azi)*math.sin(pol)*d,math.cos(pol)*d); o.rotation_euler=(Vector((0,0,.1))-Vector(o.location)).to_track_quat('-Z','Y').to_euler()
    c.angle=2*math.atan(math.tan(math.radians(15))*res[0]/res[1]); S.render.resolution_x,S.render.resolution_y=res; c.shift_x=-lx; c.shift_y=ly*res[1]/res[0]
if __name__=='__main__':
    S.cycles.samples=int(os.environ.get('SPP','48')); S.cycles.use_denoising=True; view(-.3,.8,24,(1200,750),.235,0); S.render.filepath=sys.argv[1]; bpy.ops.render.render(write_still=True)
