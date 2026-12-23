"""Cuts the photo sheets into the files the 3D scene uses.
Usage: python prepare.py meat.png sides.png rug.png    needs: pillow numpy scipy"""
import sys, json, base64, pathlib, numpy as np
from PIL import Image
from scipy import ndimage as nd
here = pathlib.Path(__file__).parent
out = {'foods': {}, 'strips': {}}

def cut(path, name):
    a = np.asarray(Image.open(path).convert('RGB')).astype(float)
    rg, b = a[..., :2].max(2), a[..., 2]
    alpha = np.clip(1 - (b - rg - 14) / 60, 0, 1)
    rgb = a.copy(); rgb[..., 2] = np.minimum(b, a[..., 1])      # remove blue spill
    core = nd.binary_erosion(alpha > .97, iterations=2)
    i = nd.distance_transform_edt(~core, return_distances=False, return_indices=True)
    full = rgb[i[0], i[1]]                                      # food colour runs past the edge
    Image.fromarray(np.dstack([full, alpha * 255]).clip(0, 255).astype('uint8'), 'RGBA').save(here / f'{name}.webp', quality=84, method=6, exact=True)
    out['w'], out['h'] = a.shape[1], a.shape[0]
    return alpha, full @ [.3, .59, .11]

def portion(name, alpha, lum, box):
    x0, y0, x1, y1 = box; m = alpha[y0:y1, x0:x1] > .5
    ys, xs = np.nonzero(m); cx, cy = (xs.min() + xs.max()) / 2 + x0, (ys.min() + ys.max()) / 2 + y0; r = max(np.ptp(xs), np.ptp(ys)) / 2
    outline = []
    for t in np.linspace(0, 2 * np.pi, 96, endpoint=False):
        d = np.arange(0, r * 1.1, .5); px = np.clip((cx + np.cos(t) * d).astype(int) - x0, 0, m.shape[1] - 1); py = np.clip((cy + np.sin(t) * d).astype(int) - y0, 0, m.shape[0] - 1)
        outline.append(round(float(d[m[py, px]].max() / r), 3))
    g = np.linspace(-1, 1, 64); gx, gy = np.meshgrid(cx + g * r, cy + g * r)
    f = nd.gaussian_filter(lum, r * .018) - nd.gaussian_filter(lum, r * .16)
    v = np.clip(nd.map_coordinates(f, [gy, gx], order=1, mode='nearest') / 90 + .5, 0, 1)
    out['foods'][name] = dict(cx=round(cx, 1), cy=round(cy, 1), r=round(r, 1), outline=outline, h=base64.b64encode((v * 255).astype('uint8').tobytes()).decode())

def strips(name, alpha, box):
    x0, y0, x1, y1 = box; lab, n = nd.label(nd.binary_opening(alpha[y0:y1, x0:x1] > .6, iterations=3)); res = []
    for s in nd.find_objects(lab):
        if s[0].stop - s[0].start > 150: res.append([s[1].start + x0, s[1].stop + x0, s[0].start + y0, s[0].stop + y0])
    out['strips'][name] = sorted(res); print(name, len(res), sorted(res))

al, lu = cut(sys.argv[1], 'meat')
portion('pljeskavica', al, lu, (0, 0, 826, 1024)); strips('cevapcici', al, (828, 60, 1536, 535)); strips('pommes', al, (828, 538, 1536, 1000))
al, lu = cut(sys.argv[2], 'sides')
for i, n in enumerate(['reis', 'ajvar', 'kraut', 'sopska', 'zwiebeln', 'petersilie']): portion(n, al, lu, (i % 3 * 512, [0, 512][i // 3], i % 3 * 512 + 512, [512, 1024][i // 3]))
rug = Image.open(sys.argv[3]); print('rug', rug.mode)
if rug.mode != 'RGBA':
    a = np.asarray(rug.convert('RGB')).astype(float); al = np.clip(1 - (a[..., 1] - np.maximum(a[..., 0], a[..., 2]) - 14) / 60, 0, 1); a[..., 1] = np.minimum(a[..., 1], np.maximum(a[..., 0], a[..., 2])); rug = Image.fromarray(np.dstack([a, al * 255]).astype('uint8'), 'RGBA')
box = Image.fromarray(((np.asarray(rug)[..., 3] > 100) * 255).astype('uint8')).getbbox(); rug = rug.crop(box); print(box, rug.size)
rug.save(here / 'rug.webp', quality=82, method=6, exact=True); out['rug'] = list(rug.size)
(here / 'food.json').write_text(json.dumps(out))
