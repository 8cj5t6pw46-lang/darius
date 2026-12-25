# Rustikaler Holzofen mit Pizza (Scan) auf der Schaufel. z zeigt nach oben, die Kamera steht bei -y.
import bpy, math, os, sys
import numpy as np
from mathutils import Vector, noise
BL = os.environ['BL']            # Arbeitsordner mit ph/ (Oberflächen, Raumlicht) und pizza.glb
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; rng = np.random.default_rng(3)
def bsdf(n): return next(x for x in n if x.type == 'BSDF_PRINCIPLED')
def stoff(name, tex=None, farbe=(1, 1, 1), normal=1.0, rau=.85):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; p = bsdf(n); p.inputs['Roughness'].default_value = rau
    if tex:
        uv = n.new('ShaderNodeUVMap'); uv.uv_map = 'UV'
        def bild(a, cs): t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{BL}/ph/{tex}_{a}.jpg'); t.image.colorspace_settings.name = cs; l.new(uv.outputs[0], t.inputs[0]); return t
        def mal(a, b=None, c=None):
            g = n.new('ShaderNodeMix'); g.data_type = 'RGBA'; g.blend_type = 'MULTIPLY'; g.inputs[0].default_value = 1; l.new(a, g.inputs[6])
            if b: l.new(b, g.inputs[7])
            else: g.inputs[7].default_value = (*c, 1)
            return g.outputs[2]
        a = n.new('ShaderNodeAttribute'); a.attribute_name = 'TON'; l.new(mal(mal(bild('f', 'sRGB').outputs[0], c=farbe), a.outputs['Color']), p.inputs['Base Color'])
        nm = n.new('ShaderNodeNormalMap'); nm.uv_map = 'UV'; nm.inputs[0].default_value = normal; l.new(bild('n', 'Non-Color').outputs[0], nm.inputs['Color']); l.new(nm.outputs[0], p.inputs['Normal'])
    return m
def netz(name, V, F, UV, m, TON=None, glatt=False):
    # UV und TON je Eckpunkt
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], [tuple(int(i) for i in f) for f in F]); li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li)
    me.uv_layers.new(name='UV').data.foreach_set('uv', np.asarray(UV, float)[li].ravel()); c = np.ones((len(V), 4), 'f4')
    if TON is not None: c[:, :3] = np.asarray(TON).reshape(len(V), -1)
    me.color_attributes.new('TON', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.ravel()); me.materials.append(m)
    if glatt: me.shade_smooth()
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); return o
def gitter(a, b, p): # a, b: Parameterwerte, p(s, t) -> Punkt
    V = np.array([p(s, t) for t in b for s in a]); n = len(a); return V, [(j*n+i, j*n+i+1, (j+1)*n+i+1, (j+1)*n+i) for j in range(len(b)-1) for i in range(n-1)]

A, H0, HB = 5.9, 1.9, 4.5        # halbe Breite der Öffnung, Höhe der geraden Seite, Höhe des Bogens darüber
TIEF, MY, RX, RY, RZ = 3.6, 14.5, 12.5, 12.5, 9.2
def bogen(w, aus=0): c, s = math.cos(w), math.sin(w); q = Vector((c/A, s/HB)).normalized(); return A*c+q.x*aus, H0+HB*s+q.y*aus
drin = lambda x, z, f=1.: (abs(x) < A*f and z < H0) or (z >= H0 and (x/(A*f))**2+((z-H0)/(HB*f))**2 < 1)
M = dict(wand=stoff('wand', 'medieval_blocks_05', (.92, .8, .68)), ziegel=stoff('ziegel', 'medieval_wall_01'), kuppel=stoff('kuppel', 'large_red_bricks', (.75, .62, .55)), boden=stoff('boden', 'brick_floor_003', (1.5, 1.3, 1.1)), theke=stoff('theke', 'wood', (.8, .68, .58)), holz=stoff('holz', 'bark_brown_02', (.8, .62, .5)), schaufel=stoff('schaufel', 'oak_veneer_01', (1, .86, .68), .6, .6))

# Wand aus Bruchstein mit Loch für den Bogen
a = np.linspace(-30, 30, 121); b = np.linspace(-1, 27, 57); V, F = gitter(a, b, lambda s, t: (s, 0, t)); F = [f for f in F if not all(drin(V[i][0], V[i][2], 1.12) for i in f)]
wand = netz('wand', V, F, np.stack([V[:, 0]/13+.13, V[:, 2]/13+.05], 1), M['wand'])

# Ziegel: Bogen vorn (steht etwas vor), Seiten, und der Tunnel dahinter
BV, BF, BU, BT = [], [], [], []
def stein(e, ton):
    # e: 8 Ecken (x, z unten/oben), leicht gebrochene Kanten über eine Fase
    e = np.array(e, float); c = e.mean(0); base = len(BV); ax = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]; off = rng.random(2); f = .09; P = {}; f0 = len(BF)
    nrm = [np.cross(e[q[1]]-e[q[0]], e[q[3]]-e[q[0]]) for q in ax]; nrm = [k/np.linalg.norm(k) for k in nrm]; nrm = [k if k@(e[list(q)].mean(0)-c) > 0 else -k for k, q in zip(nrm, ax)]
    for qi, q in enumerate(ax):
        m = e[list(q)].mean(0)
        for i in q:
            r = m-e[i]; p = e[i]+r/np.linalg.norm(r)*f*1.5; P[qi, i] = len(BV); BV.append(p+rng.normal(0, .012, 3)); d = np.argmax(abs(nrm[qi])); k = [j for j in range(3) if j != d]; BU.append((p[k]-c[k])/7+off); BT.append(ton)
        BF.append([P[qi, i] for i in q])
    for x in range(6):
        for y in range(x+1, 6):
            g = [i for i in ax[x] if i in ax[y]]
            if len(g) == 2: BF.append([P[x, g[0]], P[x, g[1]], P[y, g[1]], P[y, g[0]]])
    for i in range(8): BF.append([P[q, i] for q in range(6) if (q, i) in P])
    for j in range(f0, len(BF)): # alle Flächen nach außen drehen
        p = [BV[i] for i in BF[j]]
        if np.cross(p[1]-p[0], p[2]-p[0]) @ (np.mean(p, 0)-c) < 0: BF[j] = BF[j][::-1]
ziegelton = lambda s=1.: np.array([[.62, .27, .16], [.7, .33, .2], [.53, .21, .13], [.66, .36, .25], [.45, .19, .13]][rng.integers(5)])*rng.uniform(.85, 1.12)*s
N = 21; fuge = .035
for reihe, (y0, y1, dick) in enumerate(((-.55, .9, 1.55), (.95, 2.3, 1.5), (2.35, 3.7, 1.5), (3.75, 5.0, 1.5))):
    ruß = (1, .62, .42, .32)[reihe]; NN = N-(reihe % 2)
    for i in range(NN):
        w0, w1 = math.pi*i/NN+fuge/3, math.pi*(i+1)/NN-fuge/3; vor = rng.uniform(-.06, .06) if reihe == 0 else 0; d = dick+rng.uniform(-.07, .07)
        p = [bogen(w0), bogen(w1), bogen(w1, d), bogen(w0, d)]; stein([(x, y0+vor, z) for x, z in p]+[(x, y1, z) for x, z in p], ziegelton(ruß))
    for sgn in (-1, 1):
        for k in range(3):
            z0, z1 = H0*k/3+fuge, H0*(k+1)/3-fuge; vor = rng.uniform(-.06, .06) if reihe == 0 else 0; d = dick+rng.uniform(-.07, .07)
            p = [(sgn*A, z0), (sgn*A, z1), (sgn*(A+d), z1), (sgn*(A+d), z0)]; stein([(x, y0+vor, z) for x, z in p]+[(x, y1, z) for x, z in p], ziegelton(ruß))
ziegel = netz('ziegel', BV, BF, BU, M['ziegel'], BT)
# Mörtel hinter den Ziegeln, sonst sieht man durch die Fugen
w = np.r_[-.45, np.linspace(0, math.pi, 60), math.pi+.45]
def innen(s, aus): return bogen(s, aus) if 0 <= s <= math.pi else ((A+aus)*(1 if s < 0 else -1), 0)
V1, F1 = gitter(w, [0, 1], lambda s, t: (innen(s, .1)[0], -.42+t*5.3, innen(s, .1)[1])); V2, F2 = gitter(w, [0, 1], lambda s, t: (innen(s, .1+t*1.35)[0], -.42, innen(s, .1+t*1.35)[1])); V3, F3 = gitter(w, [0, 1], lambda s, t: (innen(s, 1.42)[0], -.42+t*.6, innen(s, 1.42)[1]))
VV = np.concatenate([V1, V2, V3]); FF = F1+[[i+len(V1) for i in f] for f in F2]+[[i+len(V1)+len(V2) for i in f] for f in F3]
def richte(f, i): # innen zur Mitte, vorn nach vorn, außen nach außen
    p = [VV[k] for k in f]; m = np.mean(p, 0); n = np.cross(p[1]-p[0], p[2]-p[0]); z = np.array([0, -1, 0]) if len(F1) <= i < len(F1)+len(F2) else (m-[0, m[1], H0-.5])*(-1 if i < len(F1) else 1); return f if n @ z > 0 else f[::-1]
FF = [richte(list(f), i) for i, f in enumerate(FF)]
moertel = netz('moertel', VV, FF, VV[:, [0, 2]]/6, M['ziegel'], np.where(VV[:, 1:2] > .2, .3, .75)*np.array([[1, .88, .74]]))

# Kuppel innen, nach oben hin verrußt
def dom(s, t): return RX*math.cos(t)*math.sin(s), MY-RY*math.cos(t)*math.cos(s), RZ*math.sin(t)
a = np.linspace(-math.pi, math.pi, 129); b = np.linspace(0, math.pi/2, 41); V, F = gitter(a, b, dom); F = [f for f in F if not (V[f[0]][1] < 9 and all(drin(V[i][0], V[i][2], 1.1) for i in f))]
UV = np.array([(s/math.pi*5, t/math.pi*5) for t in b for s in a]); hell = np.interp(V[:, 2], [0, 2, 6, 9.2], [.85, .7, .42, .3])*np.array([1+.35*noise.noise(Vector(v)*.45) for v in V])
kuppel = netz('kuppel', V, [f[::-1] for f in F], UV, M['kuppel'], np.repeat(hell[:, None], 3, 1), True)
V, F = gitter(np.linspace(-12.8, 12.8, 33), np.linspace(-1.3, 27.5, 37), lambda s, t: (s, t, 0)); F = [f for f in F if V[f[0]][1] > -.5 or True]
ton = np.interp(np.hypot(V[:, 0]+4, V[:, 1]-17.5), [2, 6, 11], [.3, .75, 1.])*np.array([1+.3*noise.noise(Vector(v)*.3) for v in V]); boden = netz('boden', V, F, V[:, :2]/9+.03, M['boden'], np.repeat(ton[:, None], 3, 1))
# Sims und Holztheke davor
pos = np.linspace(-30, 30, 3); V, F = gitter(pos, np.linspace(-34, -1.3, 3), lambda s, t: (s, t, -.12)); n0 = len(V); V = np.concatenate([V, V[-3:]+[0, 0, .12]]); F += [(n0-3+i, n0-2+i, n0+1+i, n0+i) for i in range(2)]
theke = netz('theke', V, F, np.stack([V[:, 0]/17+.5, V[:, 1]/17+.31+V[:, 2]*.05], 1), M['theke'])
V, F = gitter(np.linspace(-30, 30, 121), np.linspace(-1.3, -.02, 5), lambda s, t: (s, t, -.02)); sims = netz('sims', V, F, V[:, :2]/9, M['boden'])

# Holzscheite und Glut hinten links
FX, FY = -3.9, 17.6; HV, HF, HU, HT, G = [], [], [], [], []
def scheit(p, q, r, saat):
    p, q = np.array(p, float)+[1.7, .4, 0], np.array(q, float)+[1.7, .4, 0]; d = q-p; L = np.linalg.norm(d); d /= L; s = np.cross(d, [0, 0, 1.]); s /= np.linalg.norm(s); u = np.cross(s, d); n, m = 22, 20; b0 = len(HV)
    for j in range(m+1):
        for i in range(n+1):
            w = 2*math.pi*(i % n)/n; t = j/m; k = r*(1+.16*noise.noise(Vector((math.cos(w)*1.3, math.sin(w)*1.3, t*3+saat*7)))+.07*noise.noise(Vector((math.cos(w)*4, math.sin(w)*4, t*2+saat*3))))*(1 if 0 < j < m else .8)
            HV.append(p+d*L*t+(s*math.cos(w)+u*math.sin(w))*k); HU.append((i/n*.6+saat*.3, t*L/7)); kohle = 1-min(1, max(0, (np.hypot(*(HV[-1][:2]-[FX, FY]))-1.2)/2.4)); HT.append([.75*(1-kohle)+.05]*3); G.append(kohle)
    for j in range(m):
        for i in range(n): HF.append([b0+j*(n+1)+i, b0+j*(n+1)+i+1, b0+(j+1)*(n+1)+i+1, b0+(j+1)*(n+1)+i])
    for j, z in ((0, p), (m, q)):
        c = len(HV); HV.append(z); HU.append((.5, .5)); HT.append([.3, .2, .13]); G.append(G[b0+j*(n+1)]*.7)
        for i in range(n): HF.append([c, b0+j*(n+1)+i, b0+j*(n+1)+i+1])
for i, s in enumerate((((-9.2, 16.2, .55), (-2.6, 17.4, .6), .62), ((-7.6, 19.6, .6), (-4.2, 14.4, .75), .56), ((-8.4, 18.6, 1.5), (-3.2, 15.6, 1.45), .5), ((-5.2, 19.6, 1.2), (-6.4, 14.6, 1.75), .44), ((-7.7, 15.2, 1.1), (-4, 18.2, 2.3), .4))): scheit(*s, i+1)
holz = netz('holz', HV, HF, HU, M['holz'], HT, True)
KV, KF = [], []; bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2); ico = bpy.context.object; iv = np.array([v.co for v in ico.data.vertices]); jf = [tuple(p.vertices) for p in ico.data.polygons]; bpy.data.objects.remove(ico); KG = []
for i in range(150):
    r = abs(rng.normal(0, 2.1)); w = rng.uniform(0, 2*math.pi); g = rng.uniform(.16, .42)*(1.1 if r < 2 else .75); c = np.array([FX+r*math.cos(w)*1.25, FY+r*math.sin(w)*.8, g*.4+max(0, .5-r*.25)]); b0 = len(KV); q = rng.uniform(.7, 1.25, 3)
    for v in iv: p = c+v*q*g*(1+.35*noise.noise(Vector(v)*1.7+Vector((i, 0, 0)))); KV.append(p); KG.append(max(0, 1-r/4.6)*(.55+.9*noise.noise(Vector(p)*2.3)+.35*(1-max(0, v[2]))))
    KF += [[b0+k for k in f] for f in jf]
mk = stoff('kohle'); kohle = netz('kohle', KV, KF, np.zeros((len(KV), 2)), mk, None, True); bsdf(mk.node_tree.nodes).inputs['Base Color'].default_value = (.06, .05, .045, 1)

# Pizzaschaufel aus Holz: rundes Blatt, vorn dünner, langer Stiel
BLATT, STIEL = 3.95, .48
def umriss(y): # halbe Breite bei y (Blattmitte 0, Stiel nach -y)
    r = (abs(y)/3.95); rund = 3.95*max(0, 1-r**2.6)**(1/2.6) if r < 1 else 0
    return max(rund, STIEL+1.2*math.exp((y+3.6)*1.6) if y < -3.6 else STIEL) if y < 0 else rund
ys = np.r_[np.linspace(-30, -5.2, 14), np.linspace(-5, 3.95, 60)]; xs = np.linspace(-1, 1, 49); dicke = lambda y: float(np.interp(y, [-30, -5, -3.6, 3, 3.95], [.5, .4, .3, .3, .07]))
V, F = gitter(xs, ys, lambda s, t: (s*umriss(t), t, dicke(t)-.05*abs(s)**14*(1 if t > -5 else 2.5)-.2*max(0, 1-(s*s*umriss(t)**2+t*t)/9.5)**.5)); n0 = len(V); k = len(xs); V = np.concatenate([V, V*[1, 1, 0]]); m = len(ys); F2 = [tuple(i+n0 for i in f[::-1]) for f in F]
F = F+F2+[(j*k, (j+1)*k, (j+1)*k+n0, j*k+n0) for j in range(m-1)]+[((j+1)*k-1+n0, (j+2)*k-1+n0, (j+2)*k-1, (j+1)*k-1) for j in range(m-1)]
schaufel = netz('schaufel', V, F, np.stack([V[:, 0]/9+.4, V[:, 1]/9+.1], 1), M['schaufel'], None, False)

# Scan: nur die Pizza, das Brett des Scans bleibt weg
vorher = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=BL+'/pizza.glb'); bpy.context.view_layer.update(); neu = [o for o in bpy.data.objects if o not in vorher]
o = next(o for o in neu if o.type == 'MESH' and 'pizza' in o.data.materials[0].name.lower()); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world.identity()
for x in neu:
    if x is not o: bpy.data.objects.remove(x)
v = np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3); lo, hi = v.min(0), v.max(0); k = 6.9/max(hi[0]-lo[0], hi[1]-lo[1]); v = (v-[(lo[0]+hi[0])/2, (lo[1]+hi[1])/2, 0])*k
r = np.hypot(v[:, 0], v[:, 1]); rand = np.percentile(v[r > 3.1, 2], 2); v[:, 2] += .3-rand; print('Pizza z', v[:, 2].min().round(2), v[:, 2].max().round(2), 'Punkte', len(v))
g = math.radians(20); v = np.stack([v[:, 0]*math.cos(g)-v[:, 1]*math.sin(g), v[:, 0]*math.sin(g)+v[:, 1]*math.cos(g), v[:, 2]], -1); o.data.vertices.foreach_set('co', v.ravel()); o.data.update(); o.name = 'pizza'; pizza = o
n = pizza.data.materials[0].node_tree; p = bsdf(n.nodes)
for x in list(p.inputs['Metallic'].links): n.links.remove(x)
p.inputs['Metallic'].default_value = 0
STATISCH = [wand, ziegel, moertel, kuppel, boden, theke, sims, holz, kohle]
ORTE = [9.6, 5, 1, -3.2, -8.5]    # Mitte der Pizza an den gespeicherten Lichtstellen
def stelle(y): schaufel.location.y = pizza.location.y = y; schaufel.location.z = .06; pizza.location.z = .06

# Licht: Tag (dunkler Gastraum, Fenster links vorn) und Feuer
W = bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True; n, l = W.node_tree.nodes, W.node_tree.links
e = n.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(BL+'/ph/lebombo_2k.hdr'); l.new(e.outputs[0], n['Background'].inputs[0])
def lampe(art, pos, watt, farbe, r, ziel=None):
    d = bpy.data.lights.new('l', art); d.energy = watt; d.color = farbe; o = bpy.data.objects.new('l', d); o.location = pos; S.collection.objects.link(o)
    if art == 'AREA': d.shape = 'RECTANGLE'; d.size, d.size_y = r; o.rotation_euler = (Vector(ziel)-o.location).to_track_quat('-Z', 'Y').to_euler()
    else: d.shadow_soft_size = r
    return o
TAG = [lampe('AREA', (-15, -17, 17), 3900, (1, .84, .68), (6, 5), (1, -4, 1))]
FEUER = [lampe('POINT', (FX, FY-.2, 2.4), 7500, (1, .42, .12), .9), lampe('POINT', (FX+.5, FY-.6, 4.4), 6500, (1, .48, .16), 1.), lampe('POINT', (FX, FY-.4, .95), 1300, (1, .25, .05), 1.4)]
def licht(tag, feuer):
    n['Background'].inputs[1].default_value = .11*tag
    for x in TAG: x.hide_render = not tag
    for x in FEUER: x.hide_render = not feuer
S.view_settings.view_transform = 'Standard'
if __name__ == '__main__':
    aus = sys.argv[2] == 'aus'; stelle(ORTE[-1] if aus else ORTE[0]); licht(1, 1); res = (960, 600)
    for x in FEUER:
        if hasattr(x, 'visible_camera'): x.visible_camera = False
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); S.collection.objects.link(o); S.camera = o
    P, Z = ((0, -24, 15), (0, -5.5, 1.2)) if aus else ((0, -25, 8.5), (0, 0, 3.6)); o.location = P; o.rotation_euler = (Vector(Z)-Vector(P)).to_track_quat('-Z', 'Y').to_euler()
    c.angle = 2*math.atan(math.tan(math.radians(17))*res[0]/res[1]); c.shift_x = -.2; S.render.resolution_x, S.render.resolution_y = res
    S.cycles.samples = int(os.environ.get('SPP', '20')); S.cycles.use_denoising = True; S.cycles.max_bounces = 4; S.render.filepath = sys.argv[1]; bpy.ops.render.render(write_still=True)
