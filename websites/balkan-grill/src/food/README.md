# Real 3D scans

The build puts every GLB in this folder into the page. Names it knows:

- `teller.glb`: the grill plate in the opening, food only (it lies on our own china)
- `cevapcici.glb`, `pljeskavica.glb`, `reis.glb`, `pommes.glb`, `zwiebeln.glb`: single foods without a plate
- `ajvar.glb`, `kraut.glb`, `sopska.glb`: single foods including their bowl

Crop away the table first, then shrink big scans: `node shrink.mjs in.glb food/name.glb 42000`.

## Sources (all CC BY 4.0, via the Objaverse collection). The credit line on the site must stay.

- `teller.glb`: "Dinner is ready" by mtaesiri, https://sketchfab.com/3d-models/67b0b838e6c742bb93705d9a46446fa3 (plate and table cut away, simplified)
- `reis.glb`: "Plate of Rice" by mal007, https://sketchfab.com/3d-models/a83b5d647b1e45e888378623e60ddc8d (bowl cut away, colour adjusted, simplified)
- `../photo/rug.webp`: "Persian Qashqai Kilim" by mfb64, https://sketchfab.com/3d-models/f64fc50c99eb46dfb1c556283bb4372c (picture of the rug on our own cloth, background removed)
