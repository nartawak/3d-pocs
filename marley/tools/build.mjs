// Build: src/main.js -> single self-contained index.html (minified JS + minified GLSL).
//   node tools/build.mjs          release build (DEV blocks stripped)
//   node tools/build.mjs --dev    keeps /*DEV*/ blocks (debug views through the URL hash)
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { minify } from 'terser';

const root = new URL('..', import.meta.url);
const dev = process.argv.includes('--dev');
const out = process.argv.find((a) => a.endsWith('.html')) || 'index.html';
let src = readFileSync(new URL('src/main.js', root), 'utf8');
if (!dev) src = src.replace(/\/\*DEV\*\/[\s\S]*?\/\*END\*\//g, '');

// GLSL lives in template literals (no interpolation, no preprocessor lines): strip comments + whitespace.
src = src.replace(/`([^`]*)`/g, (_, g) => '`' + g
  .replace(/\/\/[^\n]*/g, '')
  .replace(/\s+/g, ' ')
  .replace(/\s*([{}()\[\];,=+\-*\/<>!?:&|^%])\s*/g, '$1')
  .trim() + '`');

const res = await minify(src, {
  toplevel: true,
  compress: { passes: 3, unsafe: true, unsafe_math: true, ecma: 2020, toplevel: true },
  mangle: { toplevel: true },
  format: { ecma: 2020, comments: false },
});
const html = '<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">'
  + '<title>Charcoal portrait</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#EDDCBF}'
  + 'canvas{display:block;width:100%;height:100%;touch-action:none}</style><canvas id=c></canvas><script>' + res.code + '</script>';
writeFileSync(new URL(out, root), html);
console.log(`${out}: ${Buffer.byteLength(html)} bytes minified, ${gzipSync(html, { level: 9 }).length} bytes gzip${dev ? ' (dev)' : ''}`);
