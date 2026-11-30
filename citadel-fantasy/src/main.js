import { createRenderer } from './render.js';
import { buildWorld } from './world.js';

const Q = new URLSearchParams(location.search);
const msg = document.getElementById('m'), hud = document.getElementById('h'), canvas = document.getElementById('c');
const CAP = Q.has('cap');
const log = (s) => { console.log(s); };

// ---- fly-through: Catmull-Rom through keys [t, px,py,pz, lookx,looky,lookz] ----
let FLY = null;
const flyOut = new Float64Array(6);
function cr(a, b, c, d, u) { return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); }
function flyEval(t) {
  const n = FLY.length;
  let i = 0;
  while (i < n - 2 && t >= FLY[i + 1][0]) i++;
  const k0 = FLY[i > 0 ? i - 1 : 0], k1 = FLY[i], k2 = FLY[i + 1], k3 = FLY[i + 2 < n ? i + 2 : n - 1];
  let u = (t - k1[0]) / (k2[0] - k1[0]); u = u < 0 ? 0 : u > 1 ? 1 : u;
  for (let c = 0; c < 6; c++) flyOut[c] = cr(k0[c + 1], k1[c + 1], k2[c + 1], k3[c + 1], u);
}
function setFly(cam, t) {
  flyEval(t);
  cam.x = flyOut[0]; cam.y = flyOut[1]; cam.z = flyOut[2];
  const dx = flyOut[3] - cam.x, dy = flyOut[4] - cam.y, dz = flyOut[5] - cam.z;
  cam.yaw = Math.atan2(dx, -dz); cam.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

(async () => {
  try {
    await new Promise((r) => setTimeout(r, 30));
    const t0 = performance.now();
    const world = buildWorld(log);
    FLY = world.fly;
    const R = await createRenderer(canvas, world, CAP || Q.has('perf'));
    await R.ready();
    const fit = () => {
      const sc = +(Q.get('scale') || 1), dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Q.has('w') ? +Q.get('w') : Math.max(16, Math.round(canvas.clientWidth * dpr * sc)), h = Q.has('h') ? +Q.get('h') : Math.max(16, Math.round(canvas.clientHeight * dpr * sc));
      if (R.size[0] !== w || R.size[1] !== h) R.resize(w, h);
    };
    fit();
    await R.bake();
    if (Q.has('dbg')) R.debug = +Q.get('dbg');
    if (Q.has('lod')) R.lodMul = +Q.get('lod');
    log(`init ${(performance.now() - t0).toFixed(0)} ms, ${JSON.stringify(R.stats)}`);
    msg.style.display = 'none';
    const cam = R.cam, P0 = world.poses[0];
    cam.x = P0[0]; cam.y = P0[1]; cam.z = P0[2]; cam.yaw = P0[3]; cam.pitch = P0[4];
    let time = 0, flying = false, flyT = 0, last = 0, hudOn = Q.has('hud'), hudT = 0, frames = 0, gpuAcc = 0, gpuN = 0;

    // ---- input ----
    const key = { w: 0, a: 0, s: 0, d: 0, q: 0, e: 0, shift: 0 };
    let mdx = 0, mdy = 0;
    const onKey = (e, v) => {
      const c = e.code;
      if (c === 'KeyW') key.w = v; else if (c === 'KeyA') key.a = v; else if (c === 'KeyS') key.s = v; else if (c === 'KeyD') key.d = v;
      else if (c === 'KeyQ') key.q = v; else if (c === 'KeyE') key.e = v; else if (c === 'ShiftLeft' || c === 'ShiftRight') key.shift = v;
      else if (v && c === 'KeyF') { flying = !flying; flyT = 0; R.reset(); }
      else if (v && c === 'KeyH') { hudOn = !hudOn; R.timing = hudOn; if (!hudOn) hud.textContent = HELP; }
    };
    addEventListener('keydown', (e) => onKey(e, 1)); addEventListener('keyup', (e) => onKey(e, 0));
    canvas.addEventListener('click', () => canvas.requestPointerLock());
    addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { mdx += e.movementX; mdy += e.movementY; } });
    addEventListener('resize', fit);
    const HELP = 'click: mouse look · WASD move · Q/E up/down · Shift fast · F fly-through · H stats';
    hud.textContent = HELP;
    R.onGpu = (ms) => { gpuAcc += ms; gpuN++; };

    function control(dt) {
      cam.yaw += mdx * 0.0022; cam.pitch -= mdy * 0.0022; mdx = 0; mdy = 0;
      if (cam.pitch > 1.55) cam.pitch = 1.55; else if (cam.pitch < -1.55) cam.pitch = -1.55;
      const sp = (key.shift ? 75 : 15) * dt, cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sn = Math.sin(cam.pitch);
      const f = key.w - key.s, r = key.d - key.a, u = key.q - key.e;
      if (f || r || u) {
        cam.x += (sy * cp * f + cy * r) * sp; cam.y += (sn * f + u) * sp; cam.z += (-cy * cp * f + sy * r) * sp;
        world.collide(cam);
        const B = world.bounds;
        if (B) { cam.x = Math.min(B[3], Math.max(B[0], cam.x)); cam.y = Math.min(B[4], Math.max(B[1], cam.y)); cam.z = Math.min(B[5], Math.max(B[2], cam.z)); }
      }
    }
    function tick(now) {
      let dt = (now - last) / 1000; last = now;
      if (dt > 0.1) dt = 0.1; else if (dt < 0) dt = 0;
      time += dt;
      if (flying) { flyT += dt; if (flyT > 60) flyT -= 60; setFly(cam, flyT); } else control(dt);
      R.frame(time, dt);
      if (hudOn) {
        frames++; hudT += dt;
        if (hudT > 0.5) {
          hud.textContent = `${(frames / hudT).toFixed(0)} fps · GPU ${gpuN ? (gpuAcc / gpuN).toFixed(2) : '?'} ms · ${R.size[0]}×${R.size[1]} · cam ${cam.x.toFixed(1)}, ${cam.y.toFixed(1)}, ${cam.z.toFixed(1)}, ${cam.yaw.toFixed(2)}, ${cam.pitch.toFixed(2)}`;
          frames = 0; hudT = 0; gpuAcc = 0; gpuN = 0;
        }
      }
      requestAnimationFrame(tick);
    }

    // ---- capture / verification API ----
    const setSpec = (spec) => {
      if (spec.startsWith('pose')) { const p = world.poses[+spec.slice(4)]; cam.x = p[0]; cam.y = p[1]; cam.z = p[2]; cam.yaw = p[3]; cam.pitch = p[4]; return 20; }
      if (spec.startsWith('fly@')) { const t = +spec.slice(4); setFly(cam, t); return t; }
      const v = spec.slice(4).split(',').map(Number); cam.x = v[0]; cam.y = v[1]; cam.z = v[2]; cam.yaw = v[3]; cam.pitch = v[4]; return 20;
    };
    window.__shot = (spec, n, type = 'image/png', q = 0.92) => {
      let t = setSpec(spec);
      R.reset();
      for (let i = 0; i < n; i++) { R.frame(t, 1 / 60); t += 1 / 60; }
      return canvas.toDataURL(type, q);
    };
    // deterministic fly-through frame: advances exactly dt, camera follows the path (history kept for TAA)
    window.__flyFrame = (t, dt, grab, type = 'image/jpeg', q = 0.9) => { setFly(cam, t); R.frame(t, dt); return grab ? canvas.toDataURL(type, q) : ''; };
    window.__reset = () => R.reset();
    // real-time performance run of the scripted fly-through
    window.__perf = (seconds = 60) => new Promise((res) => {
      const N = 60000, ft = new Float32Array(N), gt = new Float32Array(N), ftT = new Float32Array(N), gtT = new Float32Array(N), per = new Float64Array(R.PASSES.length);
      let curT = 0;
      let nf = 0, ng = 0, start = 0, prev = 0, warm = 0;
      R.timing = true;
      R.onGpu = (ms, a) => { if (start && ng < N) { gtT[ng] = curT; gt[ng++] = ms; for (let i = 0; i < per.length; i++) per[i] += a[i]; } };
      const step = (now) => {
        if (warm < 40) { warm++; setFly(cam, 0); R.frame(0, 1 / 60); requestAnimationFrame(step); return; } // warm-up: pipelines, history
        if (!start) { start = now; prev = now; }
        const t = (now - start) / 1000;
        if (t >= seconds) {
          const stat = (arr, n) => { const s = Array.from(arr.subarray(0, n)).sort((a, b) => a - b); return n ? { avg: s.reduce((a, b) => a + b, 0) / n, p50: s[n >> 1], p99: s[Math.min(n - 1, Math.floor(n * 0.99))], max: s[n - 1], n } : null; };
          R.timing = false;
          const spikes = (arr, tt, n, lim) => { const o = []; for (let i = 0; i < n && o.length < 40; i++) if (arr[i] > lim) o.push([+tt[i].toFixed(2), +arr[i].toFixed(1)]); return o; };
          res({ gpuSpikes: spikes(gt, gtT, ng, 22), frameSpikes: spikes(ft, ftT, nf, 20), size: R.size, frame: stat(ft, nf), gpu: stat(gt, ng), passes: Object.fromEntries(R.PASSES.map((p, i) => [p, per[i] / Math.max(ng, 1)])), stats: R.stats, errors: R.errors });
          return;
        }
        curT = t;
        if (nf < N && now > prev) { ftT[nf] = t; ft[nf++] = now - prev; }
        const dt = Math.min((now - prev) / 1000, 0.1); prev = now;
        setFly(cam, t); R.frame(t, dt);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    window.__errors = R.errors;
    if (!CAP) { if (Q.has('fly')) flying = true; requestAnimationFrame((n) => { last = n; requestAnimationFrame(tick); }); }
    window.__ready = true;
  } catch (e) {
    msg.textContent = 'Error: ' + e.message; console.log('FAIL ' + e.message + '\n' + (e.stack || '')); window.__fail = e.message || 'error';
  }
})();
