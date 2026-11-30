// Capture: renders fixed poses (and optionally a mouse sweep) at 2560x1440 in GPU-accelerated Chrome.
// The page is driven with a virtual clock (requestAnimationFrame is stepped by hand) so captures are
// deterministic and sweep frames are truly consecutive 60 fps frames. Real mouse events are used.
//   node tools/capture.mjs [--file=index.html] [--out=verification/renders] [--hash=v=1] [--poses=rest,centre] [--sweep]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith(`--${k}=`)); return a ? a.split('=').slice(1).join('=') : d; };
const root = fileURLToPath(new URL('..', import.meta.url));
const file = arg('file', 'index.html'), out = root + arg('out', 'verification/renders'), hash = arg('hash', '');
const W = +arg('w', 2560), H = +arg('h', 1440);
mkdirSync(out, { recursive: true });

const POSES = { centre: [.578, .47], left: [.02, .5], right: [.98, .5], top: [.578, .02], bottomright: [.97, .97] };
const want = arg('poses', 'rest,centre,left,right,top,bottomright').split(',').filter(Boolean);

const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--hide-scrollbars'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
page.on('console', (m) => console.log('[page]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.addInitScript(() => {
  let cb = null, t = 0;
  window.requestAnimationFrame = (f) => { cb = f; return 1; };
  window.__step = (dt, n = 1) => { for (let i = 0; i < n; i++) { t += dt; const f = cb; cb = null; if (f) f(t); } return t; };
});
await page.goto('file://' + root + file + (hash ? '#' + hash : ''));
const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
console.log('renderer:', gpu);
const step = (n, dt = 1000 / 60) => page.evaluate(([n, dt]) => window.__step(dt, n), [n, dt]);
const shot = (name, opt = {}) => page.screenshot({ path: `${out}/${name}`, ...opt });

await step(60);
if (want.includes('rest')) await shot('1-rest.png');
let i = 2;
for (const k of Object.keys(POSES)) {
  if (!want.includes(k)) { i++; continue; }
  await page.mouse.move(POSES[k][0] * W, POSES[k][1] * H);
  await step(100);
  await page.mouse.move(POSES[k][0] * W + 1, POSES[k][1] * H);   // keep the portrait awake
  await step(60);
  await shot(`${i++}-${k}.png`);
}

if (process.argv.includes('--sweep')) {
  // scripted sweep: wake up, figure-of-eight over the page, a fast flick, then idle back to rest
  mkdirSync(`${out}/sweep`, { recursive: true });
  const N = 420;
  for (let f = 0; f < N; f++) {
    const u = f / 60;
    if (f < 300) {
      const a = u * 1.9, fl = f > 200 && f < 230 ? 1 : 0;
      const x = .5 + .47 * Math.sin(a) * (fl ? -1 : 1), y = .5 + .42 * Math.sin(a * 2.1 + .5);
      await page.mouse.move(x * W, y * H);
    }
    await step(1, f < 300 ? 1000 / 60 : 1000 / 15);   // the idle tail is time-lapsed
    await shot(`sweep/f${String(f).padStart(3, '0')}.jpg`, { type: 'jpeg', quality: 92 });
  }
}
await browser.close();
