// Performance gate: real-time scripted 30 s mouse sweep at 2560x1440 in a visible, GPU-accelerated Chrome window.
// Measures, per frame: GPU time (EXT_disjoint_timer_query_webgl2 around the whole frame), main-thread time of the
// frame callback, and the rAF-to-rAF interval. (Per-frame garbage is checked separately by tools/heap.mjs.)
//   node tools/perf.mjs [--file=index.html] [--seconds=30]
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith(`--${k}=`)); return a ? a.split('=').slice(1).join('=') : d; };
const root = fileURLToPath(new URL('..', import.meta.url));
const file = arg('file', 'index.html'), SECONDS = +arg('seconds', 30), W = 2560, H = 1440;

const browser = await chromium.launch({ channel: 'chrome', headless: false,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-precise-memory-info',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-position=0,0', `--window-size=${W},${H + 90}`] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.addInitScript(() => {
  const N = 16384, P = window.__perf = { gpu: new Float32Array(N), cpu: new Float32Array(N), dt: new Float32Array(N), ng: 0, n: 0, on: 0, disjoint: 0, ext: 0 };
  const Q = new Array(8).fill(null), busy = new Uint8Array(8);
  let gl = null, ext = null, cb = null, last = 0, qi = 0;
  const raf = window.requestAnimationFrame.bind(window);
  const tick = (t) => {
    if (!gl) {
      gl = document.querySelector('canvas').getContext('webgl2');
      ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); P.ext = ext ? 1 : 0;
      if (ext) for (let i = 0; i < 8; i++) Q[i] = gl.createQuery();
    }
    if (ext) {
      for (let i = 0; i < 8; i++) if (busy[i] && gl.getQueryParameter(Q[i], gl.QUERY_RESULT_AVAILABLE)) {
        busy[i] = 0;
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) P.disjoint++;
        else if (P.on && P.ng < N) P.gpu[P.ng++] = gl.getQueryParameter(Q[i], gl.QUERY_RESULT) / 1e6;
      }
    }
    const use = ext && !busy[qi];
    if (use) gl.beginQuery(ext.TIME_ELAPSED_EXT, Q[qi]);
    const t0 = performance.now(), f = cb; cb = null;
    f(t);
    const t1 = performance.now();
    if (use) { gl.endQuery(ext.TIME_ELAPSED_EXT); busy[qi] = 1; qi = (qi + 1) & 7; }
    if (P.on && P.n < N) { P.cpu[P.n] = t1 - t0; P.dt[P.n] = t - last; P.n++; }
    last = t;
  };
  window.requestAnimationFrame = (f) => { cb = f; return raf(tick); };
});
await page.goto('file://' + root + file);
await page.bringToFront();
const info = await page.evaluate(() => {
  const c = document.querySelector('canvas'), g = c.getContext('webgl2');
  return { canvas: [c.width, c.height], dpr: devicePixelRatio, renderer: g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL), ua: navigator.userAgent };
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);   // let the page settle (mesh build, first bake, JIT warm-up)
await page.mouse.move(W / 2, H / 2);
await sleep(1000);

// --- scripted sweep (real mouse events through the browser input pipeline)
await page.evaluate(() => { window.__perf.on = 1; });
const t0 = Date.now();
let moves = 0;
for (;;) {
  const u = (Date.now() - t0) / 1000;
  if (u > SECONDS) break;
  const flick = (u % 5) > 4.4 ? 1 : 0;                         // a fast flick every 5 s
  const a = u * (flick ? 9 : 1.7);
  const x = .5 + .48 * Math.sin(a), y = .5 + .46 * Math.sin(a * 1.31 + .7);
  await page.mouse.move(x * W, y * H);
  moves++;
  await sleep(6);
}
const sweep = await page.evaluate(() => { const P = window.__perf; P.on = 0; return { gpu: Array.from(P.gpu.subarray(0, P.ng)), cpu: Array.from(P.cpu.subarray(0, P.n)), dt: Array.from(P.dt.subarray(1, P.n)), disjoint: P.disjoint, ext: P.ext }; });

await browser.close();

const stat = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return { n, avg: s.reduce((p, c) => p + c, 0) / n, p50: s[n >> 1], p99: s[Math.min(n - 1, Math.floor(n * .99))], max: s[n - 1] }; };
const f = (v) => v.toFixed(2).padStart(6);
const row = (k, s) => `| ${k} | ${s.n} | ${f(s.avg)} | ${f(s.p50)} | ${f(s.p99)} | ${f(s.max)} |`;
const g = stat(sweep.gpu), c = stat(sweep.cpu), d = stat(sweep.dt);
const over = sweep.dt.filter((v) => v > 16.7).length, hz = 1000 / d.p50;
const report = `# Performance report

- Page: \`${file}\` — canvas ${info.canvas.join('×')} (devicePixelRatio ${info.dpr}), visible window
- GPU: ${info.renderer}
- Browser: ${info.ua.replace(/.*(Chrome\/[\d.]+).*/, '$1')}, display refresh ≈ ${hz.toFixed(0)} Hz
- Scripted mouse sweep: ${SECONDS} s, ${moves} real mouse-move events (Lissajous sweep over the whole page + a fast flick every 5 s)
- GPU time: \`EXT_disjoint_timer_query_webgl2\` TIME_ELAPSED around every frame (${sweep.ext ? 'available' : 'NOT available'}, ${sweep.disjoint} disjoint events discarded)

| metric (ms) | frames | avg | p50 | p99 | max |
|---|---|---|---|---|---|
${row('GPU frame time', g)}
${row('JS frame callback (CPU)', c)}
${row('frame interval (rAF to rAF)', d)}

- Frames slower than 16.7 ms (interval): **${over}** of ${d.n}

Gate: GPU avg ≤ 8 ms → **${g.avg <= 8 ? 'PASS' : 'FAIL'}** · no frame > 16.7 ms → **${g.max <= 16.7 && over === 0 ? 'PASS' : 'FAIL'}** (GPU max ${g.max.toFixed(2)} ms, interval max ${d.max.toFixed(2)} ms)
`;
mkdirSync(root + 'verification', { recursive: true });
writeFileSync(root + 'verification/perf-report.md', report);
writeFileSync(root + 'verification/perf-log.json', JSON.stringify({ info, seconds: SECONDS, moves, gpuMs: sweep.gpu, cpuMs: sweep.cpu, intervalMs: sweep.dt}));
console.log(report);
