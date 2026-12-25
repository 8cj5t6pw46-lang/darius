# 3D-Ofen auf der Startseite

`pizza3d.js` (eine Ebene höher) wird aus `pizza.js` und `modell/` gebaut:

    npm install
    npm run build

## Quellen

| Was | Quelle | Lizenz |
| --- | --- | --- |
| Pizza (3D-Scan) | [„Pizza“ von Rigsters](https://sketchfab.com/3d-models/40d50989fec1460f8838b608d999ccd0), Brett entfernt, neu beleuchtet | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): **der Hinweis im Seitenfuß muss stehen bleiben** |
| Stein, Ziegel, Holz, Raumlicht | [Poly Haven](https://polyhaven.com): medieval_blocks_05, medieval_wall_01, large_red_bricks, brick_floor_003, dark_wooden_planks, bark_brown_02, oak_veneer_01, lebombo | CC0 |
| Ofen, Schaufel, Holzscheite, Flammen | selbst gebaut | |
| three.js | [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT |

Pizza und Ofen sind ein Beispiel, nicht aus dem Restaurant. Deshalb steht „Beispielbild“ dabei.

## Szene ändern

`blender/` braucht Python mit `bpy numpy pillow` und einen Arbeitsordner `$BL` mit `ph/` (Oberflächen als `<name>_f.jpg` und `<name>_n.jpg`, das dunkle Holz als `wood_*`, dazu `lebombo_2k.hdr`), `pizza.glb` und den daraus entnommenen Bildern `t1.png` (Farbe) und `t3.png` (Relief).

- `szene.py bild.png ein|aus` rendert ein Probebild.
- `backen.py` rechnet das Licht aus, zum Beispiel `backen.py ziegel:896:896:32:tag ziegel:896:896:56:feuer`. Aufgaben: `wand kuppel boden theke ziegel` als Bild, `sims holz kohle moertel` als Punkte (`sims:p:128:tag`), `bewegt:0:64` bis `bewegt:4:64` für Pizza und Schaufel, `schatten`. Die Wand braucht nur `tag`.
- `packen.py` schreibt `modell/` neu. Danach `npm run build`.

`vorbereiten.py`, `pizza.json` und `pizza.webp` gehören zur früheren Fassung (Pizza aus einem Foto) und werden nicht mehr gebraucht.
