# 3D car for ccd-detailing
Source: "BMW M4 Competition M Package" by SRT Performance, CC BY 4.0
https://sketchfab.com/3d-models/bmw-m4-competition-m-package-5c0a2dafb1ad408d9fc9eeef9aee531b
Edited: black paint, logos and lettering removed, simplified, shading baked. The credit line on the site must stay.

- `build.mjs` + `ao.mjs`: GLB (as `m4.glb`, its images in `tx/`) to `img/m4.bin`
- `tex.py`: wheel, tyre and carbon textures without lettering
- `car3d.src.js`: live car, bundled to `ccd-detailing/car3d.js` with `esbuild --bundle --minify --target=es2019`

npm packages: three, esbuild, meshoptimizer, three-mesh-bvh, sharp
