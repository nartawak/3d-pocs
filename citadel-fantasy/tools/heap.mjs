// Measures JS heap growth per frame over the fly-through (no captures, no timing queries).
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 600000,
  args: ['--enable-unsafe-webgpu', '--enable-features=WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--window-size=1280,720', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
await p.goto(`file://${root}/index.html?cap=1&w=1280&h=720`);
await p.waitForFunction('window.__ready===true||window.__fail', { timeout: 300000 });
const r = await p.evaluate(() => {
  for (let i = 0; i < 120; i++) window.__flyFrame(i / 60, 1 / 60, false);
  gc(); gc();
  const h0 = performance.memory.usedJSHeapSize, N = 1800;
  for (let i = 0; i < N; i++) window.__flyFrame(2 + i / 60, 1 / 60, false);
  const h1 = performance.memory.usedJSHeapSize;
  gc(); gc();
  return { frames: N, bytesPerFrame: (h1 - h0) / N, retainedAfterGC: performance.memory.usedJSHeapSize - h0 };
});
console.log(JSON.stringify(r));
await b.close();
