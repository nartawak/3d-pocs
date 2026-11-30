// Bundles src/main.js (+ WGSL) into a single self-contained index.html.
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
function inc(file, seen = new Set()) {
  if (seen.has(file)) return '';
  seen.add(file);
  const src = fs.readFileSync(file, 'utf8');
  return src.replace(/^#include "(.+?)"\s*$/gm, (_, f) => inc(path.resolve(path.dirname(file), f), seen));
}
function minWgsl(s) {
  s = s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  s = s.replace(/\s+/g, ' ');
  s = s.replace(/ ?([{}();,=:<>*\/&|\[\]!]) ?/g, '$1');
  return s.trim();
}
const wgsl = {
  name: 'wgsl',
  setup(b) {
    b.onLoad({ filter: /\.wgsl$/ }, (a) => {
      const s = inc(a.path);
      return { contents: dev ? s : minWgsl(s), loader: 'text' };
    });
  },
};
const r = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')], bundle: true, write: false, format: 'iife',
  minify: !dev, target: 'chrome120', plugins: [wgsl], legalComments: 'none',
});
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Citadel</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block;width:100vw;height:100vh}#h{position:fixed;left:12px;bottom:10px;color:#fff;font:12px/1.4 system-ui,sans-serif;text-shadow:0 1px 3px #000;opacity:.8;white-space:pre}#m{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font:16px system-ui,sans-serif;background:#0b0d12}</style></head><body><canvas id="c"></canvas><div id="h"></div><div id="m">Building the citadel…</div><script>${js}</script></body></html>`;
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log(`index.html ${(html.length / 1024).toFixed(1)} kB${dev ? ' (dev, unminified)' : ' (minified)'}`);
