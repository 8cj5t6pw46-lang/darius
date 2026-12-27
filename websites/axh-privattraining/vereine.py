#!/usr/bin/env python3
"""Holt die Vereinsliste für die Suche: python3 vereine.py

Namen und Orte: Wikidata (CC0), Fußballvereine in Rheinland-Pfalz und im Saarland.
Wappen: Wikimedia Commons, nur mit freier Lizenz. Commons bremst, der erste Lauf dauert deshalb mehrere Minuten;
was schon da ist, wird nicht noch einmal geholt.
Wikimedia verlangt einen Kontakt in der Kennung (UA, siehe https://w.wiki/4wJS), sonst wird das Laden gesperrt.
Mit --ohne-laden baut das Skript die Liste nur aus dem, was schon da ist.
Eigene Wappen (vom Verein bekommen): als quelle/eigene/<Vereinsname>.png ablegen, sie haben Vorrang.
Fehlt ein Verein ganz, reicht dafür dieselbe Datei. Nicht von fussball.de kopieren: Das ist dort ausdrücklich untersagt.
"""
import hashlib, io, json, re, subprocess, sys, time, urllib.parse
from html import unescape
from pathlib import Path
from PIL import Image

Q = Path(__file__).parent / "quelle"
CACHE, EIGENE, ZIEL = Q / "commons", Q / "eigene", Q / "wappen"
UA = "AxH-Vereinsliste/1.0 (https://axh-socceracademy.de)"
SPARQL = """SELECT ?c ?n (SAMPLE(?lo) AS ?logo) (SAMPLE(?ol) AS ?ort) WHERE {
 VALUES ?b {wd:Q1201 wd:Q1200} VALUES ?t {wd:Q476028 wd:Q847017 wd:Q15944511 wd:Q103229495 wd:Q988108}
 ?o wdt:P131* ?b. ?c wdt:P159|wdt:P131 ?o; wdt:P31 ?t.
 {?c wdt:P31 wd:Q476028} UNION {?c wdt:P641 wd:Q2736}
 ?c rdfs:label ?n. FILTER(LANG(?n)="de") ?o rdfs:label ?ol. FILTER(LANG(?ol)="de")
 OPTIONAL{?c wdt:P154 ?lo} FILTER NOT EXISTS {?c wdt:P576 ?x}
} GROUP BY ?c ?n"""


abgelehnt = 0


def hole(url, ziel, *mehr):
    if ziel.exists():
        return True
    global abgelehnt
    if "--ohne-laden" in sys.argv:
        return False
    for _versuch in range(3):
        code = subprocess.run(["curl", "-s", "-m", "60", "-A", UA, "-o", str(ziel), "-w", "%{http_code} %header{retry-after}", *mehr, url], capture_output=True, text=True).stdout
        code, _, warte = code.partition(" ")
        if code == "200":
            abgelehnt = 0
            time.sleep(3 if "wikimedia" in url else 0)
            return True
        ziel.unlink(missing_ok=True)
        if code != "429":
            return False
        print("warte", code, warte, url[-60:])
        time.sleep(max(60, int(warte) if warte.isdigit() else 0))
    # Einzelne Bilder überspringen, bei mehreren hintereinander ganz aufhören
    abgelehnt += 1
    if abgelehnt > 3:
        sys.exit("Commons bremst gerade. Später noch einmal starten, es geht dort weiter.")
    return False


def feld(seite, name):
    m = re.search(r'class="licensetpl(?:_|&#95;)' + name + r'"[^>]*>([^<]*)', seite.replace("&#95;", "_"))
    return unescape(m[1]).strip() if m else ""


def wappen(bild, name):
    b = Image.open(bild).convert("RGBA")
    b.thumbnail((96, 96), Image.LANCZOS)
    datei = hashlib.sha1(name.encode()).hexdigest()[:10]
    b.save(ZIEL / (datei + ".webp"), "WEBP", quality=85, method=6)
    return datei


for d in (CACHE, EIGENE, ZIEL):
    d.mkdir(parents=True, exist_ok=True)
if not hole("https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": SPARQL}), Q / "wikidata.json", "-H", "Accept: application/sparql-results+json"):
    sys.exit("Wikidata antwortet nicht.")
liste = {}
for x in json.loads((Q / "wikidata.json").read_text("utf-8"))["results"]["bindings"]:
    n = x["n"]["value"]
    if re.search(r" (II|U\d\d)$", n):
        continue
    v = liste[n] = {"n": n, "o": x["ort"]["value"]}
    if "logo" not in x:
        continue
    datei = urllib.parse.unquote(x["logo"]["value"].split("FilePath/")[1]).replace("_", " ")
    schluessel = hashlib.sha1(datei.encode()).hexdigest()[:12]
    seite, bild = CACHE / (schluessel + ".html"), CACHE / (schluessel + ".img")
    quelle = "https://commons.wikimedia.org/wiki/File:" + urllib.parse.quote(datei.replace(" ", "_"))
    if not hole(quelle, seite):
        continue
    s = seite.read_text("utf-8")
    # Vorschaubild in einer Standardgröße: Die liegen bei Wikimedia fertig bereit
    pfad = hashlib.md5(datei.replace(" ", "_").encode()).hexdigest()
    name = urllib.parse.quote(datei.replace(" ", "_"))
    basis = "https://upload.wikimedia.org/wikipedia/commons/"
    m = re.search(r"([\d,]+) × [\d,]+ pixels", s)
    breite = 60 if m and not datei.lower().endswith(".svg") and int(m[1].replace(",", "")) <= 120 else 120  # nie größer als das Original
    if not hole(f"{basis}thumb/{pfad[0]}/{pfad[:2]}/{name}/{breite}px-{name}" + (".png" if datei.lower().endswith(".svg") else ""), bild):
        print("kein Bild:", n)
        continue
    kurz = feld(s, "short")
    if not re.match(r"(Public domain|PD|CC0|CC BY(-SA)? \d)", kurz, re.I):
        continue
    v["l"] = wappen(bild, n)
    if feld(s, "attr_req") == "true":
        m = re.search(r'id="fileinfotpl_aut".*?<td[^>]*>(.*?)</td>', s, re.S)
        v["c"] = [re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", m[1]))).strip()[:80] if m else "", kurz, quelle]
for f in sorted(EIGENE.glob("*.*")):
    v = liste.setdefault(f.stem, {"n": f.stem})
    v["l"] = wappen(f, f.stem)
    v.pop("c", None)
(Q / "vereine.json").write_text(json.dumps(sorted(liste.values(), key=lambda v: v["n"]), ensure_ascii=False, indent=0), "utf-8")
print(len(liste), "Vereine,", sum("l" in v for v in liste.values()), "mit Wappen,", sum("c" in v for v in liste.values()), "davon mit Namensnennung")
