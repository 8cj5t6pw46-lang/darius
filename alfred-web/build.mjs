// Builds the web app from the Claude-artifact page (../jarvis-desktop/index.html), so both always run the same Alfred.
// Adds: the bridge script (shim.js, loaded first), the home-screen manifest and iPhone web-app tags.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'jarvis-desktop');
let html = readFileSync(join(src, 'index.html'), 'utf8');

const head = [
  '<script src="/shim.js"></script>',
  '<link rel="manifest" href="/manifest.webmanifest">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Alfred">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black">',
  '<meta name="theme-color" content="#0f0f10">',
].join('\n');

// The bridge must run before the page's own module script, so it goes right after <head>.
if (!/<head>/i.test(html)) throw new Error('index.html has no <head>');
html = html.replace(/<head>/i, m => m + '\n' + head);
// The artifact-only tags mean nothing here.
html = html.replace(/<script type="application\/json" id="claude-artifacts-manifest">[\s\S]*?<\/script>\n?/, '');
html = html.replace(/<link rel="artifact-thumbnail"[^>]*>\n?/, '');
// Edge to edge on the iPhone (the page pads the home-indicator area itself; the status bar stays solid black).
html = html.replace('<meta name="viewport" content="width=device-width,initial-scale=1">', '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">');

writeFileSync(join(here, 'public', 'index.html'), html);
for (const f of ['icon.png', 'icon-180.png', 'thumb.jpg']) if (existsSync(join(src, f))) copyFileSync(join(src, f), join(here, 'public', f));
console.log('built public/index.html (' + Math.round(html.length / 1024) + ' KB)');
