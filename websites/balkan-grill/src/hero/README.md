# The 3D scene

`hero.glb` holds table, rug, china and the grilled food. The light was calculated in Blender (Cycles) and is stored in the `*-light.webp` pictures, so the page has nothing to simulate. `room.hdr` is only used for reflections.

Scripts in `blender/` (they use the paths of the machine they were written on; needs `pip install bpy numpy pillow`):
`get2.py` downloads wood and room, `scn.py` builds the scene and renders a proof, `bake.py` calculates the light, `aux.py` + `post.py all` write the pictures, `tex.mjs` takes the food picture out of the scan, `exp.py` exports the model. Then in `src/`: `node pack.mjs hero_raw.glb hero/hero.glb && node build.mjs`.

## Sources

- Table: "Dark Wooden Planks", room light: "Lebombo", both Poly Haven, CC0
- Grilled food and rug: see `../food/README.md` (CC BY 4.0, the credit line on the site must stay)
- The china is our own model

`../photo/meat.webp`, `sides.webp`, `prepare.py` belong to the earlier AI food and are no longer used. `food.json` is still read by `scn.py` for the size of the rug.
