import sys; sys.argv=['x']; from scn import *
B='/tmp/claude-0/s/783908026740/scratchpad/bk/'
json.dump([[R2(3.045),R2(3.075)],[R2(3.165),R2(3.235)]],open(B+'rings.json','w'))
im=bpy.data.images.load(f'{PH}/{HDR}',check_existing=False); W,H=im.size; v=np.empty(W*H*4,'f4'); im.pixels.foreach_get(v); v=v.reshape(H,W,4)[::-1,:,:3]; k=W//256; v=v.reshape(128,k,256,k,3).mean((1,3))*.6
v=np.roll(v,128,1) # three.js looks at the picture half a turn further
u=(np.arange(256)+.5)/256; t=(np.arange(128)+.5)/128; U,T=np.meshgrid(u,t); ph=(U-.5)*2*np.pi; th=T*np.pi; D=np.stack([np.sin(th)*np.cos(ph),np.cos(th),np.sin(th)*np.sin(ph)],-1)
p=np.array([-11.,10,-8]); r=np.linalg.norm(p); d=p/r; a=np.cross([0,1,0],d);a/=np.linalg.norm(a);b=np.cross(d,a); c=D@d; X=np.where(c>.1,(D@a)/np.maximum(c,.1)*r,99);Y=np.where(c>.1,(D@b)/np.maximum(c,.1)*r,99)
v[(abs(X)<3.5)&(abs(Y)<2.5)]+=np.array([1,.86,.7])*5200/(35*np.pi); np.save(B+'env.npy',v)
