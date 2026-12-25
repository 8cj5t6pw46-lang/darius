# Schreibt ../modell/: Formen und Punktlicht (szene.bin + szene.json), Lichtbilder und Oberflächen als webp
import sys, json, zlib; from szene import *; from PIL import Image; sys.argv = ['x']; import backen; from entrauschen import denoise
Z, M_ = BL+'/bk/', os.path.dirname(os.path.abspath(__file__))+'/../modell/'; os.makedirs(M_, exist_ok=True); lies = lambda n: np.load(Z+n+'.npy').astype('f4')
roh, kopf = bytearray(), {'teile': {}, 'licht': {}}
def lege(a):
    # Nachbarn ähneln sich: nur Unterschiede speichern, Spalte für Spalte und Byte für Byte, das packt sich viel kleiner
    a = a.reshape(len(a), -1); d = np.diff(a, axis=0, prepend=a[:1]*0); b = d.T.reshape(-1).view('u1').reshape(-1, a.itemsize); roh.extend(b.T.tobytes())
def quant(a, bits=65535): lo, hi = a.min(0), a.max(0); return np.round((a-lo)/np.maximum(hi-lo, 1e-9)*bits), [*map(float, lo)], [*map(float, hi-lo)]
enc = lambda x: np.where(x <= .0031308, x*12.92, 1.055*np.clip(x, 1e-9, None)**(1/2.4)-.055); rng = np.random.default_rng(1)
def webp(a, name, q): Image.fromarray(np.clip(np.round(a*255+rng.uniform(-.5, .5, a.shape)), 0, 255).astype('u1')).save(M_+name+'.webp', quality=q, method=6)
BILD = {'wand', 'kuppel', 'boden', 'theke', 'ziegel'}
glut = {'holz': np.clip(G, 0, 1), 'kohle': np.clip(KG, 0, 1)}
for o in STATISCH+[schaufel, pizza]:
    me, name = o.data, o.name; me.calc_loop_triangles(); nl = len(me.loops)
    if name in BILD: backen.lichtuv(o)
    li = np.empty(nl, int); me.loops.foreach_get('vertex_index', li); P = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    n = np.empty(nl*3); me.corner_normals.foreach_get('vector', n); n = np.round(n.reshape(-1, 3)*127)
    uvn = 'UV' if 'UV' in me.uv_layers else me.uv_layers[0].name; uv = np.empty(nl*2); me.uv_layers[uvn].data.foreach_get('uv', uv); uv, ulo, ud = quant(uv.reshape(-1, 2)); u2 = np.zeros((nl, 2))
    if name in BILD: u2 = np.empty(nl*2); me.uv_layers['LICHT'].data.foreach_get('uv', u2); u2 = np.round(np.clip(u2.reshape(-1, 2), 0, 1)*65535)
    row, ix, inv = np.unique(np.concatenate([li[:, None], n, uv, u2], 1).astype('i4'), axis=0, return_index=True, return_inverse=True); vi = li[ix]; t = np.empty(len(me.loop_triangles)*3, int); me.loop_triangles.foreach_get('loops', t); I = inv.ravel()[t]
    if name != 'pizza': I = I.reshape(-1, 3); I = I[np.argsort(I.min(1), kind='stable')].ravel()
    # Punkte in der Reihenfolge ihrer ersten Benutzung nummerieren
    alt, erst, I = np.unique(I, return_index=True, return_inverse=True); folge = np.argsort(erst); rang = np.argsort(folge); I = rang[I.ravel()]; ix = ix[alt[folge]]; row = row[alt[folge]]; vi = li[ix]
    pq, plo, pd = quant(P); T = {'n': len(vi), 'i': len(I), 'plo': plo, 'pd': pd, 'ulo': ulo, 'ud': ud}
    assert len(vi) < 65536; lege(I.astype('u2')); lege(pq[vi].astype('u2')); lege(n[ix].astype('i1')); lege(uv[ix].astype('u2'))
    if name in BILD: T['uv1'] = 1; lege(u2[ix].astype('u2'))
    if name != 'pizza':
        c = np.empty(len(P)*4, 'f4'); me.color_attributes['TON'].data.foreach_get('color', c); c = c.reshape(-1, 4); c[:, 3] = glut.get(name, np.zeros(len(P))); c[:, :3] = np.sqrt(np.clip(c[:, :3]/1.5, 0, 1)); T['ton'] = 1; lege(np.round(c[vi]*255).astype('u1'))
    sets = [f'{name}-{i}' for i in range(5)] if name in ('pizza', 'schaufel') else [] if name in BILD else [name+'-tag', name+'-feuer']
    if sets:
        L = [lies(s) for s in sets]
        if name == 'moertel': # zwischen den Ziegeln liegen viele Punkte ganz im Dunkeln: gleichmäßiges Licht statt schwarzer Fugen
            L[0][:], L[1][:] = [.42, .34, .26], [.05, .02, .006]; L[0][:len(V1)] = [.1, .08, .06]; L[1][:len(V1)] = [.9, .4, .12]
        T['m'] = [float(max(1e-3, np.percentile(l, 99.7))) for l in L]; T['l'] = len(L); [lege(np.round(np.sqrt(np.clip(l/m, 0, 1))*255)[vi].astype('u1')) for l, m in zip(L, T['m'])]
    else:
        T['m'] = []
        for a in ('tag', 'feuer')[:1 if name == 'wand' else 2]: v = denoise(lies(f'{name}-{a}')); m = float(max(1e-3, np.percentile(v, 99.8))); T['m'].append(m); webp(enc(np.clip(v/m, 0, 1)), f'{name}-{a}', 82)
    kopf['teile'][name] = T; print(name, T['n'], T['i']//3, np.round(T['m'], 2))
s = denoise(lies('schatten')); s = np.clip(s, 0, 1); h, w = s.shape[:2]; y, x = np.mgrid[:h, :w]; r = np.clip(np.minimum(np.minimum(x, w-1-x)/18, np.minimum(y, 1e9)/18), 0, 1)[..., None]; webp(1-(1-s)*r, 'schatten', 86)
json.dump(kopf, open(M_+'szene.json', 'w'), separators=(',', ':')); z = zlib.compress(bytes(roh), 9); open(M_+'szene.bin', 'wb').write(z); print('szene.bin', len(roh), len(z))
for a, n, g, q in (('medieval_blocks_05', 'wand', 1408, 74), ('medieval_wall_01', 'ziegel', 512, 74), ('large_red_bricks', 'kuppel', 768, 72), ('brick_floor_003', 'boden', 896, 74), ('wood', 'theke', 1408, 74), ('bark_brown_02', 'holz', 512, 72), ('oak_veneer_01', 'schaufel', 1024, 78)): Image.open(f'{BL}/ph/{a}_f.jpg').convert('RGB').resize((g, g), Image.LANCZOS).save(M_+n+'.webp', quality=q, method=6)
Image.open(BL+'/t1.png').save(M_+'pizza.webp', quality=88, method=6); Image.open(BL+'/t3.png').save(M_+'pizza-normal.webp', quality=62, method=6)
