"""Macht aus dem Pizzafoto Textur, Umriss und Relief für die 3D-Pizza.
Aufruf: python3 vorbereiten.py    braucht: pillow numpy"""
import base64, io, json, pathlib
import numpy as np
from PIL import Image, ImageFilter
hier = pathlib.Path(__file__).parent
foto = Image.open(hier / '../img/pizza.jpg').convert('RGB')
foto = foto.resize((foto.width * 2, foto.height * 2), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 60, 2))
W, H = foto.size
M = np.array([810., 612.])                     # hier treffen sich die Schnitte
RAND = [(1150, 1130), (460, 1195), (125, 795), (255, 290), (555, 90), (930, 30), (1310, 265), (1435, 655)]  # Schnitte am Rand

weich = np.asarray(foto.filter(ImageFilter.GaussianBlur(3))).astype(float)
n, um = 180, []
for t in np.linspace(0, 2 * np.pi, n, endpoint=False):
    d = np.arange(555, 740, 1.); x = M[0] + np.cos(t) * d; y = M[1] + np.sin(t) * d
    p = weich[np.clip(y, 0, H - 1).astype(int), np.clip(x, 0, W - 1).astype(int)]
    kruste = (p[:, 0] - p[:, 2] > 38) & (x >= 0) & (y >= 0) & (x < W - 1) & (y < H - 1)
    lauf, r = 0, d[-1]
    for i in range(len(d)):
        lauf = 0 if kruste[i] else lauf + 1
        if lauf > 14: r = d[i - 14]; break
    um.append(r)
um = np.array(um)
um = np.array([np.median(np.take(um, range(i - 4, i + 5), mode='wrap')) for i in range(n)])
um = np.array([np.mean(np.take(um, range(i - 1, i + 2), mode='wrap')) for i in range(n)]) - 5
t = np.arange(n) * 2 * np.pi / n
px, py = M[0] + np.cos(t) * um, M[1] + np.sin(t) * um
mitte = [(px.min() + px.max()) / 2, (py.min() + py.max()) / 2]; radius = (np.ptp(px) + np.ptp(py)) / 4

# Relief: helle Stellen (Käse), Peperoni und Pilze stehen hoch
lum = lambda b: np.asarray(foto.filter(ImageFilter.GaussianBlur(b))).astype(float) @ [.3, .59, .11]
g = np.asarray(foto.filter(ImageFilter.GaussianBlur(7))).astype(float)
gruen = np.clip((g[..., 1] - g[..., 0] * .84) / 40, 0, 1) * np.clip((g[..., 1] - g[..., 2] - 35) / 40, 0, 1)
dunkel = np.clip((85 - lum(7)) / 45, 0, 1)
rel = np.clip(.4 + (lum(4) - lum(40)) / 420 + .5 * gruen + .28 * dunkel, 0, 1)
N = 192
rel = np.asarray(Image.fromarray((rel * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(4)).resize((N, N), Image.BOX))

foto.save(hier / 'pizza.webp', quality=74, method=6)
(hier / 'pizza.json').write_text(json.dumps(dict(w=W, h=H, m=M.tolist(), mitte=mitte, radius=radius, um=[round(float(v), 1) for v in um],
    schnitte=sorted(round(float(np.arctan2(y - M[1], x - M[0]) % (2 * np.pi)), 4) for x, y in RAND), n=N, relief=base64.b64encode(rel.tobytes()).decode())))
print(mitte, radius)
