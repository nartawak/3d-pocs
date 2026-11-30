// Vegetation, houses, boats and birds: meshes and scattering.
import { MB } from './geom.js';
import { M, rng, vnoise, hash3 } from './math.js';
import { MAT, defMesh, addInst } from './scene.js';
import * as T from './terrain.js';
import { boxes, block, domeAt } from './citadel.js';

const PI = Math.PI;
// ---------- foliage ----------
// cloud of leaf-cluster cards filling an ellipsoid
function blob(m, R, cx, cy, cz, rx, ry, rz, n, size, dark, light) {
  for (let k = 0; k < n; k++) {
    // point biased toward the surface
    let x = R() * 2 - 1, y = R() * 2 - 1, z = R() * 2 - 1;
    const l = Math.hypot(x, y, z) || 1, rr = 0.55 + 0.45 * Math.cbrt(R());
    x = (x / l) * rr; y = (y / l) * rr; z = (z / l) * rr;
    if (y < -0.55) y = -0.55 + R() * 0.2;
    const px = cx + x * rx, py = cy + y * ry, pz = cz + z * rz;
    // card frame: normal roughly outward, random roll
    let nx = x + (R() - 0.5) * 0.9, ny = y * 0.8 + 0.35 + (R() - 0.5) * 0.7, nz = z + (R() - 0.5) * 0.9;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    let ux = ny * 0 - nz * 1, uy = 0, uz = nx; // n x (0,1,0) -> any tangent
    ux = -nz; uz = nx; uy = 0;
    const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const a = R() * PI * 2, c = Math.cos(a), s = Math.sin(a), sz = size * (0.7 + 0.6 * R()) * 0.5;
    const ax = (ux * c + vx * s) * sz, ay = (uy * c + vy * s) * sz, az = (uz * c + vz * s) * sz;
    const bx = (-ux * s + vx * c) * sz, by = (-uy * s + vy * c) * sz, bz = (-uz * s + vz * c) * sz;
    // soft shading normal: outward from the blob, lifted
    let sx = x * 0.8, sy = y * 0.7 + 0.45, s2 = z * 0.8; const sl = Math.hypot(sx, sy, s2) || 1; sx /= sl; sy /= sl; s2 /= sl;
    const t = Math.max(0, Math.min(1, 0.25 + 0.5 * (y + 0.5) + (R() - 0.5) * 0.5 + (rr - 0.75)));
    m.col = [dark[0] + (light[0] - dark[0]) * t, dark[1] + (light[1] - dark[1]) * t, dark[2] + (light[2] - dark[2]) * t];
    m.ao = 0.35 + 0.65 * Math.min(1, rr * (0.6 + 0.4 * (y + 1) / 2) + 0.15);
    m.aux[2] = Math.min(1, 0.25 + 0.5 * (y + 1));
    const i0 = m.vert(px - ax - bx, py - ay - by, pz - az - bz, sx, sy, s2, 0, 0);
    m.vert(px + ax - bx, py + ay - by, pz + az - bz, sx, sy, s2, 1, 0); m.vert(px + ax + bx, py + ay + by, pz + az + bz, sx, sy, s2, 1, 1); m.vert(px - ax + bx, py - ay + by, pz - az + bz, sx, sy, s2, 0, 1);
    m.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
}
// solid lumpy canopy for distant LODs
function lump(m, seed, cx, cy, cz, rx, ry, rz, nu, nv, col) {
  m.set(MAT.CANOPY, col); m.aux[2] = 0.5;
  m.grid(nu, nv, (u, v) => {
    const a = u * 2 * PI, b = (v - 0.5) * PI * 0.999, k = 0.78 + 0.3 * vnoise(Math.cos(a) * 1.7 + seed, Math.sin(b) * 2.2, Math.sin(a) * 1.7 + seed);
    return [cx + Math.cos(a) * Math.cos(b) * rx * k, cy + Math.sin(b) * ry * k, cz + Math.sin(a) * Math.cos(b) * rz * k];
  }, true, (u, v) => 0.5 + 0.5 * v);
  m.ao = 1;
}
function trunk(m, pts, r0, r1, seg) {
  m.set(MAT.BARK, [0.32, 0.25, 0.18]); m.aux[2] = 0.1;
  for (let k = 0; k + 1 < pts.length; k++) {
    const p = pts[k], q = pts[k + 1], ra = r0 + ((r1 - r0) * k) / (pts.length - 1), rb = r0 + ((r1 - r0) * (k + 1)) / (pts.length - 1);
    const s = new MB(); s.set(MAT.BARK, [0.32, 0.25, 0.18]); s.aux[2] = 0.1;
    s.grid(seg, 1, (u, v) => { const a = u * 2 * PI, r = ra + (rb - ra) * v; return [p[0] + (q[0] - p[0]) * v + Math.cos(a) * r, p[1] + (q[1] - p[1]) * v, p[2] + (q[2] - p[2]) * v + Math.sin(a) * r]; }, true);
    m.add(s);
  }
}
const GD = [0.075, 0.125, 0.035], GL = [0.2, 0.3, 0.075], PD = [0.05, 0.1, 0.045], PL = [0.13, 0.22, 0.08], CD = [0.035, 0.075, 0.035], CL = [0.09, 0.16, 0.06];
function plant(kind, seed, lod) {
  const R = rng(seed * 977 + 13), m = new MB(); m.set(MAT.LEAF, GD);
  const f = lod === 0 ? 1 : lod === 1 ? 0.36 : 0, cs = lod === 1 ? 1.75 : 1;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  if (kind === 'bush') {
    const parts = [[0, 0.75, 0, 1.25, 0.85, 1.2], [0.7, 0.55, 0.3, 0.8, 0.6, 0.8], [-0.6, 0.6, -0.4, 0.85, 0.62, 0.8]];
    if (lod < 2) for (const p of parts) blob(m, R, p[0], p[1], p[2], p[3], p[4], p[5], Math.round(110 * f), 0.46 * cs, GD, GL);
    if (lod >= 1) { const q = lod === 1 ? 0.8 : 1; lump(m, seed, 0, 0.62, 0, 1.45 * q, 0.85 * q, 1.4 * q, lod === 1 ? 8 : 6, lod === 1 ? 5 : 4, mid(GD, GL)); }
  } else if (kind === 'tree') {
    const br = [[0, 4.4, 0, 2.5, 1.9, 2.5], [1.9, 3.5, 0.6, 1.7, 1.3, 1.6], [-1.6, 3.7, -0.9, 1.8, 1.4, 1.7], [0.3, 3.2, -1.9, 1.5, 1.2, 1.5], [-0.5, 3.4, 1.8, 1.5, 1.2, 1.6]];
    if (lod < 2) { trunk(m, [[0, -0.6, 0], [0.12, 1.6, 0.05], [0, 3.4, 0]], 0.3, 0.16, 6); for (const b of br) { trunk(m, [[0, 1.9, 0], [b[0] * 0.7, b[1] - 0.5, b[2] * 0.7]], 0.12, 0.05, 4); blob(m, R, b[0], b[1], b[2], b[3], b[4], b[5], Math.round(210 * f), 0.52 * cs, GD, GL); } }
    else trunk(m, [[0, -0.6, 0], [0, 3.2, 0]], 0.28, 0.16, 4);
    if (lod === 1) lump(m, seed, 0, 4.0, 0, 2.6, 1.9, 2.6, 8, 5, mid(GD, GL));
    if (lod === 2) for (const b of br.slice(0, 3)) lump(m, seed + b[0], b[0], b[1], b[2], b[3] * 1.15, b[4] * 1.15, b[5] * 1.15, 7, 4, mid(GD, GL));
    if (lod === 3) lump(m, seed, 0, 4.0, 0, 3.3, 2.5, 3.3, 6, 4, mid(GD, GL));
  } else if (kind === 'pine') {
    // stone pine: tall bare trunk, flat umbrella crown
    const br = [[0, 8.9, 0, 3.0, 1.7, 3.0], [2.2, 8.1, 0.8, 1.9, 1.2, 1.9], [-2.0, 8.2, -1.0, 2.0, 1.3, 1.9], [0.2, 8.0, -2.3, 1.8, 1.2, 1.8]];
    if (lod < 3) trunk(m, [[0, -0.8, 0], [0.25, 3.5, 0.1], [0.1, 7.9, 0]], 0.36, 0.18, lod < 2 ? 6 : 4);
    if (lod < 2) for (const b of br) blob(m, R, b[0], b[1], b[2], b[3], b[4], b[5], Math.round(130 * f), 0.7 * cs, PD, PL);
    if (lod === 1) lump(m, seed, 0, 8.5, 0, 3.3, 1.5, 3.3, 8, 5, mid(PD, PL));
    if (lod >= 2) lump(m, seed, 0, 8.6, 0, 4.0, 2.1, 4.0, lod === 2 ? 9 : 6, 4, mid(PD, PL));
  } else if (kind === 'cypress') {
    if (lod < 2) blob(m, R, 0, 5.2, 0, 1.0, 5.4, 1.0, Math.round(230 * f), 0.55 * cs, CD, CL);
    if (lod >= 1) { const q = lod === 1 ? 0.82 : 1; lump(m, seed, 0, 5.2, 0, 1.0 * q, 5.5 * q, 1.0 * q, 7, lod === 1 ? 6 : 5, mid(CD, CL)); }
  } else if (kind === 'ivy') {
    // hanging curtain: origin at the top edge, drapes down -y, facing +z
    if (lod < 2) {
      const n = Math.round(420 * f);
      for (let k = 0; k < n; k++) {
        const u = R() - 0.5, v = R(), strand = Math.floor((u + 0.5) * 7), len = 0.45 + 0.55 * hash3(strand, seed, 3);
        if (v > len) continue;
        const sz = 0.34 * cs * (0.7 + 0.5 * R()) * 0.5, x = u * 3.4, y = -v * 6.0, z = 0.12 + R() * 0.25 + 0.5 * v * (1 - v), a = R() * PI * 2, c = Math.cos(a) * sz, s = Math.sin(a) * sz, tz = (R() - 0.5) * 0.5 * sz;
        const t = R(); m.col = [GD[0] + (GL[0] - GD[0]) * t, GD[1] + (GL[1] - GD[1]) * t, GD[2] + (GL[2] - GD[2]) * t]; m.ao = 0.6 + 0.4 * R(); m.aux[2] = Math.min(1, v * 1.2);
        const i0 = m.vert(x - c + s, y - s - c, z - tz, 0, 0.3, 0.95, 0, 0);
        m.vert(x + c + s, y + s - c, z + tz, 0, 0.3, 0.95, 1, 0); m.vert(x + c - s, y + s + c, z + tz, 0, 0.3, 0.95, 1, 1); m.vert(x - c - s, y - s + c, z - tz, 0, 0.3, 0.95, 0, 1);
        m.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
      }
    } else { m.set(MAT.CANOPY, mid(GD, GL)); m.aux[2] = 0.5; m.grid(4, 3, (u, v) => [(u - 0.5) * 3.2 * (1 - 0.3 * v), -v * 4.6, 0.25 + 0.4 * Math.sin(u * PI) * (1 - v)]); }
  } else if (kind === 'grass') {
    m.set(MAT.GRASSB, [0.2, 0.3, 0.07]);
    const nq = lod === 0 ? 3 : 2;
    for (let k = 0; k < nq; k++) {
      const a = (k / nq) * PI + R(), c = Math.cos(a) * 0.42, s = Math.sin(a) * 0.42, lean = (R() - 0.5) * 0.2;
      const t = R(); m.col = [0.13 + 0.14 * t, 0.2 + 0.14 * t, 0.045 + 0.05 * t];
      m.aux[2] = 0; const i0 = m.vert(-c, 0, -s, 0, 1, 0, 0, 0); m.vert(c, 0, s, 0, 1, 0, 1, 0);
      m.aux[2] = 0.6; m.vert(c + lean, 0.5, s + lean, 0, 1, 0, 1, 1); m.vert(-c + lean, 0.5, -s + lean, 0, 1, 0, 0, 1);
      m.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
  }
  m.aux[2] = 0; m.ao = 1;
  return m;
}
const NVAR = { bush: 3, tree: 3, pine: 2, cypress: 2, ivy: 3, grass: 2 };
function defPlants() {
  const D = { bush: [[0, 1, 2], [34, 150, 1e9]], tree: [[0, 1, 2, 3], [60, 240, 700, 1e9]], pine: [[0, 1, 2, 3], [60, 240, 700, 1e9]], cypress: [[0, 1, 2], [55, 240, 1e9]], ivy: [[0, 1], [40, 420]], grass: [[0, 1], [26, 70]] };
  for (const k in NVAR) for (let v = 0; v < NVAR[k]; v++) defMesh(k + v, D[k][0].map((l) => plant(k, v + 1, l).pack()), D[k][1], true);
}
const inBox = (x, y, z, pad) => { for (let k = 0; k < boxes.length; k++) { const b = boxes[k]; if (x > b[0] - pad && x < b[3] + pad && z > b[2] - pad && z < b[5] + pad && y > b[1] - 1 && y < b[4] + 1) return true; } return false; };
export function addPlant(kind, x, y, z, s, R, yaw) {
  const v = Math.floor(R() * NVAR[kind]), t = 0.82 + 0.4 * R(), tint = [t * (0.9 + 0.25 * R()), t, t * (0.85 + 0.3 * R())];
  addInst(kind + v, M.mul(M.T(x, y, z), M.RY(yaw === undefined ? R() * PI * 2 : yaw), M.S(s)), tint, 1, 1 + R() * 0.999);
}
// Scatter plants over the terrain meshes (vertices give positions and normals).
export function scatterFlora(terrainMeshes, voxels, log, keepOut) {
  defPlants();
  const clear = (x, y, z) => !keepOut.has(Math.floor(x / 6) + ':' + Math.floor(y / 6) + ':' + Math.floor(z / 6));
  const R = rng(4242);
  let n = 0;
  terrainMeshes.forEach((me, mi) => {
    const f = new Float32Array(me.vb), i8 = new Int8Array(me.vb), v = voxels[mi], area = v * v;
    for (let k = 0; k < me.nv; k++) {
      const o = k * 6, x = f[o], y = f[o + 1], z = f[o + 2], nx = i8[k * 24 + 12] / 127, ny = i8[k * 24 + 13] / 127, nz = i8[k * 24 + 14] / 127, s = -z;
      const lower = s < T.FALL_S + 2, wl = lower ? T.WATER0 : T.WATER1;
      if (y < wl + 0.5) continue;
      const r = R();
      if (!clear(x, y + 2, z) || (Math.abs(x) < 24 && s > 414 && s < 440)) continue;
      const inCave = s < 46 && y < 60 && Math.abs(x - 13) < 46;
      const ax = Math.abs(x - T.centre(s)), gorge = ax < 150 && y < 175;
      const nz2 = vnoise(x * 0.02, y * 0.02, z * 0.02), nz3 = vnoise(x * 0.11 + 5, y * 0.05, z * 0.11);
      if (ny > 0.72) {
        if (inCave) { if (v < 0.8 && r < 0.55 && s > -34 && ny > 0.8 && x < 44) { addPlant('grass', x, y - 0.04, z, 0.6 + R() * 0.7, R); n++; } continue; }
        if (inBox(x, y, z, 3)) continue;
        const town = s > 300 && s < 705 && y < 185;
        if (gorge) {
          // ledges and banks: shrubs, some small trees, cypresses
          let p = (0.02 + 0.075 * nz3) * area * (town ? 0.45 : 1) * (y < wl + 3 ? 0.4 : 1);
          if (r < p) {
            const q = R();
            if (q < 0.7) addPlant('bush', x, y - 0.25, z, 1.0 + R() * 1.5, R);
            else if (q < 0.9) addPlant('tree', x, y - 0.3, z, 0.7 + R() * 0.7, R);
            else addPlant(town ? 'cypress' : 'tree', x, y - 0.3, z, 0.5 + R() * 0.5, R);
            n++;
          } else if (v < 1.1 && r < p + 0.3 * area && s < 300 && s > 20 && y < 14) { addPlant('grass', x, y - 0.04, z, 0.7 + R() * 0.8, R); n++; }
        } else {
          // plateau: pine and oak woodland with clearings
          const p = sstepJ(0.4, 0.56, nz2) * 0.028 * area + 0.0004 * area;
          if (r < p) { const q = R(); if (q < 0.45) addPlant('pine', x, y - 0.4, z, 0.9 + R() * 0.7, R); else if (q < 0.85) addPlant('tree', x, y - 0.4, z, 0.9 + R() * 0.9, R); else addPlant('bush', x, y - 0.3, z, 1.2 + R() * 1.6, R); n++; }
        }
      } else if (ny < 0.3 && ny > -0.5 && gorge && !inCave) {
        // hanging growth on cliff faces, more below ledges
        if (r < (0.012 + 0.07 * Math.max(0, nz3 - 0.4)) * area && !inBox(x, y, z, 1)) {
          const yaw = Math.atan2(nx, nz);
          if (R() < 0.7) addPlant('ivy', x + nx * 0.2, y, z + nz * 0.2, 0.8 + R() * 0.9, R, yaw); else addPlant('bush', x + nx * 0.5, y - 0.4, z + nz * 0.5, 0.8 + R() * 1.0, R);
          n++;
        }
      } else if (inCave && s > 10 && ny < 0.15 && y > 20 && r < 0.09 * area) {
        // creepers hanging from the lip of the cave mouth
        addPlant('ivy', x + nx * 0.2, y, z + nz * 0.2, 1.0 + R() * 1.2, R, Math.atan2(nx, nz)); n++;
      }
    }
  });
  log(`flora: ${n} plants`);
}
// Planting on a terrace: shrubs and cypresses along the edges, ivy spilling over.
export function garden(x0, z0, x1, z1, y, R, dens = 1) {
  const per = 2 * (x1 - x0 + z1 - z0), n = Math.round((per / 9) * dens);
  for (let k = 0; k < n; k++) {
    let t = R() * per, x, z, yaw;
    if (t < x1 - x0) { x = x0 + t; z = z1; yaw = 0; } else if ((t -= x1 - x0) < z1 - z0) { x = x1; z = z1 - t; yaw = PI / 2; }
    else if ((t -= z1 - z0) < x1 - x0) { x = x1 - t; z = z0; yaw = PI; } else { t -= x1 - x0; x = x0; z = z0 + t; yaw = -PI / 2; }
    const q = R(), ix = x + (x0 + x1 - 2 * x) * 0.06, iz = z + (z0 + z1 - 2 * z) * 0.06;
    if (q < 0.4) addPlant('ivy', x + Math.sin(yaw) * 0.3, y + 0.9, z + Math.cos(yaw) * 0.3, 0.9 + R() * 1.1, R, yaw);
    else if (q < 0.75) addPlant('bush', ix, y - 0.1, iz, 0.9 + R() * 1.1, R);
    else addPlant('cypress', ix, y - 0.2, iz, 0.6 + R() * 0.6, R);
  }
}

// ---------- town ----------
function house(seed, lod) {
  const R = rng(seed * 131 + 7), m = new MB();
  const w = 7.5 + R() * 5, d = 6.5 + R() * 2.5, fl = 2 + (R() < 0.4 ? 1 : 0), fh = 2.9, h = fl * fh + 0.4, gable = R() < 0.6, rh = 1.5 + R() * 1.1;
  const wall = [0.82, 0.76, 0.64];
  m.set(MAT.STUCCO, wall);
  m.box(-w / 2, -2, -d / 2, w / 2, h, d / 2, 'yY');
  m.set(MAT.RUSTIC, [0.66, 0.6, 0.5]); m.box(-w / 2 - 0.3, -2.2, -d / 2 - 0.3, w / 2 + 0.3, 0.3, d / 2 + 0.3, 'y');
  if (R() < 0.3) { const tx = (R() - 0.5) * (w - 3.4); m.set(MAT.STUCCO, wall); m.box(tx - 1.6, h, -1.6, tx + 1.6, h + 3.4, 1.6, 'y'); m.set(MAT.TILE, [1, 1, 1]); for (let k = 0; k < 4; k++) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], p = c[k], q = c[(k + 1) % 4]; m.tri3([tx + p[0] * 1.9, h + 3.35, p[1] * 1.9], [tx + q[0] * 1.9, h + 3.35, q[1] * 1.9], [tx, h + 4.5, 0]); } }
  m.set(MAT.STUCCO, wall);
  const shut = [[0.16, 0.3, 0.22], [0.2, 0.28, 0.4], [0.36, 0.2, 0.12]][Math.floor(R() * 3)];
  {
    const win = (f, u, y, ww, wh, door) => {
      // f: face 0..3, u: position along the face
      const fw = f & 1 ? d : w, fd = f & 1 ? w : d, Mf = M.mul(M.RY((f * PI) / 2), M.T(u - fw / 2, y, fd / 2));
      const q = new MB(); q.set(door ? MAT.WOODP : MAT.GLASS, door ? [0.28, 0.18, 0.1] : [1, 1, 1], 0.75);
      q.quad([-ww / 2, 0, 0.02], [ww / 2, 0, 0.02], [ww / 2, wh, 0.02], [-ww / 2, wh, 0.02]);
      if (lod < 2) {
        q.set(MAT.STUCCO, [0.9, 0.86, 0.78]);
        q.box(-ww / 2 - 0.12, -0.1, 0, ww / 2 + 0.12, 0, 0.12, 'z'); q.box(-ww / 2 - 0.1, wh, 0, ww / 2 + 0.1, wh + 0.14, 0.08, 'z');
        q.box(-ww / 2 - 0.1, 0, 0, -ww / 2, wh, 0.06, 'z'); q.box(ww / 2, 0, 0, ww / 2 + 0.1, wh, 0.06, 'z');
        if (!door && lod === 0) { q.set(MAT.WOODP, shut); q.box(-ww / 2 - 0.1 - ww / 2, 0.02, 0.02, -ww / 2 - 0.1, wh - 0.02, 0.07, 'z'); q.box(ww / 2 + 0.1, 0.02, 0.02, ww / 2 + 0.1 + ww / 2, wh - 0.02, 0.07, 'z'); }
      }
      m.add(q, Mf);
    };
    for (let f = 0; f < 4; f++) {
      const fw = f & 1 ? d : w, nw = Math.max(1, Math.floor(fw / 2.7));
      for (let l = 0; l < fl; l++) for (let k = 0; k < nw; k++) {
        if (R() < 0.12) continue;
        const u = ((k + 0.5) / nw) * fw;
        if (l === 0 && f === 0 && k === Math.floor(nw / 2)) win(f, u, 0.05, 1.15, 2.2, true); else win(f, u, l * fh + 1.0, 0.85, 1.35, false);
      }
    }
    if (lod === 0) { m.set(MAT.STUCCO, [0.88, 0.84, 0.76]); for (let l = 1; l < fl; l++) m.box(-w / 2 - 0.05, l * fh - 0.1, -d / 2 - 0.05, w / 2 + 0.05, l * fh + 0.06, d / 2 + 0.05, 'yY'); }
  }
  // roof
  m.set(MAT.TILE, [1, 1, 1]);
  const e = 0.45, x0 = -w / 2 - e, x1 = w / 2 + e, z0 = -d / 2 - e, z1 = d / 2 + e, y0 = h - 0.05, y1 = h + rh;
  if (gable) {
    m.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, 0], [x0, y1, 0]); m.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, 0], [x1, y1, 0]);
    m.set(MAT.STUCCO, wall); m.tri3([-w / 2, h, d / 2], [-w / 2, h, -d / 2], [-w / 2, y1 - 0.15, 0]); m.tri3([w / 2, h, -d / 2], [w / 2, h, d / 2], [w / 2, y1 - 0.15, 0]);
  } else {
    const rx = w * 0.22;
    m.quad([x0, y0, z1], [x1, y0, z1], [rx, y1, 0], [-rx, y1, 0]); m.quad([x1, y0, z0], [x0, y0, z0], [-rx, y1, 0], [rx, y1, 0]);
    m.tri3([x1, y0, z1], [x1, y0, z0], [rx, y1, 0]); m.tri3([x0, y0, z0], [x0, y0, z1], [-rx, y1, 0]);
  }
  m.set(MAT.STUCCO, [0.6, 0.55, 0.47], 0.7); m.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  if (lod < 2) { m.set(MAT.STUCCO, [0.78, 0.7, 0.6]); const cx = (R() - 0.5) * w * 0.5; m.box(cx - 0.35, h, -0.4, cx + 0.35, y1 + 0.7, 0.4); }
  return { m, w, d, h: y1 };
}
const NH = 12, hdim = [];
const sstepJ = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function buildTown(log) {
  for (let v = 0; v < NH; v++) { const l = [0, 1, 2].map((q) => house(v + 1, q)); hdim.push(l[0]); defMesh('house' + v, l.map((q) => q.m.pack()), [34, 120, 1e9]); }
  const R = rng(777), occ = new Set();
  let n = 0;
  const tints = [[1.0, 0.98, 0.9], [1.08, 0.98, 0.8], [1.1, 0.9, 0.78], [1.15, 1.12, 1.05], [1.0, 0.86, 0.7], [1.12, 1.02, 0.86]];
  // rows of houses packed along each terrace, with lanes and small gardens between them
  const next = new Map();
  for (const side of [-1, 1]) for (let s = 303; s < 694; s += 2.5) {
    let last = -99;
    for (let lat = 11; lat < 205; lat += 2.5) {
      const x = T.centre(s) + side * lat, z = -s, fy = T.floorY(s);
      const y = T.groundY(x, z, fy + 150, fy - 2);
      if (y < fy + 2.2 || y > fy + 124) continue;
      const tread = Math.round((y - fy) / 10);
      if (tread === last) continue;
      const yb = T.groundY(x + side * 5.5, z, y + 20, y - 20);
      if (Math.abs(yb - y) > 1.3 || Math.abs(T.groundY(x + side * 9, z, y + 20, y - 20) - y) > 1.6) continue;
      last = tread;
      const key = side + ':' + tread;
      if (s < (next.get(key) || 0)) continue;
      if (Math.abs(s - 396) < 15 && lat < 75) continue;
      const up = (y - fy) / 124;
      if (R() < 0.1 + 0.55 * up * up || vnoise(x * 0.025, tread * 3.1, z * 0.025) < 0.24) { next.set(key, s + 3 + R() * 9); continue; }
      const v = Math.floor(R() * NH), hd = hdim[v], sc = 0.7 + R() * R() * 0.6, wd = hd.w * sc, dd = hd.d * sc;
      const xc = x + side * (dd / 2 - 0.3 + R() * 1.8), zc = -(s + wd / 2), yy = Math.min(y, yb) + 0.05;
      if (inBox(xc, yy + 4, zc, 7) || inBox(xc, yy + 20, zc, 7)) { next.set(key, s + 6); continue; }
      if (R() < 0.03 && tread >= 2) {
        const b = block({ x: xc, y: yy - 6, z: zc, nx: 1, nz: 1, s: 0.95, tiers: ['base', 'arch', 'attic'], top: 'flat', tint: [1.05, 1.0, 0.92] });
        domeAt(xc, b.top, zc, b.hx * 0.82, [1.05, 1.0, 0.92]); next.set(key, s + 10); n++;
        continue;
      }
      addInst('house' + v, M.mul(M.T(xc, yy, zc), M.RY(-side * PI / 2 + (R() - 0.5) * 0.5 + (R() < 0.15 ? PI / 2 : 0)), M.S(sc, sc * (0.85 + R() * 0.5), sc)), tints[Math.floor(R() * tints.length)]);
      const r = Math.max(hd.w, hd.d) * 0.45 * sc; boxes.push([xc - r, yy - 7, zc - r, xc + r, yy + hd.h * sc, zc + r, 0, 0, 0]);
      next.set(key, s + wd + 0.15 + (R() < 0.22 ? 1.6 + R() * 2.5 : 0));
      n++;
    }
  }
  log(`town: ${n} houses`);
}

// ---------- boats and birds ----------
function boat(lod) {
  const m = new MB(); m.set(MAT.WOODP, [0.36, 0.24, 0.14]);
  const L = 7, B = 1.15, n = lod ? 6 : 12;
  m.grid(n, lod ? 4 : 8, (u, v) => {
    const t = u * 2 - 1, w = B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.4)), 0.6), a = (v - 0.5) * PI;
    return [Math.sin(a) * w * (0.55 + 0.45 * Math.abs(Math.sin(a))), -Math.cos(a) * 0.75 * (1 - 0.3 * t * t) + 0.55 + 0.35 * t * t * t * t, (t * L) / 2];
  });
  m.set(MAT.WOODP, [0.5, 0.36, 0.22]); m.quad([-B * 0.8, 0.5, -L * 0.3], [B * 0.8, 0.5, -L * 0.3], [B * 0.8, 0.5, L * 0.3], [-B * 0.8, 0.5, L * 0.3]);
  m.set(MAT.WOODP, [0.3, 0.22, 0.14]); m.box(-0.07, 0.4, 0.4, 0.07, 7.2, 0.54);
  // lateen sail
  m.set(MAT.SAIL, [0.86, 0.8, 0.66]); m.aux[2] = 0;
  m.grid(lod ? 3 : 6, lod ? 3 : 6, (u, v) => { const bulge = Math.sin(u * PI) * Math.sin(v * PI) * 0.55; return [bulge + 0.1, 1.5 + v * 5.4, 0.5 + (u - 0.45) * 4.6 * (1 - v * 0.82)]; });
  m.set(MAT.WOODP, [0.3, 0.22, 0.14]); m.box(-0.04, 1.42, -1.7, 0.04, 1.5, 3.1);
  return m;
}
function bird() {
  const m = new MB(); m.set(MAT.BIRD, [0.07, 0.07, 0.08]);
  m.aux[2] = 0; m.fan([[0, 0, 0.32], [0.07, 0, 0], [0, 0, -0.3], [-0.07, 0, 0]]);
  for (const s of [1, -1]) { m.aux[2] = 0; const i0 = m.vert(0, 0, 0.14, 0, 1, 0), i1 = m.vert(0, 0, -0.12, 0, 1, 0); m.aux[2] = 1; const i2 = m.vert(s * 0.62, 0, -0.1, 0, 1, 0), i3 = m.vert(s * 0.5, 0, 0.1, 0, 1, 0); m.i.push(i0, i1, i2, i0, i2, i3); }
  m.aux[2] = 0;
  return m;
}
export function buildLife(domes) {
  defMesh('boat', [boat(0).pack(), boat(1).pack()], [90, 1e9]);
  const R = rng(99);
  for (const [x, z, s, yaw] of [[-8, -150, 1, 0.5], [9, -212, 0.85, 2.4], [-16, -86, 0.9, 1.2], [4, -268, 0.8, -0.6], [-4, -330, 0.7, 2.0], [14, -120, 0.6, 3.6], [-20, -36, 0.75, 0.3]])
    addInst('boat', M.mul(M.T(x, -0.05, z), M.RY(yaw), M.S(s)), [1, 1, 1], 1, 2 + R() * 0.999);
  defMesh('bird', [bird().pack()], [900]);
  for (const d of domes) {
    const n = d[3] > 8 ? 4 : d[3] > 4 ? 2 : 1;
    for (let k = 0; k < n; k++) addInst('bird', M.S(0.9 + R() * 0.8), [1, 1, 1], 4, 3 + R() * 0.999, [d[0], d[1] + (R() - 0.3) * 20, d[2], 22 + d[3] * 2.5 + R() * 26]);
  }
  for (let k = 0; k < 12; k++) addInst('bird', M.S(1 + R()), [1, 1, 1], 4, 3 + R() * 0.999, [(R() - 0.5) * 80, 40 + R() * 150, -80 - R() * 560, 30 + R() * 45]);
}
