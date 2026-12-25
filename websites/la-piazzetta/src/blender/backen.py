# Rechnet das Licht aus: backen.py <Aufgabe> ...   Bild:   name:breite:höhe:strahlen:tag|feuer   Punkte: name:p:strahlen:tag|feuer   bewegt:<nr>:strahlen   schatten
import sys; arg = sys.argv[1:]; from szene import *; import time
S.render.threads_mode = 'FIXED'; S.render.threads = int(os.environ.get('KERNE', '2')); S.cycles.max_bounces = 4; S.render.bake.margin = 6; Z = BL+'/bk/'; os.makedirs(Z, exist_ok=True)
N = {o.name: o for o in STATISCH+[schaufel, pizza]}
def lichtuv(o):
    me = o.data; v = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li)
    u = me.uv_layers.new(name='LICHT'); me.uv_layers.active = u; a, b = {'wand': (0, 2), 'boden': (0, 1), 'theke': (0, 1)}.get(o.name, (0, 0))
    if o.name == 'kuppel': q = np.empty(len(li)*2); me.uv_layers['UV'].data.foreach_get('uv', q); q = q.reshape(-1, 2)/[10, 2.5]+[.5, 0]
    elif o.name == 'ziegel':
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.2, island_margin=.003); bpy.ops.object.mode_set(mode='OBJECT'); return
    else: q = v[:, [a, b]]; q = ((q-q.min(0))/(q.max(0)-q.min(0)))[li]
    u.data.foreach_set('uv', q.ravel())
def nur(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def punkte(o, spp):
    S.cycles.samples = spp; nur(o); c = o.data.color_attributes.new('b', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
    v = np.empty(len(o.data.vertices)*4, 'f4'); o.data.color_attributes['b'].data.foreach_get('color', v); o.data.color_attributes.remove(o.data.color_attributes['b']); return v.reshape(-1, 4)[:, :3]
def bild(o, b, h, spp):
    S.cycles.samples = spp; nur(o); n = o.data.materials[0].node_tree.nodes; im = bpy.data.images.new('b', b, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; t = n.new('ShaderNodeTexImage'); t.image = im; n.active = t; o.data.uv_layers.active = o.data.uv_layers['LICHT']
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='IMAGE_TEXTURES'); v = np.empty(b*h*4, 'f4'); im.pixels.foreach_get(v); return v.reshape(h, b, 4)[::-1, :, :3]
for a in arg:
    t0 = time.time(); q = a.split(':'); bew = q[0] in ('bewegt', 'schatten'); schaufel.hide_render = pizza.hide_render = not bew
    if q[0] == 'bewegt':
        stelle(ORTE[int(q[1])]); licht(1, 1)
        for o in (pizza, schaufel) if q[-1] != 'schaufel' else (schaufel,): np.save(f'{Z}{o.name}-{q[1]}.npy', punkte(o, int(q[2])))
    elif q[0] == 'schatten':
        V, F = gitter([-7, 7], [-20, 6], lambda s, t: (s, t-8.5, -.1)); o = netz('fl', V, F, V[:, :2], stoff('fl')); o.data.uv_layers.new(name='LICHT').data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1]); theke.hide_render = True; licht(1, 0); stelle(-8.5); mit = bild(o, 224, 416, 256); schaufel.hide_render = pizza.hide_render = True; np.save(Z+'schatten.npy', mit/np.maximum(bild(o, 224, 416, 256), 1e-5))
    else:
        o = N[q[0]]; licht(q[-1] == 'tag', q[-1] == 'feuer')
        if q[1] == 'p': np.save(f'{Z}{q[0]}-{q[-1]}.npy', punkte(o, int(q[2])))
        else:
            if 'LICHT' not in o.data.uv_layers: lichtuv(o)
            np.save(f'{Z}{q[0]}-{q[-1]}.npy', bild(o, int(q[1]), int(q[2]), int(q[3])))
    print('FERTIG', a, round(time.time()-t0), flush=True)
