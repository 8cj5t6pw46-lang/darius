# Blender's own noise filter, made for stored light
import ctypes as C, numpy as np, glob, bpy, os
_l=C.CDLL(glob.glob(os.path.dirname(np.__file__)+'/../bpy/lib/libOpenImageDenoise.so.2')[0])
v=C.c_void_p
def sig(n,r,*a): f=getattr(_l,n); f.restype=r; f.argtypes=a; return f
newD=sig('oidnNewDevice',v,C.c_int); com=sig('oidnCommitDevice',None,v); newF=sig('oidnNewFilter',v,v,C.c_char_p); setI=sig('oidnSetSharedFilterImage',None,v,C.c_char_p,v,C.c_int,*[C.c_size_t]*5); cf=sig('oidnCommitFilter',None,v); ex=sig('oidnExecuteFilter',None,v); err=sig('oidnGetDeviceError',C.c_int,v,C.POINTER(C.c_char_p))
def denoise(a):
    a=np.ascontiguousarray(a,'f4').copy(); o=np.zeros_like(a); h,w=a.shape[:2]; d=newD(1); com(d); f=newF(d,b'RT'); sig('oidnSetFilterBool',None,v,C.c_char_p,C.c_bool)(f,b'hdr',True)
    for n,x in((b'color',a),(b'output',o)): setI(f,n,x.ctypes.data,3,w,h,0,0,0)
    cf(f); ex(f); m=C.c_char_p(); assert err(d,C.byref(m))==0,m.value; return np.maximum(o,0)
