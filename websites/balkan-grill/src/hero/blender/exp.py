import sys; sys.argv=['x']; from scn import *
B='/tmp/claude-0/s/783908026740/scratchpad/bk/'; 
for ob,nm in((teller,'teller'),):
    v=np.load(B+nm+'.npy'); M=round(float(np.percentile(v,99.7)),4); n=len(ob.data.vertices); q=np.ones((n,4),'f4'); o=ob.data.color_attributes.get('Color')
    if o:
        q=np.empty(len(o.data)*4,'f4'); o.data.foreach_get('color',q); q=q.reshape(-1,4)
        if o.domain=='CORNER': li=np.empty(len(q),int); ob.data.loops.foreach_get('vertex_index',li); t=np.zeros((n,4),'f4'); t[li]=q; q=t
        ob.data.color_attributes.remove(o)
    c=np.ones((n,4),'f4'); c[:,:3]=q[:,:3]*np.minimum(v/M,1)
    a=ob.data.color_attributes.new('Color','FLOAT_COLOR','POINT'); a.data.foreach_set('color',c.ravel()); ob.data.color_attributes.active_color=a; ob.data.color_attributes.render_color_index=0
for x in S.collection.all_objects: x.select_set(x.type=='MESH')
bpy.ops.export_scene.gltf(filepath=B+'hero_raw.glb',use_selection=True,export_materials='NONE',export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_active_vertex_color_when_no_material=True)
