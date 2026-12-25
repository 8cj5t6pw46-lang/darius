# usage: bake.py name[:res[:spp]] ... | export
import sys; args=sys.argv[1:]; from scn import *; import time
B='/tmp/claude-0/s/783908026740/scratchpad/bk/'
O={'wood':wood,'rug':rug,'plate':plate,'teller':teller}
S.cycles.max_bounces=3; S.render.bake.margin=12
def only(o):
    for x in S.collection.all_objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active=o
for a in args:
    if a=='export':
        for x in S.collection.all_objects: x.select_set(x.name in O)
        bpy.ops.export_scene.gltf(filepath=B+'hero_raw.glb',use_selection=True,export_materials='NONE',export_yup=True,export_normals=True); continue
    q=a.split(':'); o=O[q[0]]; W=int(q[1]); H=W*892//1536 if q[0]=='rug' else W; S.cycles.samples=int(q[2]); only(o); t=time.time()
    if q[0] in('reis','teller'):
        ca=o.data.color_attributes.new('lit','FLOAT_COLOR','POINT'); o.data.color_attributes.active_color=ca; bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},target='VERTEX_COLORS'); v=np.empty(len(o.data.vertices)*4,'f4'); ca.data.foreach_get('color',v); v=v.reshape(-1,4)
    else:
        n=o.data.materials[0].node_tree.nodes; im=bpy.data.images.new('b',W,H,float_buffer=True); im.colorspace_settings.name='Non-Color'; t_=n.new('ShaderNodeTexImage'); t_.image=im; n.active=t_
        bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},target='IMAGE_TEXTURES'); v=np.empty(W*H*4,'f4'); im.pixels.foreach_get(v); v=v.reshape(H,W,4)[::-1]
    np.save(B+q[0]+'.npy',v[...,:3]); print('BAKED',a,round(time.time()-t),v[...,:3].max(),np.percentile(v[...,:3],[1,50,99]),flush=True)
