// World assembly: terrain, architecture, vegetation, life. Everything is generated here at load.
import { M, rng, fbm, sstep } from './math.js';
import { defMesh, addInst, MAT } from './scene.js';
import { MB } from './geom.js';
import * as T from './terrain.js';
import { buildKit } from './kit.js';
import { buildCitadel, boxes, domes, terraces } from './citadel.js';
import { scatterFlora, buildTown, buildLife, garden } from './flora.js';

const FLY = [[0, 23, 6.2, 5, 0, 82, -250],[5, 10, 4, -50, 0, 45, -300], [11, -2, 4, -190, 0, 25, -400], [16, 0, 14, -330, 0, 28, -430], [20, 3, 33, -392, 4, 26, -432],
      [23, 8, 42, -416, -30, 60, -380], [26, -20, 62, -330, -60, 80, -250], [30, -40.8, 80, -235, -46, 95, -150], [36, -40.8, 120, -110, -48, 138, -60],
      [40, -20, 190, -120, 0, 235, -290], [45, 0, 241, -262, 0, 238, -330], [48, 0, 243, -320, -60, 300, -330], [52, -70, 330, -370, -150, 360, -300],
      [56, -110, 400, -250, -40, 330, -300], [60, -30, 300, -420, 30, 120, -700]];
export function buildWorld(log) {
  let t0 = performance.now();
  buildKit();
  buildCitadel();
  log(`architecture: ${(performance.now() - t0).toFixed(0)} ms`);
  t0 = performance.now();
  const st = T.buildTerrain((name, m) => { const id = defMesh(name, [m], [1e9]); addInst(id, M.id()); });
  log(`terrain: ${(st.tris / 1e6).toFixed(2)}M tris, ${(st.evals / 1e6).toFixed(1)}M evals, ${(performance.now() - t0).toFixed(0)} ms`);
  t0 = performance.now();
  buildTown(log);
  // keep plants out of the camera's scripted path
  const keepOut = new Set(), cr = (a, b, c, d, u) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  for (let i = 0; i + 1 < FLY.length; i++) for (let q = 0; q < 60; q++) {
    const k0 = FLY[Math.max(i - 1, 0)], k1 = FLY[i], k2 = FLY[i + 1], k3 = FLY[Math.min(i + 2, FLY.length - 1)], u = q / 60;
    const px = cr(k0[1], k1[1], k2[1], k3[1], u), py = cr(k0[2], k1[2], k2[2], k3[2], u), pz = cr(k0[3], k1[3], k2[3], k3[3], u);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) keepOut.add(Math.floor(px / 6 + dx) + ':' + Math.floor(py / 6 + dy) + ':' + Math.floor(pz / 6 + dz));
  }
  scatterFlora(st.meshes, st.meshes.map((m) => m.vox), log, keepOut);
  const R = rng(31);
  for (const t of terraces) garden(t[0], t[1], t[2], t[3], t[4], R, 1);
  buildLife(domes);
  // distant mountains ringing the modelled terrain, so that the world has no visible edge
  {
    const b = new MB(); b.set(MAT.FAR, [1, 1, 1]);
    const X0 = -704, X1 = 704, Z0 = -1696, Z1 = 224, E = 11000;
    b.grid(190, 190, (u, v) => {
      // non-uniform grid: dense near the terrain edge, sparse far away
      const wx = (u - 0.5) * 2, wz = (v - 0.5) * 2;
      const x = Math.sign(wx) * Math.pow(Math.abs(wx), 2.4) * E, z = -736 + Math.sign(wz) * Math.pow(Math.abs(wz), 2.4) * E;
      const d = Math.max(X0 - x, x - X1, Z0 - z, z - Z1), dd = Math.min(Math.max(d, 0), 5000);
      // continue the modelled terrain outward from its edge height; stay just under it inside
      const ex = Math.min(X1 - 3, Math.max(X0 + 3, x)), ez = Math.min(Z1 - 3, Math.max(Z0 + 3, z));
      let g = T.groundY(ex, ez, 700, -40); if (g < -1e8) g = 250;
      if (d < -90) return [x, -260, z]; // far below everything inside the modelled area
      if (d < 0) { const gi = T.groundY(x, z, 700, -40); return [x, (gi < -1e8 ? g : gi) - 3, z]; } // rim: tucked just under the real terrain
      const ridge = 1 - Math.abs(fbm(x * 0.00045, 4, z * 0.00045, 4)), k = sstep(0, 500, dd);
      const h = g - 2 + dd * 0.06 + (ridge * ridge - 0.4) * dd * 0.42 * k + fbm(x * 0.0021, 2, z * 0.0021, 4) * (dd * 0.09) * k;
      return [x, h, z];
    });
    defMesh('backdrop', [b.pack()], [1e9]);
    addInst('backdrop', M.id());
  }
  log(`town + flora: ${(performance.now() - t0).toFixed(0)} ms`);
  const water = new Float32Array([
    -80, T.WATER0, 70, 0, 100, T.WATER0, 70, 0, 100, T.WATER0, -432, 0, -80, T.WATER0, 70, 0, 100, T.WATER0, -432, 0, -80, T.WATER0, -432, 0,
    -300, T.WATER1, -432.3, 1, 700, T.WATER1, -432.3, 1, 700, T.WATER1, -1700, 1, -300, T.WATER1, -432.3, 1, 700, T.WATER1, -1700, 1, -300, T.WATER1, -1700, 1,
  ]);
  const collide = (p) => {
    for (let it = 0; it < 3; it++) {
      const r = 0.7, d = T.density(p.x, p.y, p.z, 1) - r;
      if (d >= 0) break;
      const e = 0.3;
      let gx = T.density(p.x + e, p.y, p.z, 1) - T.density(p.x - e, p.y, p.z, 1), gy = T.density(p.x, p.y + e, p.z, 1) - T.density(p.x, p.y - e, p.z, 1), gz = T.density(p.x, p.y, p.z + e, 1) - T.density(p.x, p.y, p.z - e, 1);
      const l = Math.hypot(gx, gy, gz) || 1;
      p.x -= (gx / l) * d; p.y -= (gy / l) * d; p.z -= (gz / l) * d;
    }
    // buildings: axis-aligned boxes, some with an arched opening along z
    const r = 0.8;
    for (let k = 0; k < boxes.length; k++) {
      const b = boxes[k];
      if (p.x < b[0] - r || p.x > b[3] + r || p.y < b[1] - r || p.y > b[4] + r || p.z < b[2] - r || p.z > b[5] + r) continue;
      if (b[8] > 0) { const dx = p.x - b[6], dy = p.y - b[7]; if (Math.abs(dx) < b[8] - r && (dy < 0 || dx * dx + dy * dy < (b[8] - r) * (b[8] - r))) continue; }
      const ex = Math.min(p.x - b[0], b[3] - p.x) + r, ey = Math.min(p.y - b[1], b[4] - p.y) + r, ez = Math.min(p.z - b[2], b[5] - p.z) + r;
      if (ex <= ey && ex <= ez) p.x += p.x - b[0] < b[3] - p.x ? -ex : ex; else if (ey <= ez) p.y += p.y - b[1] < b[4] - p.y ? -ey : ey; else p.z += p.z - b[2] < b[5] - p.z ? -ez : ez;
    }
    if (p.y < 0.6) p.y = 0.6;
  };
  return {
    water, nPart: 3300, nMist: 1000, collide, bounds: [-520, 0.6, -1150, 520, 560, 62],
    // 6 fixed verification poses: start, facade close-up, under the arch, above the summit, town/bridge/falls, water level
    poses: [[23, 6.2, 5, -0.3, 0.43], [-42.3, 80.5, -158.5, -1.25, 0.08], [0, 150, -284, 0, 1.25], [10, 410, -215, 0.03, -0.44], [8, 62, -300, 0.02, -0.14], [-6, 1.3, -95, 0.06, 0.2]],
    fly: FLY,
  };
}
