// Usage: node tools/shot.mjs [--w=1280 --h=720] [--frames=24] [--q=dbg=1] name:spec ...
//   spec = pose<N> | fly@<t> | cam@x,y,z,yaw,pitch
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const W = +opt('w', 1280), H = +opt('h', 720), frames = +opt('frames', 24), q = opt('q', ''), outDir = opt('out', path.join(root, 'out'));
const prev = +opt('prev', 0);
const shots = args.filter((a) => !a.startsWith('--'));
fs.mkdirSync(outDir, { recursive: true });
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 600000,
  args: ['--enable-unsafe-webgpu', '--enable-features=WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', `--window-size=${W},${H}`, '--hide-scrollbars'],
});
const p = await b.newPage();
await p.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
p.on('console', (m) => console.log('[page]', m.text()));
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
const t0 = Date.now();
await p.goto(`file://${root}/index.html?cap=1&w=${W}&h=${H}${q ? '&' + q : ''}`);
try {
  await p.waitForFunction('window.__ready===true||window.__fail', { timeout: 300000 });
  const fail = await p.evaluate('window.__fail||""');
  if (fail) throw new Error(fail);
  console.log(`ready in ${Date.now() - t0} ms`);
  for (const s of shots) {
    const [name, spec] = s.split(':');
    const url = await p.evaluate((spec, frames) => window.__shot(spec, frames), spec, frames);
    const file = path.join(outDir, name + '.png');
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    if (prev) execFileSync('sips', ['-Z', String(prev), '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', file, '--out', path.join(outDir, name + '.jpg')], { stdio: 'ignore' });
    console.log('saved', file);
  }
} catch (e) { console.log('ERROR', e.message); }
await b.close();
