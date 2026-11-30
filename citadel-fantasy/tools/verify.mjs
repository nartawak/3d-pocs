// Verification captures at full resolution: 6 fixed poses, the scripted fly-through (video + stills + stability bursts).
// Usage: node tools/verify.mjs [--w=2560 --h=1440] [--stage=poses,fly] [--out=out/verify]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const W = +opt('w', 2560), H = +opt('h', 1440), out = path.resolve(root, opt('out', 'out/verify')), stages = opt('stage', 'poses,fly').split(',');
const STILLS = [2, 7, 12, 17, 21, 24, 28, 33, 38, 43, 46, 50, 54, 58], BURSTS = [8, 18.5, 24.5, 33.5, 46.5, 52, 58.5];
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 1800000,
  args: ['--enable-unsafe-webgpu', '--enable-features=WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', `--window-size=${W},${H}`, '--hide-scrollbars'],
});
const p = await b.newPage();
await p.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
p.on('console', (m) => { const t = m.text(); if (/error|fail/i.test(t)) console.log('[page]', t); });
await p.goto(`file://${root}/index.html?cap=1&w=${W}&h=${H}`);
await p.waitForFunction('window.__ready===true||window.__fail', { timeout: 300000 });
const save = (file, url) => fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
if (stages.includes('poses')) {
  for (let i = 0; i < 6; i++) { save(path.join(out, `pose${i + 1}.png`), await p.evaluate((i) => window.__shot('pose' + i, 48), i)); console.log('pose', i + 1); }
}
if (stages.includes('fly')) {
  const FPS = 60, N = 60 * FPS;
  await p.evaluate(() => window.__reset());
  const stillAt = new Map(STILLS.map((t, i) => [Math.round(t * FPS), `still${String(i + 1).padStart(2, '0')}`]));
  const burstAt = new Map();
  BURSTS.forEach((t, i) => { for (let k = 0; k < 3; k++) burstAt.set(Math.round(t * FPS) + k, `burst${i + 1}_${k}`); });
  const t0 = Date.now();
  for (let f = 0; f < N; f++) {
    const png = stillAt.get(f) || burstAt.get(f), jpg = f % 2 === 0;
    const url = await p.evaluate((t, dt, grab, type) => window.__flyFrame(t, dt, grab, type, 0.9), f / FPS, 1 / FPS, !!(png || jpg), png ? 'image/png' : 'image/jpeg');
    if (png) save(path.join(out, png + '.png'), url);
    if (jpg) { if (png) { const u2 = await p.evaluate(() => document.getElementById('c').toDataURL('image/jpeg', 0.9)); save(path.join(out, 'frames', `f${String(f / 2).padStart(4, '0')}.jpg`), u2); } else save(path.join(out, 'frames', `f${String(f / 2).padStart(4, '0')}.jpg`), url); }
    if (f % 600 === 0) console.log(`fly frame ${f}/${N} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '30', '-i', path.join(out, 'frames', 'f%04d.jpg'), '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', path.join(out, 'flythrough.mp4')]);
  fs.rmSync(path.join(out, 'frames'), { recursive: true, force: true });
  // stability strips: three consecutive 60 Hz frames, native-resolution centre crop, plus amplified difference
  for (let i = 1; i <= BURSTS.length; i++) {
    const f = (k) => path.join(out, `burst${i}_${k}.png`), cw = Math.round(W / 4), ch = Math.round(H / 4), cx = Math.round((W - cw) / 2), cy = Math.round((H - ch) / 2);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', f(0), '-i', f(1), '-i', f(2), '-filter_complex',
      `[0]crop=${cw}:${ch}:${cx}:${cy}[a];[1]crop=${cw}:${ch}:${cx}:${cy}[b];[2]crop=${cw}:${ch}:${cx}:${cy}[c];[a]split[a1][a2];[c]split[c1][c2];[a2][c2]blend=all_mode=difference,eq=contrast=6:brightness=0.25[d];[a1][b][c1][d]hstack=inputs=4`, path.join(out, `stability${i}.png`)]);
    for (let k = 0; k < 3; k++) fs.rmSync(f(k));
  }
}
await b.close();
console.log('done', out);
