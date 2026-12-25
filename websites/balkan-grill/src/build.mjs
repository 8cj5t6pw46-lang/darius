// Builds ../index.html as one self-contained file (3D, fonts and styles inside, works offline)
import { build } from 'esbuild'; import { readFileSync as r, writeFileSync } from 'fs';
const out = process.env.OUT || '../index.html';
const js = (await build({ entryPoints: ['main.js'], bundle: true, loader: { '.webp': 'dataurl', '.glb': 'binary', '.hdr': 'binary' }, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none' })).outputFiles[0].text.replaceAll('</script', '<\\/script');
const EXT = 'U+0100-02BA,U+1E00-1E9F,U+20A0-20C0', LAT = 'U+0000-00FF,U+2000-206F,U+20AC';
const f = (fam, file, w, u) => `@font-face{font-family:"${fam}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${r('node_modules/' + file).toString('base64')}) format("woff2");unicode-range:${u}}`;
const t = '@fontsource/tilt-warp/files/tilt-warp-', o = '@fontsource-variable/onest/files/onest-';
const css = [f('Tilt Warp', t + 'latin-400-normal.woff2', 400, LAT), f('Tilt Warp', t + 'latin-ext-400-normal.woff2', 400, EXT), f('Onest Variable', o + 'latin-wght-normal.woff2', '100 900', LAT), f('Onest Variable', o + 'latin-ext-wght-normal.woff2', '100 900', EXT)].join('\n');
writeFileSync(out, r('index.html', 'utf8').replace('/*FONTS*/', () => css).replace('/*JS*/', () => js));
