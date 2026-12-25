from dn import denoise
import numpy as np, json, sys, io
from PIL import Image, ImageFilter
B='/tmp/claude-0/s/783908026740/scratchpad/bk/';PH='/tmp/claude-0/s/783908026740/scratchpad/ph/';SRC='/home/user/darius/websites/balkan-grill/src/';H=SRC+'hero/'
enc=lambda x:np.where(x<=.0031308,x*12.92,1.055*np.clip(x,1e-9,None)**(1/2.4)-.055)
rng=np.random.default_rng(1); L={}
def blur(v,s):
    k=np.exp(-np.arange(-4,5)**2/2/s/s);k/=k.sum()
    for ax in(0,1): v=np.apply_along_axis(lambda a:np.convolve(np.pad(a,4,'edge'),k,'valid'),ax,v)
    return v
for n,s in(('wood',.5),('rug',.0),('plate',.5)):
    v=np.load(B+n+'.npy').astype('f8'); v=denoise(v).astype('f8'); m=float(np.percentile(v,99.7)); v=np.minimum(v,m); v=blur(v,s) if s else v; L[n]=round(m,4)
    q=enc(v/m)*255+rng.uniform(-.5,.5,v.shape); Image.fromarray(np.clip(np.round(q),0,255).astype('u1')).save(H+n+'-light.webp',quality=88,method=6)
for n in('teller',): L[n]=round(float(np.percentile(np.load(B+n+'.npy'),99.7)),4)
json.dump(L,open(H+'light.json','w')); print(L)
if len(sys.argv)>1:
    Image.open(PH+'dark_wooden_planks_Diffuse_2k.jpg').resize((1536,1536),Image.LANCZOS).save(H+'wood.webp',quality=80,method=6)
    # china with two blue lines
    sys.path.insert(0,'/x'); N=2048; g=(np.arange(N*2)+.5)/(N*2)-.5; rr=2*np.hypot(*np.meshgrid(g,g)); R=json.load(open(B+'rings.json')); c=np.full((N*2,N*2,3),(.83,.82,.79)); 
    for a,b in R: c[(rr>a)&(rr<b)]=(.018,.032,.135)
    c=c.reshape(N,2,N,2,3).mean((1,3)); Image.fromarray((enc(c)*255).round().astype('u1')).save(H+'plate.webp',quality=90,method=6)
    # room picture for reflections, with the window light painted in
    import subprocess; e=np.load(B+'env.npy'); print(e.shape,e.max())
    with open(H+'room.hdr','wb') as f:
        h,w=e.shape[:2]; f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n'%(h,w)); m=e.max(-1); ex=np.ceil(np.log2(np.maximum(m,1e-9))); sc=256/2.0**ex; out=np.zeros((h,w,4),'u1'); out[...,:3]=np.clip(e*sc[...,None],0,255); out[...,3]=np.clip(ex+128,0,255); f.write(out.tobytes())
