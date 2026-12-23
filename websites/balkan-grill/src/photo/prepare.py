"""Cuts the food photo sheet (blue background, 4x2 grid) into photo/food.webp and photo/food.json.
Usage: python prepare.py sheet.png    needs: pillow numpy scipy"""
import sys, json, base64, pathlib, numpy as np
from PIL import Image
from scipy import ndimage as nd
here = pathlib.Path(__file__).parent
a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float)
H, W, _ = a.shape
rg, b = a[..., :2].max(2), a[..., 2]
alpha = np.clip(1 - (b - rg - 18) / 60, 0, 1)
alpha[nd.binary_opening(alpha > .5, iterations=2) == 0] *= .0
rgb = a.copy(); rgb[..., 2] = np.minimum(b, rg)           # remove blue spill
idx = nd.distance_transform_edt(alpha < .97, return_distances=False, return_indices=True)
rgb = rgb[idx[0], idx[1]]                                  # food colour runs past the edge
lum = rgb @ [.3, .59, .11]
names = ['cevapcici', 'pljeskavica', 'pommes', 'reis', 'zwiebeln', 'ajvar', 'kraut', 'sopska']
out = {'w': W, 'h': H, 'foods': {}}
for i, n in enumerate(names):
    x0, y0 = i % 4 * W // 4, i // 4 * H // 2
    m = alpha[y0:y0 + H // 2, x0:x0 + W // 4] > .5
    lab, k = nd.label(nd.binary_dilation(m, iterations=6)); big = np.argmax(nd.sum(m, lab, range(1, k + 1))) + 1; m &= lab == big
    ys, xs = np.nonzero(m); cx, cy = (xs.min() + xs.max()) / 2 + x0, (ys.min() + ys.max()) / 2 + y0; r = max(np.ptp(xs), np.ptp(ys)) / 2
    outline = []
    for t in np.linspace(0, 2 * np.pi, 96, endpoint=False):
        d = np.arange(0, r * 1.1, .5); px = np.clip((cx + np.cos(t) * d).astype(int) - x0, 0, m.shape[1] - 1); py = np.clip((cy + np.sin(t) * d).astype(int) - y0, 0, m.shape[0] - 1)
        outline.append(round(float(d[m[py, px]].max() / r), 3))
    g = np.linspace(-1, 1, 64); gx, gy = np.meshgrid(cx + g * r, cy + g * r)
    f = nd.gaussian_filter(lum, r * .018) - nd.gaussian_filter(lum, r * .16)
    v = nd.map_coordinates(f, [gy, gx], order=1, mode='nearest'); v = np.clip(v / 45 * .5 + .5, 0, 1)
    out['foods'][n] = dict(cx=round(cx, 1), cy=round(cy, 1), r=round(r, 1), outline=outline, h=base64.b64encode((v * 255).astype('uint8').tobytes()).decode())
    print(n, round(cx), round(cy), round(r))
im = np.dstack([rgb, alpha * 255]).clip(0, 255).astype('uint8')
Image.fromarray(im, 'RGBA').save(here / 'food.webp', quality=88, method=6, exact=True)
(here / 'food.json').write_text(json.dumps(out))
