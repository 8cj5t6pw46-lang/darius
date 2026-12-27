#!/usr/bin/env python3
"""Baut die fertige Seite: python3 build.py

Holt Logo und Trainerfotos von axh-socceracademy.de, schneidet sie zu und
baut daraus dist/ (die Website) und vorschau/index.html (zum Zeigen, ohne Server).
Fotos und Logo gehören der AxH Socceracademy und liegen deshalb bewusst
nicht in diesem öffentlichen Repository (dist/, vorschau/ und quelle/ sind git-ignoriert).
"""
import base64, io, json, re, shutil, subprocess, urllib.request
from html import escape
from pathlib import Path
from PIL import Image, ImageOps

HIER = Path(__file__).parent
QUELLE, DIST = HIER / "quelle", HIER / "dist"
BASIS = "https://axh-socceracademy.de/"

# Datei, Kopfmitte x, Kopfmitte y, Höhe des Ausschnitts (Anteile am Original)
TRAINER = {
    "arman": ("uploads/trainer/trainer_1784230019_263.jpg", .515, .275, .74),
    "hussain": ("uploads/trainer/trainer_1784230036_889.jpg", .51, .30, .78),
    "darius": ("uploads/trainer/trainer_1784203869_703.jpg", .52, .225, .82),
}

# Sponsoren im Laufband, dieselben wie auf axh-socceracademy.de
SPONSOREN = {"teamsport": 1781784618, "hummel": 1781786626, "ds-webwerk": 1784234328, "groundup": 1781786655, "resq": 1781786667, "kvi": 1784235780, "ayhan": 1787582363, "athereon": 1787582113}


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
    return puffer.getvalue()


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
for name, nr in SPONSOREN.items():
    b = Image.open(hole(f"uploads/sponsoren/sponsor_{nr}.png")).convert("RGBA")
    b.thumbnail((690, 200), Image.LANCZOS)
    bilder[f"img/sponsor-{name}.webp"] = webp(b, 88)
    grau = b.convert("LA").convert("RGBA")
    grau.putalpha(b.getchannel("A").point(lambda a: round(a * .82)))
    bilder[f"img/sponsor-{name}-grau.webp"] = webp(grau, 88)
# Vereine mit Wappen für die Suche (kommen aus vereine.py, auch sie liegen nicht im Repository)
liste = QUELLE / "vereine.json"
vereine = json.loads(liste.read_text("utf-8")) if liste.exists() else []
if not vereine:
    print("Achtung: keine Vereine da. Erst python3 vereine.py laufen lassen.")
logik = (HIER / "lib/logik.js").read_text("utf-8")
woche = (HIER / "lib/woche.js").read_text("utf-8")
SCHRIFT = r"fonts/[\w-]+\.woff2"


def schreibe(name, seite):
    for pfad in bilder:
        seite = seite.replace(f'src="{pfad}"', f'src="/{pfad}"')
    seite = re.sub(SCHRIFT, lambda m: "/" + m[0], seite).replace("'./logik.js'", "'/logik.js'").replace("'./woche.js'", "'/woche.js'")
    (DIST / name).write_text(seite, "utf-8")


shutil.rmtree(DIST, ignore_errors=True)
(DIST / "img").mkdir(parents=True)
shutil.copytree(HIER / "fonts", DIST / "fonts")
for pfad, roh in bilder.items():
    (DIST / pfad).write_bytes(roh)
(DIST / "logik.js").write_text(logik, "utf-8")
(DIST / "woche.js").write_text(woche, "utf-8")
(DIST / "vereine.json").write_text(json.dumps([{k: v[k] for k in "nol" if k in v} for v in vereine], ensure_ascii=False, separators=(",", ":")), "utf-8")
if (QUELLE / "wappen").exists():
    shutil.copytree(QUELLE / "wappen", DIST / "wappen")
karte = (HIER / "karte3d/karte3d.min.js").read_text("utf-8")
(DIST / "karte3d.js").write_text(karte, "utf-8")
index = (HIER / "index.html").read_text("utf-8")
# Foto hinter dem Kopf der Spielerprofile: quelle/profil.jpg (liegt nicht im Repository)
foto = QUELLE / "profil.jpg"
if foto.exists():
    f = Image.open(foto).convert("RGB")
    f = f.crop((4, 6, f.width, f.height - 6))  # dunkler Rand vom Bildschirmfoto
    bilder["img/profil.webp"] = webp(f, 82)
    (DIST / "img/profil.webp").write_bytes(bilder["img/profil.webp"])
    index = index.replace("<!--PROFILFOTO-->", f'<img class="bandBild" src="img/profil.webp" width="{f.width}" height="{f.height}" alt="">')
# Hintergrundvideo: quelle/start.mp4 (liegt nicht im Repository). Ohne Ton, klein gerechnet, höchstens 20 Sekunden.
# Gebraucht wird ein ruhiger Schnitt (stehende Kamera, leichte Zeitlupe, weiche Blenden, Ende geht in den Anfang über).
film = QUELLE / "start.mp4"
if film.exists():
    klein, stand = QUELLE / "start-klein.mp4", QUELLE / "start-klein.jpg"
    if not klein.exists() or klein.stat().st_mtime < film.stat().st_mtime:
        ff = ["ffmpeg", "-v", "error", "-y"]
        subprocess.run([*ff, "-i", film, "-t", "20", "-an", "-vf", "scale='min(720,iw)':-2", "-c:v", "libx264", "-crf", "27", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", klein], check=True)
        subprocess.run([*ff, "-i", klein, "-frames:v", "1", "-q:v", "4", stand], check=True)
    index = index.replace('<section class="start"', '<section class="start mitFilm" style="background:#0c0f0d url(/img/start.jpg) center/cover"').replace("<!--FILM-->", '<video class="film" muted loop playsinline preload="none" aria-hidden="true" tabindex="-1" poster="/img/start.jpg" data-src="/img/start.mp4"></video>')
    shutil.copy(klein, DIST / "img/start.mp4")
    shutil.copy(stand, DIST / "img/start.jpg")
schreibe("index.html", index)
schreibe("profil.html", (HIER / "profil.html").read_text("utf-8"))
schreibe("verwaltung.html", (HIER / "verwaltung.html").read_text("utf-8"))
vorlage = (HIER / "recht/vorlage.html").read_text("utf-8")
nennung = [f'{escape(v["n"])}: {escape(v["c"][0]) or "siehe Quelle"}, <a href="{escape(v["c"][2])}">{escape(v["c"][1])}</a>' for v in vereine if "c" in v]
recht = {}
for name, titel in {"impressum": "Impressum", "datenschutz": "Datenschutz", "agb": "AGB"}.items():
    recht[name] = vorlage.replace("{{titel}}", titel).replace("{{inhalt}}", (HIER / f"recht/{name}.html").read_text("utf-8")).replace("{{wappen}}", "<br>".join(nennung) or "Keine.")
    schreibe(name + ".html", recht[name])
schreibe("404.html", vorlage.replace("{{titel}}", "Seite nicht gefunden").replace('href="./"', 'href="/"').replace("{{inhalt}}", '<h1>Seite nicht gefunden</h1><p>Diese Adresse gibt es hier nicht. <a href="/">Zur Startseite</a></p>'))
(DIST / "_headers").write_text("""/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
""", "utf-8")


# Vorschau: alles in einer Datei, mit Beispielpreisen und ohne Server
def einbetten(seite):
    for pfad, roh in bilder.items():
        seite = seite.replace(pfad, data(roh, "image/webp"))
    return re.sub(SCHRIFT, lambda m: data((HIER / m[0]).read_bytes(), "font/woff2"), seite)


def mit_bild(v):
    b = QUELLE / "wappen" / (v.get("l", "") + ".webp")
    v = {k: x for k, x in v.items() if k != "c"}
    return {**v, "l": data(b.read_bytes(), "image/webp")} if v.get("l") and b.exists() else v


demo = "globalThis.VEREINE=" + json.dumps([mit_bild(v) for v in vereine], ensure_ascii=False) + ";\n" + (HIER / "test/vorschau.js").read_text("utf-8")
alles = re.sub(r"(?m)^export ", "", logik + re.sub(r"(?m)^import .*\n", "", woche)) + demo


def ohne_server(seite):
    return re.sub(r"/\*LOGIK\*/.*?/\*ENDE\*/", lambda m: alles, seite, flags=re.S)


v = ohne_server(index)
v = v.replace('<script type="module">', "<script>" + karte + "</script>\n<script type=\"module\">")
v = v.replace(' href="agb"', ' href="https://axh-socceracademy.de/agb.php"').replace(' href="datenschutz"', ' href="https://axh-socceracademy.de/datenschutz.php"').replace(' href="impressum"', ' href="https://axh-socceracademy.de/impressum.php"')
v = v.replace('<header class="kopf">', '<p style="margin:0;padding:10px 20px;background:#ffb02e;color:#0c0f0d;font-weight:600;text-align:center">Vorschau: Preise, Zeiten und Orte sind Beispiele. Es wird nichts wirklich gebucht.</p>\n<header class="kopf">')
if film.exists():
    # Vorschau: bewegtes Bild statt Video, das läuft auch in der Dateiansicht der Claude-App und im Stromsparmodus.
    # Klein halten: Bei 1,9 MB zeigt die App die Seite, bei 7 MB nur noch den Quelltext.
    mini = QUELLE / "start-vorschau.webp"
    if not mini.exists() or mini.stat().st_mtime < klein.stat().st_mtime:
        # Jedes Bild ganz speichern (kmax=1). Teilbilder ergeben bei dieser Größe flimmernde Klötze.
        roh = subprocess.run(["ffmpeg", "-v", "error", "-i", klein, "-vf", "fps=10,scale=180:320,gblur=sigma=1.2", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], check=True, capture_output=True).stdout
        n = 180 * 320 * 3
        b = [Image.frombytes("RGB", (180, 320), roh[i:i + n]) for i in range(0, len(roh), n)]
        b[0].save(mini, save_all=True, append_images=b[1:], duration=100, loop=0, quality=52, method=6, kmin=0, kmax=1)
    v = re.sub(r'<video class="film".*?</video>', lambda m: f'<img class="film" alt="" src="{data(mini.read_bytes(), "image/webp")}">', v)
    v = v.replace(" url(/img/start.jpg) center/cover", "")
    v = re.sub(r'<source media="\(hover:hover\)"[^>]*>', "", v)  # Vorschau: graue Logos reichen, die Datei muss klein bleiben
    bilder["img/logo.webp"] = webp(Image.open(io.BytesIO(bilder["img/logo.webp"])).resize((420, 294), Image.LANCZOS), 82)
(HIER / "vorschau").mkdir(exist_ok=True)
(HIER / "vorschau/index.html").write_text(einbetten(v), "utf-8")
print("fertig: dist/ (Website) und vorschau/index.html", len(v) // 1024, "KB ohne Bilder")
