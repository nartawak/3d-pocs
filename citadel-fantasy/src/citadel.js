// Layout of the monumental architecture: great arch, citadel, cliff palaces, second gate, bridge.
import { MB, arcFrames, moulding } from './geom.js';
import { M } from './math.js';
import { MAT, defMesh, addInst } from './scene.js';
import { W, TIER, PIER } from './kit.js';
import * as T from './terrain.js';

const PI = Math.PI;
const STONE = [0.80, 0.77, 0.71], STONE2 = [0.84, 0.81, 0.75];
// collision boxes [x0,y0,z0,x1,y1,z1, holeCx, holeSpringY, holeR] (arched opening through the box along z)
export const boxes = [];
export const domes = []; // [x,y,z,r] for bird flocks etc.
export const terraces = []; // [x0,z0,x1,z1,y] planted roofs

// ---------- utility meshes ----------
function utilMeshes() {
  const cube = (mat, col) => { const m = new MB(); m.set(mat, col); m.box(-0.5, 0, -0.5, 0.5, 1, 0.5); return [m.pack()]; };
  defMesh('cube', cube(MAT.ASHLAR, STONE), [1e9]);
  defMesh('cubeM', cube(MAT.MARBLE, STONE), [1e9]);
  defMesh('cubeR', cube(MAT.RUSTIC, STONE), [1e9]);
  const s = new MB(); s.set(MAT.PAVE, [0.74, 0.71, 0.65]); s.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]);
  defMesh('slab', [s.pack()], [1e9]);
}

// ---------- blocks of stacked storeys ----------
const bayOf = (t, i, n) => {
  if (t === 'mix') return i % 2 ? 'niche' : 'arch';
  if (t === 'mix2') return i === 0 || i === n - 1 ? 'niche' : 'arch';
  if (t === 'log2') return i % 3 === 1 ? 'arch' : 'loggia';
  return t;
};
const tierH = (t) => (t === 'base' ? TIER.base : t === 'attic' ? TIER.attic : TIER.arch);
const cornerOf = (t) => (t === 'base' ? 'base' : t === 'attic' ? 'attic' : 'arch');
export function block(o) {
  const s = o.s, hx = ((o.nx * W) / 2 + PIER) * s, hz = ((o.nz * W) / 2 + PIER) * s, faces = o.faces || '0123';
  let y = o.y;
  for (const t of o.tiers) {
    for (let f = 0; f < 4; f++) {
      const n = f & 1 ? o.nz : o.nx, hd = f & 1 ? hx : hz;
      const Mf = M.mul(M.T(o.x, y, o.z), M.RY((f * PI) / 2), M.T((-n * W * s) / 2, 0, hd), M.S(s));
      if (faces.includes(String(f))) for (let i = 0; i < n; i++) addInst('bay_' + bayOf(t, i, n), M.mul(Mf, M.T(i * W, 0, 0)), o.tint);
      addInst('corner_' + cornerOf(t), M.mul(Mf, M.T(n * W + PIER, 0, 0)), o.tint);
    }
    y += tierH(t) * s;
  }
  if (o.top !== 'none') {
    addInst('slab', M.mul(M.T(o.x, y, o.z), M.S(2 * hx, 1, 2 * hz)));
    if (o.top === 'bal' && hx > 12) terraces.push([o.x - hx + 1.4 * s, o.z - hz + 1.4 * s, o.x + hx - 1.4 * s, o.z + hz - 1.4 * s, y]);
    if (o.top !== 'flat') for (let f = 0; f < 4; f++) {
      const h = f & 1 ? hz : hx, hd = f & 1 ? hx : hz, n = Math.max(1, Math.round((2 * h) / (W * s))), sx = (2 * h) / (n * W);
      const Mf = M.mul(M.T(o.x, y, o.z), M.RY((f * PI) / 2), M.T(-h, 0, hd - 0.4 * s), M.S(sx, s, s));
      for (let i = 0; i < n; i++) addInst('balustrade', M.mul(Mf, M.T(i * W, 0, 0)), o.tint);
    }
  }
  if (o.collide !== false) boxes.push([o.x - hx, o.y, o.z - hz, o.x + hx, y, o.z + hz, 0, 0, 0]);
  return { hx, hz, top: y, x: o.x, z: o.z };
}
export function domeAt(x, y, z, r, tint) {
  addInst('dome', M.mul(M.T(x, y, z), M.S(r)), tint);
  boxes.push([x - r, y, z - r, x + r, y + 2.4 * r, z + r, 0, 0, 0]);
  domes.push([x, y + 3 * r, z, r]);
}
export const spireAt = (x, y, z, h, tint) => { addInst('spire', M.mul(M.T(x, y, z), M.S(h)), tint); domes.push([x, y + h * 0.8, z, h * 0.12]); };
export const turretAt = (x, y, z, r, tint) => addInst('turret', M.mul(M.T(x, y, z), M.S(r)), tint);
// tower: square block with a dome (or spire) and corner needles
export function tower(x, y, z, n, s, tiers, cap, tint) {
  const b = block({ x, y, z, nx: n, nz: n, s, tiers, top: 'bal', tint });
  if (cap === 'dome') domeAt(x, b.top, z, b.hx * 0.72, tint);
  else spireAt(x, b.top, z, b.hx * 6, tint);
  if (cap === 'dome') for (let k = 0; k < 4; k++) turretAt(x + (k & 1 ? 1 : -1) * b.hx * 0.88, b.top - 1.6 * s, z + (k & 2 ? 1 : -1) * b.hz * 0.88, b.hx * 0.13, tint);
  return b;
}

// ---------- arch faces ----------
// Local frame: arch centre at the origin (springing line y = 0), face plane z = 0, outside +z.
function archFace(lod, R, halfW, topH, bands) {
  const m = new MB(); m.set(MAT.ASHLAR, STONE);
  const seg = [120, 60, 24][lod];
  const [b1, b2, b3, nv, p1, p2] = bands;
  for (let s = 0; s < seg; s++) {
    const a0 = PI - (PI * s) / seg, a1 = PI - (PI * (s + 1)) / seg;
    const q0 = [R * Math.cos(a0), R * Math.sin(a0), 0], q1 = [R * Math.cos(a1), R * Math.sin(a1), 0];
    m.quad(q0, q1, [q1[0], topH, 0], [q0[0], topH, 0]);
  }
  if (halfW > R) { m.quad([-halfW, 0, 0], [-R, 0, 0], [-R, topH, 0], [-halfW, topH, 0]); m.quad([R, 0, 0], [halfW, 0, 0], [halfW, topH, 0], [R, topH, 0]); }
  m.set(MAT.MARBLE, STONE2);
  if (lod < 2) {
    // band 1: voussoirs, alternately projecting
    for (let k = 0; k < nv; k++) {
      const g = lod === 0 ? 0.0016 : 0, a0 = (PI * k) / nv + g, a1 = (PI * (k + 1)) / nv - g, pk = k % 2 ? p1 : p1 * 1.32, key = k === (nv - 1) / 2;
      const pr = [[R, 0], [R, pk], [R + b1 + (key ? b2 * 0.6 : 0), pk], [R + b1 + (key ? b2 * 0.6 : 0), 0]];
      const n = Math.max(1, Math.round((seg / nv) * 0.5));
      const v = new MB(); v.set(MAT.MARBLE, k % 2 ? STONE2 : STONE, 1);
      v.sweep(pr, arcFrames(0, 0, 0, a0, a1, n), { crease: 0.5 });
      if (lod === 0) for (const a of [a0, a1]) { const c = Math.cos(a), sn = Math.sin(a); v.fan(pr.map(([r, z]) => [c * r, sn * r, z])); }
      m.add(v);
    }
    // band 2: moulded archivolt, band 3: outer fillet
    const pr2 = moulding([['f', b2 * 0.2, p2], ['c', b2 * 0.25, -p2 * 0.25], ['f', b2 * 0.2, 0], ['o', b2 * 0.2, p2 * 0.3], ['f', b2 * 0.15, 0.02]], 0, 0, lod ? 2 : 4);
    const top2 = pr2[pr2.length - 1];
    const prof = pr2.map(([d, h]) => [R + b1 + h, d]).concat([[R + b1 + b2, top2[0] + p2 * 0.45], [R + b1 + b2 + b3, top2[0] + p2 * 0.45], [R + b1 + b2 + b3, 0]]);
    m.set(MAT.MARBLE, STONE2); m.sweep(prof, arcFrames(0, 0, 0, 0, PI, seg), { crease: 0.6 });
  } else m.sweep([[R, 0], [R, p1], [R + b1 + b2 + b3, p1], [R + b1 + b2 + b3, 0]], arcFrames(0, 0, 0, 0, PI, seg), { crease: 0.5 });
  return m;
}
// plain curved soffit strips beside the coffer field
function soffitMargins(lod, R, z0, z1) {
  const m = new MB(); m.set(MAT.MARBLE, STONE, 0.8);
  m.sweep([[R, z0], [R, z1]], arcFrames(0, 0, 0, 0, PI, [96, 48, 24][lod]), { crease: -1 });
  return m;
}
// Complete arch: both faces, coffered barrel. Centre (cx, ys, cz), axis along z, depth d.
function archAt(name, cx, ys, cz, R, d, halfW, topH, bands, nT, tint) {
  const L = (fn) => [0, 1, 2].map((l) => fn(l).pack());
  defMesh(name + '_face', L((l) => archFace(l, R, halfW, topH, bands)), [R * 7, R * 22, 1e9]);
  addInst(name + '_face', M.T(cx, ys, cz + d / 2), tint);
  addInst(name + '_face', M.mul(M.T(cx, ys, cz - d / 2), M.RY(PI)), tint);
  // coffers: nT around, as many rows as fit
  const cw = 2 * R * Math.sin(PI / (2 * nT)), rows = Math.max(1, Math.floor((d - 0.08 * d) / cw)), rc = R * Math.cos(PI / (2 * nT));
  for (let k = 0; k < nT; k++) {
    const a = ((k + 0.5) / nT) * PI, c = Math.cos(a), s = Math.sin(a);
    for (let r = 0; r < rows; r++) {
      const z = cz + (r - (rows - 1) / 2) * cw;
      addInst('coffer', [0, 0, cw, 0, -s * cw, c * cw, 0, 0, -c * cw, -s * cw, 0, 0, cx + c * rc, ys + s * rc, z, 1], tint);
    }
  }
  const zm = (rows * cw) / 2;
  defMesh(name + '_marg', L((l) => { const m = soffitMargins(l, R, zm, d / 2); m.add(soffitMargins(l, R, -d / 2, -zm)); return m; }), [R * 7, R * 22, 1e9]);
  addInst(name + '_marg', M.T(cx, ys, cz), tint);
  // keystones
  const ks = R * 0.1;
  addInst('bracket', M.mul(M.T(cx, ys + R + ks * 1.3, cz + d / 2 + bands[4] * 1.3), M.S(ks * 1.6, ks * 1.15, ks * 0.9)), tint);
  addInst('bracket', M.mul(M.T(cx, ys + R + ks * 1.3, cz - d / 2 - bands[4] * 1.3), M.RY(PI), M.S(ks * 1.6, ks * 1.15, ks * 0.9)), tint);
}

// ---------- bridge ----------
function bridgeMesh(lod) {
  const m = new MB(); const col = [0.66, 0.6, 0.5];
  const L = 124, wz = 5, Hb = 34;
  const arches = [[0, 21, -25], [-36, 8.5, -15], [36, 8.5, -15], [-54, 5.5, -11.5], [54, 5.5, -11.5]];
  const yb = (x) => { let y = -Hb; for (const [cx, R, ys] of arches) { const dx = Math.abs(x - cx); if (dx < R) y = Math.max(y, ys + Math.sqrt(R * R - dx * dx)); } return y; };
  // sample x: arch-angle aligned
  const xs = new Set([-L / 2, L / 2]);
  for (const [cx, R] of arches) { const n = lod === 0 ? 28 : lod === 1 ? 14 : 6; for (let k = 0; k <= n; k++) xs.add(+(cx + R * Math.cos((PI * k) / n)).toFixed(4)); }
  const xa = [...xs].sort((a, b) => a - b);
  for (const sgn of [1, -1]) {
    m.set(MAT.ASHLAR, col);
    for (let k = 0; k + 1 < xa.length; k++) {
      const x0 = xa[k], x1 = xa[k + 1], xm = (x0 + x1) / 2;
      let y0 = yb(x0 + 1e-4), y1 = yb(x1 - 1e-4);
      if (yb(xm) === -Hb) { y0 = -Hb; y1 = -Hb; }
      const a = [x0, y0, wz * sgn], b = [x1, y1, wz * sgn], c = [x1, 0, wz * sgn], d = [x0, 0, wz * sgn];
      if (sgn > 0) m.quad(a, b, c, d); else m.quad(b, a, d, c);
    }
    // string course + parapet
    m.set(MAT.MARBLE, col);
    const z0 = wz * sgn, zo = (wz + 0.35) * sgn;
    m.box(-L / 2, -0.5, Math.min(z0, zo), L / 2, 0, Math.max(z0, zo));
    m.box(-L / 2, 0, Math.min((wz - 0.45) * sgn, zo), L / 2, 1.15, Math.max((wz - 0.45) * sgn, zo));
    m.box(-L / 2, 1.15, Math.min((wz - 0.55) * sgn, (wz + 0.45) * sgn), L / 2, 1.33, Math.max((wz - 0.55) * sgn, (wz + 0.45) * sgn));
    if (lod < 2) for (let x = -L / 2 + 3; x < L / 2; x += 6.2) m.box(x - 0.5, -0.5, Math.min((wz - 0.6) * sgn, (wz + 0.55) * sgn), x + 0.5, 1.6, Math.max((wz - 0.6) * sgn, (wz + 0.55) * sgn));
    // cutwaters on the main piers
    for (const px of [-25.5, 25.5]) {
      m.set(MAT.RUSTIC, col);
      const zt = (wz + 6) * sgn, yt = -13;
      m.quad([px - 4, -Hb, z0], [px, -Hb, zt], [px, yt, zt], [px - 4, yt, z0]); m.quad([px, -Hb, zt], [px + 4, -Hb, z0], [px + 4, yt, z0], [px, yt, zt]);
      m.tri3([px - 4, yt, z0], [px, yt, zt], [px, yt + 5, z0]); m.tri3([px, yt, zt], [px + 4, yt, z0], [px, yt + 5, z0]);
    }
  }
  // intrados + pier sides
  for (const [cx, R, ys] of arches) {
    const s = new MB(); s.set(MAT.ASHLAR, col, 0.75); s.sweep([[R, -wz], [R, wz]], arcFrames(cx, ys, 0, 0, PI, lod === 0 ? 28 : lod === 1 ? 14 : 6), { crease: -1 }); m.add(s);
    m.set(MAT.ASHLAR, col, 0.8);
    m.quad([cx - R, -Hb, wz], [cx - R, -Hb, -wz], [cx - R, ys, -wz], [cx - R, ys, wz]); m.quad([cx + R, -Hb, -wz], [cx + R, -Hb, wz], [cx + R, ys, wz], [cx + R, ys, -wz]);
    if (lod < 2) for (const sgn of [1, -1]) { const v = new MB(); v.set(MAT.MARBLE, col); v.sweep([[R, 0], [R, 0.25], [R + R * 0.09 + 0.3, 0.25], [R + R * 0.09 + 0.3, 0]], arcFrames(cx, ys, 0, 0, PI, lod === 0 ? 28 : 14), { crease: 0.5 }); m.add(v, sgn > 0 ? M.T(0, 0, wz) : M.mul(M.T(0, 0, -wz), M.S(1, 1, -1))); }
  }
  m.set(MAT.COBBLE, [0.62, 0.58, 0.5]); m.quad([-L / 2, 0.02, wz], [L / 2, 0.02, wz], [L / 2, 0.02, -wz], [-L / 2, 0.02, -wz]);
  return m;
}
function waterfallMesh() {
  const m = new MB(); m.set(MAT.FALL, [1, 1, 1]);
  const top = T.WATER1 + 0.12, s0 = T.FALL_S + 2.6;
  // several overlapping sheets with lobed lips, so that tears in one show white water behind
  const sheet = (w, off, back, seed) => m.grid(26, 34, (u, v) => {
    const lob = 1 + 0.07 * Math.sin(u * 13 + seed) + 0.05 * Math.sin(u * 31 + seed * 2);
    const x = off + (u - 0.5) * w * (1 + 0.16 * v) * lob;
    const vv = Math.max(0, v - 0.06) / 0.94, fall = vv * vv * (top + 2.0);
    const s = s0 + 3.5 * (1 - Math.min(1, v / 0.06)) - back - vv * (6.5 + 2.5 * Math.sin(u * 5 + seed)) - Math.sin(u * 9 + seed) * 0.9 * vv;
    return [x, top - fall + Math.sin(u * 17 + v * 5 + seed) * 0.3 * vv, -s];
  });
  sheet(31, 0, 0, 0); sheet(24, -1.5, 1.3, 2.1); sheet(16, 4, -1.1, 4.4); sheet(9, -9, -1.6, 7.0);
  return m;
}
function stepsMesh(n, w, rise, run) {
  // rock-cut steps, each one a little different
  const m = new MB(); m.set(MAT.ROCK, [0.95, 0.93, 0.9]);
  for (let k = 0; k < n; k++) { const j = Math.sin(k * 12.9898) * 0.5, j2 = Math.sin(k * 78.233) * 0.5; m.box(-w / 2 + j * 0.5, k * rise - 3, -(k + 1) * run + j2 * 0.12, w / 2 + j2 * 0.6, (k + 1) * rise + j * 0.05, -k * run + 0.05 + j * 0.1, 'y'); }
  return m;
}

// ---------- the citadel ----------
export function buildCitadel() {
  utilMeshes();
  const AZ = -290, R = 75, YS = 175, D = 44, TOP = 268;
  // ----- great arch -----
  archAt('garch', 0, YS, AZ, R, D, R, TOP - YS, [5, 3.2, 0.9, 45, 1.3, 0.9], 44);
  boxes.push([-R, YS, AZ - D / 2, R, TOP, AZ + D / 2, 0, YS, R]);
  // piers
  const pierL = block({ x: -106.2, y: 96, z: AZ, nx: 7, nz: 6, s: 1.6, tiers: ['base', 'mix', 'arch', 'mix', 'arch', 'niche', 'arch', 'mix', 'arch', 'attic'], top: 'none' });
  block({ x: 106.2, y: 92, z: AZ, nx: 7, nz: 6, s: 1.6, tiers: ['base', 'mix', 'arch', 'mix', 'arch', 'niche', 'arch', 'mix', 'arch', 'attic'], top: 'none' });
  void pierL;
  // filler masonry between pier tops and the gallery
  for (const sx of [-1, 1]) addInst('cube', M.mul(M.T(sx * 106.2, 255, AZ), M.S(62.4, 13, 52)));
  // bartizans along the extrados and on the pier corners
  for (const f of [1, -1]) {
    const z = AZ + (f * D) / 2;
    void z;
    for (const sx of [-1, 1]) for (const yy of [150, 205, 250]) { turretAt(sx * 75, yy, AZ + f * 27.2, 3.0); turretAt(sx * 137.4, yy, AZ + f * 27.2, 3.0); }
  }
  // gallery: balcony on consoles, loggia storey, attic
  const GW = 137.5;
  for (const f of [1, -1]) {
    for (let x = -GW + 4; x <= GW - 4; x += 7.5) addInst('bracket', M.mul(M.T(x, TOP, AZ + f * (D / 2 + 0.2)), M.RY(f > 0 ? 0 : PI), M.S(4.2, 4.6, 4.4)));
    addInst('cubeM', M.mul(M.T(0, TOP, AZ + f * (D / 2 + 2.5)), M.S(GW * 2, 1.2, 5.4)));
    const n = 44, sx = (GW * 2) / (n * W);
    for (let i = 0; i < n; i++) addInst('balustrade', M.mul(M.T(-GW + (f > 0 ? 0 : GW * 2), TOP + 1.2, AZ + f * (D / 2 + 4.6)), M.RY(f > 0 ? 0 : PI), M.S(sx * 1.25, 1.25, 1.25), M.T((i * W) / 1.25, 0, 0)));
  }
  addInst('slab', M.mul(M.T(0, TOP + 1.2, AZ), M.S(GW * 2, 1, D + 10.5)));
  const gal = block({ x: 0, y: TOP + 1.2, z: AZ, nx: 35, nz: 4, s: 1.5, tiers: ['log2', 'attic'], top: 'bal' });
  boxes.push([-GW, TOP - 6, AZ - D / 2 - 5, GW, TOP + 1.2, AZ + D / 2 + 5, 0, 0, 0]);
  // crown: central dome, end towers, lesser domes and needles
  domeAt(0, gal.top, AZ, 15);
  for (const sx of [-1, 1]) {
    tower(sx * 108, gal.top, AZ, 4, 1.35, ['arch', 'niche', 'attic'], 'dome');
    domeAt(sx * 54, gal.top, AZ, 7.5);
    spireAt(sx * 28, gal.top, AZ, 58);
  }
  // ----- the keep: stacked masses climbing behind the left pier -----
  const k1 = block({ x: -188, y: 200, z: -296, nx: 11, nz: 9, s: 1.6, tiers: ['base', 'arch', 'mix', 'arch', 'attic'], top: 'bal' });
  const k2 = block({ x: -192, y: k1.top, z: -296, nx: 8, nz: 6, s: 1.5, tiers: ['mix', 'log2', 'attic'], top: 'bal' });
  const k3 = tower(-196, k2.top, -296, 4, 1.45, ['niche', 'arch', 'arch', 'attic'], 'dome');
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) domeAt(-188 + dx * (k1.hx - 9), k1.top, -296 + dz * (k1.hz - 9), 6.5);
  spireAt(-192 + k2.hx - 4, k2.top, -296 + k2.hz - 4, 70); spireAt(-192 - k2.hx + 4, k2.top, -296 - k2.hz + 4, 70);
  void k3;
  // a lower wing stepping down toward the viewer
  const w1 = block({ x: -160, y: 206, z: -214, nx: 6, nz: 5, s: 1.5, tiers: ['base', 'arch', 'niche', 'attic'], top: 'bal' });
  tower(-166, w1.top, -212, 3, 1.3, ['arch', 'mix', 'attic'], 'dome');
  // ----- cliff palaces on the left wall -----
  // two wings and a taller projecting centre pavilion, an upper palace set back behind them
  const wingT = ['base', 'arch', 'mix', 'attic'];
  const pl = block({ x: -79, y: 57, z: -105.6, nx: 6, nz: 7, s: 1.6, tiers: wingT, top: 'bal', faces: '012' });
  block({ x: -79, y: 57, z: -214.4, nx: 6, nz: 7, s: 1.6, tiers: wingT, top: 'bal', faces: '012' });
  const pc = block({ x: -73, y: 57, z: -160, nx: 6, nz: 5, s: 1.6, tiers: ['base', 'arch', 'log2', 'mix', 'arch', 'attic'], top: 'bal', faces: '012' });
  addInst('pediment', M.mul(M.T(pc.x + pc.hx, pc.top, pc.z), M.RY(PI / 2), M.S(pc.hz * 2.05, pc.hz * 2.05, pc.hx * 2)));
  domeAt(pc.x - 6, pc.top + 6, pc.z, 10.5);
  T.carves.push([pl.x + pl.hx - 1, 58, -250, pc.x + pc.hx + 15, 210, -70]);
  const pb = block({ x: -95, y: pl.top, z: -160, nx: 4, nz: 18, s: 1.5, tiers: ['mix', 'log2', 'attic'], top: 'bal', faces: '012' });
  tower(-96, pb.top, -103, 3, 1.3, ['arch', 'niche', 'attic'], 'dome');
  tower(-96, pb.top, -217, 3, 1.3, ['arch', 'niche', 'attic'], 'dome');
  for (const zz of [-128, -192]) domeAt(-95, pb.top, zz, 6.5);
  // ----- right bank: tower and chapel below the right pier -----
  tower(74, 92, -236, 3, 1.35, ['base', 'arch', 'niche', 'arch', 'attic'], 'dome');
  // ----- second gate -----
  const GZ = -700, GX = T.centre(700), GY = T.floorY(700);
  const gR = 23, gYS = GY + 46, gD = 26, gTop = 84;
  archAt('gate', GX, gYS, GZ, gR, gD, 34, gTop - 46, [2.4, 1.5, 0.5, 21, 0.6, 0.45], 16);
  for (const sx of [-1, 1]) {
    addInst('cube', M.mul(M.T(GX + sx * 28.5, GY - 8, GZ), M.S(11, 54, gD)));
    block({ x: GX + sx * 78, y: GY - 2, z: GZ, nx: 13, nz: 2, s: 1.3, tiers: ['base', 'arch', 'mix', 'arch', 'mix', 'attic'], top: 'bal' });
    tower(GX + sx * 42, GY + gTop, GZ, 2, 1.2, ['arch', 'attic'], 'dome');
    turretAt(GX + sx * 34, GY + 70, GZ + gD / 2 + 0.5, 2.6); turretAt(GX + sx * 34, GY + 70, GZ - gD / 2 - 0.5, 2.6);
  }
  boxes.push([GX - 34, GY - 8, GZ - gD / 2, GX + 34, GY + gTop, GZ + gD / 2, GX, gYS, gR]);
  addInst('slab', M.mul(M.T(GX, GY + gTop, GZ), M.S(68, 1, gD)));
  // pavilion over the gate
  const pv = block({ x: GX, y: GY + gTop, z: GZ, nx: 3, nz: 1, s: 1.25, tiers: ['log2', 'attic'], top: 'flat' });
  addInst('pediment', M.mul(M.T(GX, pv.top, GZ + pv.hz), M.S(pv.hx * 2.1, pv.hx * 2.1, pv.hz * 2)));
  addInst('pediment', M.mul(M.T(GX, pv.top, GZ - pv.hz), M.RY(PI), M.S(pv.hx * 2.1, pv.hx * 2.1, 0.1)));
  for (let i = 0; i < 14; i++) for (const f of [1, -1]) addInst('balustrade', M.mul(M.T(GX - 34 + (f > 0 ? 0 : 68), GY + gTop, GZ + f * (gD / 2 - 0.5)), M.RY(f > 0 ? 0 : PI), M.S(68 / 70, 1, 1), M.T(i * W, 0, 0)));
  // ----- bridge and waterfall -----
  defMesh('bridge', [0, 1, 2].map((l) => bridgeMesh(l).pack()), [400, 1100, 1e9]);
  addInst('bridge', M.T(0, 27, -396));
  boxes.push([-62, 20, -401, 62, 28.2, -391, 0, 2, 21]);
  boxes.push([-62, -8, -401, -21, 22, -391, 0, 0, 0], [21, -8, -401, 62, 22, -391, 0, 0, 0]);
  defMesh('fall', [waterfallMesh().pack()], [1e9]);
  addInst('fall', M.T(0, 0, 0));
  // ----- start: worn steps on the right bank of the cave -----
  defMesh('steps', [stepsMesh(16, 5, 0.32, 0.85).pack()], [1e9]);
  addInst('steps', M.mul(M.T(30.5, 3.4, -27), M.RY(-0.42)));
  addInst('steps', M.mul(M.T(36.2, 8.5, -39.4), M.RY(-0.75), M.S(0.9, 1, 1)));
}
