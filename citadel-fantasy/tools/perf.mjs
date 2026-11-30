// Real-time fly-through performance run. Usage: node tools/perf.mjs [--w=2560 --h=1440 --sec=60]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const W = +opt('w', 2560), H = +opt('h', 1440), sec = +opt('sec', 60), headless = opt('headless', '1') === '1';
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless, protocolTimeout: 900000,
  args: ['--enable-unsafe-webgpu', '--enable-features=WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', `--window-size=${W},${H}`, '--hide-scrollbars',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-webgpu-developer-features'],
});
const p = await b.newPage();
await p.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
p.on('console', (m) => console.log('[page]', m.text()));
await p.goto(`file://${root}/index.html?cap=1&w=${W}&h=${H}`);
await p.waitForFunction('window.__ready===true||window.__fail', { timeout: 300000 });
const gpu = await p.evaluate(async () => { const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); return `${a.info.vendor} ${a.info.architecture} ${a.info.device} ${a.info.description}`; });
const r = await p.evaluate((s) => window.__perf(s), sec);
r.adapter = gpu; r.userAgent = await p.evaluate('navigator.userAgent');
fs.mkdirSync(path.join(root, 'out'), { recursive: true });
fs.writeFileSync(path.join(root, 'out', opt('name', 'perf') + '.json'), JSON.stringify(r, null, 1));
const f = (s) => (s ? `avg ${s.avg.toFixed(2)}  p50 ${s.p50.toFixed(2)}  p99 ${s.p99.toFixed(2)}  max ${s.max.toFixed(2)}  (n=${s.n})` : 'n/a');
console.log(`${r.size.join('x')}  ${gpu}`);
console.log('GPU ms   ', f(r.gpu));
console.log('frame ms ', f(r.frame));
console.log('passes   ', Object.entries(r.passes).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  '));
console.log('gpu spikes  ', JSON.stringify(r.gpuSpikes));
console.log('frame spikes', JSON.stringify(r.frameSpikes));
if (r.errors.length) console.log('errors', r.errors);
await b.close();
