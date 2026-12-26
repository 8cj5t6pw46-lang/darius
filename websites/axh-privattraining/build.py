#!/usr/bin/env python3
"""Baut die fertige Seite: python3 build.py

Holt Logo und Trainerfotos von axh-socceracademy.de, schneidet sie zu und
schreibt alles in eine einzige Datei: dist/index.html.
Fotos und Logo gehören der AxH Socceracademy und liegen deshalb bewusst
nicht in diesem öffentlichen Repository (dist/ und quelle/ sind git-ignoriert).
"""
import base64, io, re, urllib.request
from pathlib import Path
from PIL import Image, ImageOps

HIER = Path(__file__).parent
QUELLE, DIST = HIER / "quelle", HIER / "dist"
BASIS = "https://axh-socceracademy.de/"

# Datei, Kopfmitte x, Kopfmitte y, Höhe des Ausschnitts (Anteile am Original)
TRAINER = {
    "arman": ("uploads/trainer/trainer_1784230019_263.jpg", .515, .275, .74),
    "hussain": ("uploads/trainer/trainer_1784230036_889.jpg", .51, .30, .78),
    "emre": ("uploads/trainer/trainer_1784203893_246.jpg", .49, .27, .93),
    "darius": ("uploads/trainer/trainer_1784203869_703.jpg", .52, .225, .82),
    "kenan": ("uploads/trainer/trainer_1784203883_769.jpg", .50, .29, .88),
    "marc-noah": ("uploads/trainer/trainer_1784203812_301.jpg", .51, .25, .95),
}


def hole(pfad):
    ziel = QUELLE / Path(pfad).name
    if not ziel.exists():
        QUELLE.mkdir(exist_ok=True)
        with urllib.request.urlopen(BASIS + pfad, timeout=40) as r:
            ziel.write_bytes(r.read())
    return ziel


def data(roh, typ):
    return f"data:{typ};base64," + base64.b64encode(roh).decode()


def webp(bild, q):
    puffer = io.BytesIO()
    bild.save(puffer, "WEBP", quality=q, method=6)
    return data(puffer.getvalue(), "image/webp")


def trainerfoto(pfad, x, y, h):
    b = ImageOps.exif_transpose(Image.open(hole(pfad))).convert("RGB")
    hoehe = h * b.height
    breite = min(hoehe * .84, b.width)
    links = min(max(x * b.width - breite / 2, 0), b.width - breite)
    oben = min(max(y * b.height - hoehe * .30, 0), b.height - hoehe)
    b = b.crop([round(v) for v in (links, oben, links + breite, oben + hoehe)])
    return webp(b.resize((588, 700), Image.LANCZOS), 80)


bilder = {f"img/{n}.webp": trainerfoto(*w) for n, w in TRAINER.items()}
logo = Image.open(hole("assets/img/logo.png")).convert("RGBA")
bilder["img/logo.webp"] = webp(logo.crop(logo.getbbox()).resize((560, 392), Image.LANCZOS), 90)

seite = (HIER / "index.html").read_text("utf-8")
for name, uri in bilder.items():
    assert name in seite, f"{name} wird auf der Seite nicht benutzt"
    seite = seite.replace(name, uri)
seite = re.sub(r"fonts/[\w-]+\.woff2", lambda m: data((HIER / m[0]).read_bytes(), "font/woff2"), seite)
DIST.mkdir(exist_ok=True)
(DIST / "index.html").write_text(seite, "utf-8")
print("dist/index.html", len(seite) // 1024, "KB")
