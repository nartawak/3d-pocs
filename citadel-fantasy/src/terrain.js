// Terrain: an implicit density field (positive = air) meshed with surface nets at four resolutions.
// The same field drives camera collision and object placement.
import { vnoise, fbm, clamp, sstep, mix } from './math.js';
import { VSTRIDE } from './geom.js';
import { MAT } from './scene.js';

export const carves = []; // air boxes cut out of the rock: [x0,y0,z0,x1,y1,z1]
export const fills = [];  // solid boxes added to the rock
export const WATER0 = 0, WATER1 = 45.2, FALL_S = 430;

// ---- column cache (everything that only depends on x,z) ----
let cX, cZ, cS, cDl0, cFl, cBankW, cS1, cHs, cWs, cS2, cHp, cSide, cPl, cTown;
export function centre(s) { return s < 450 ? 0 : 34 * Math.sin((s - 450) * 0.0045) + (s > 820 ? (s - 820) * (s - 820) * 0.00055 : 0); }
export function floorY(s) { return sstep(428, 432.5, s) * 45 + Math.max(0, s - 437) * 0.028; }
export function riverHW(s) { return mix(mix(32, 17, sstep(110, 400, s)), 11, sstep(420, 470, s)); }
function column(x, z) {
  cX = x; cZ = z;
  const s = -z; cS = s;
  const ax = x - centre(s), ds = Math.max(0, 60 - s);
  cSide = ax < 0 ? -1 : 1;
  cDl0 = (ds > 0 ? Math.hypot(ax, ds) : Math.abs(ax)) - riverHW(s);
  cFl = floorY(s);
  const tf = sstep(300, 385, s) * (1 - sstep(690, 800, s)); // town valley
  const ff = sstep(740, 980, s);                              // far gorge
  cTown = tf;
  const pl = fbm(x * 0.0035, 0.5, z * 0.0035, 3);
  cPl = pl;
  const far = Math.max(0, Math.abs(ax) - 330);
  if (cSide < 0) {
    cBankW = mix(4, 10, tf); cS1 = mix(mix(5.5, 0.82, tf), 3.2, ff); cHs = mix(mix(60, 74, tf), 80, ff);
    cWs = mix(mix(24, 34, tf), 20, ff); cS2 = mix(mix(3.4, 0.72, tf), 1.6, ff); cHp = mix(218, 178, tf) + pl * 46 + far * 0.42;
  } else {
    cBankW = mix(15, 10, tf); cS1 = mix(mix(6.0, 0.78, tf), 3.0, ff); cHs = mix(mix(92, 66, tf), 80, ff);
    cWs = mix(mix(30, 30, tf), 20, ff); cS2 = mix(mix(2.2, 0.66, tf), 1.5, ff); cHp = mix(160, 158, tf) + pl * 40 + far * 0.38;
  }
  const e = 1 - sstep(45, 120, s);
  cS1 = mix(cS1, 6.5, e); cHs = mix(cHs, 150, e);
}
const hb = (x, i, z) => vnoise(x * 0.03, i * 13.7, z * 0.03) - 0.5;
// lvl: number of fine detail octaves (0..2)
function dens(y, lvl) {
  const x = cX, z = cZ;
  // strata: every bed sticks out by a different amount -> ledges and overhangs
  const w = (vnoise(x * 0.018, y * 0.018, z * 0.018) - 0.5) * 12;
  const t1 = (y + w) / 7.5, i1 = Math.floor(t1), f1 = t1 - i1;
  const t2 = (y + w) / 1.9, i2 = Math.floor(t2), f2 = t2 - i2;
  const k1 = sstep(0.86, 1, f1), k2 = sstep(0.86, 1, f2);
  let L1 = hb(x, i1, z), L2 = hb(x * 3, i2 + 40, z * 3);
  if (k1 > 0) L1 += (hb(x, i1 + 1, z) - L1) * k1;
  if (k2 > 0) L2 += (hb(x * 3, i2 + 41, z * 3) - L2) * k2;
  const L = L1 * 6.5 + L2 * 2.4;
  const dl = cDl0 + L * (0.35 + 0.65 * sstep(2, 14, y - cFl)) * (1 - 0.88 * cTown);
  // cross-section profile
  let H, slope;
  const d1 = cBankW, hBank = 2.4, d2 = d1 + (cHs - hBank) / cS1, d3 = d2 + cWs, d4 = d3 + (cHp - cHs - cWs * 0.12) / cS2;
  if (dl < 0) { H = -1.2 - 3.2 * sstep(0, -9, dl); slope = 0.2; }
  else if (dl < d1) { H = (hBank * dl) / d1; slope = hBank / d1; }
  else if (dl < d2) { H = hBank + (dl - d1) * cS1; slope = cS1; }
  else if (dl < d3) { H = cHs + (dl - d2) * 0.12; slope = 0.12; }
  else if (dl < d4) { H = cHs + cWs * 0.12 + (dl - d3) * cS2; slope = cS2; }
  else { H = cHp + (dl - d4) * 0.06; slope = 0.06; }
  if (cTown > 0.01) {
    // terraces for the town: flat treads with steep risers
    const q = H / 10, qi = Math.floor(q), qf = q - qi, k = cTown * sstep(3, 9, H) * (1 - sstep(96, 124, H));
    H += (10 * (qi + sstep(0.7, 1, qf)) - H) * k;
    if (k > 0.5) slope = qf > 0.7 ? 2.6 : 0.04;
  }
  H += cFl;
  let d = (y - H) / Math.sqrt(1 + slope * slope);
  const steep = 0.22 + 0.78 * sstep(0.25, 1.6, slope);
  d += fbm(x * 0.04, y * 0.04, z * 0.04, 3) * 6.0 * steep;
  const rough = fbm(x * 0.17 + 9, y * 0.17, z * 0.17, 2) * 1.6;
  d += rough * steep;
  // vertical gullies
  const g = Math.abs(vnoise(x * 0.055, y * 0.006, z * 0.055) - 0.5);
  d += (1 - sstep(0, 0.05, g)) * 3.0 * steep;
  // the cave / great overhang at the closed end of the gorge
  if (cS < 70 && y < 86 && x > -50 && x < 80) {
    const qx = (x - 13) / 40, qy = (y - 2) / 57, qs = cS / 47;
    const e = (1 - Math.sqrt(qx * qx + qy * qy + qs * qs)) * 34 + L * 0.5 + fbm(x * 0.07, y * 0.07, z * 0.07, 3) * 5.5;
    const yf = clamp((x - 9) * 0.19, -3.6, 8) + sstep(26, 46, x) * 3 + fbm(x * 0.15, 0, z * 0.15, 2) * 0.7;
    d = Math.max(d, Math.min(e, (y - yf) * 0.9));
  }
  if (lvl > 0) d += fbm(x * 0.7 + 3, y * 0.7, z * 0.7, lvl) * 0.42 * steep;
  for (let k = 0; k < fills.length; k++) {
    const c = fills[k];
    if (x < c[0] - 6 || x > c[3] + 6 || z < c[2] - 6 || z > c[5] + 6) continue;
    const dx = Math.max(c[0] - x, x - c[3]), dy = Math.max(c[1] - y, y - c[4]), dz = Math.max(c[2] - z, z - c[5]);
    const o = Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0);
    if (o < d) d = o;
  }
  for (let k = 0; k < carves.length; k++) {
    const c = carves[k];
    if (x < c[0] - 6 || x > c[3] + 6 || z < c[2] - 6 || z > c[5] + 6) continue;
    const dx = Math.max(c[0] - x, x - c[3]), dy = Math.max(c[1] - y, y - c[4]), dz = Math.max(c[2] - z, z - c[5]);
    const o = -(Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0)) + rough * 0.6 - 1.2;
    if (o > d) d = o;
  }
  return d;
}
export function density(x, y, z, lvl = 1) { column(x, z); return dens(y, lvl); }
// Highest ground below yTop at (x,z); returns -1e9 if none.
export function groundY(x, z, yTop, yBot = -10) {
  column(x, z);
  let y = yTop, d = dens(y, 1);
  if (d < 0) return yTop;
  for (let i = 0; i < 400 && y > yBot; i++) {
    const st = Math.max(d * 0.6, 0.25);
    const y2 = y - st, d2 = dens(y2, 1);
    if (d2 < 0) { let a = y2, b = y; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (dens(m, 1) < 0) a = m; else b = m; } return (a + b) / 2; }
    y = y2; d = d2;
  }
  return -1e9;
}

// ---- meshing ----
const N = 32, AP = 3, NS = N + 2 * AP, NC = N / 4 + 3;
const lat = new Float32Array(NS * NS * NS), cv = new Float32Array(NC * NC * NC), cf = new Uint8Array(NC * NC * NC), cf2 = new Uint8Array(NC * NC * NC);
const vid = new Int32Array(NS * NS * NS);
let sx = 0, sy = 0, sz = 0, n = 0;
function E(a, bb, ax, ay, az, dx, dy, dz) { if ((a < 0) !== (bb < 0)) { const t = a / (a - bb); sx += ax + dx * t; sy += ay + dy * t; sz += az + dz * t; n++; } }
class Sink {
  constructor() { this.cap = 1 << 14; this.buf = new ArrayBuffer(this.cap * VSTRIDE); this.f = new Float32Array(this.buf); this.i8 = new Int8Array(this.buf); this.u8 = new Uint8Array(this.buf); this.nv = 0; this.icap = 1 << 16; this.ib = new Uint32Array(this.icap); this.ni = 0; this.bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; }
  vert(x, y, z, nx, ny, nz) {
    if (this.nv === this.cap) { this.cap *= 2; const b = new ArrayBuffer(this.cap * VSTRIDE); new Uint8Array(b).set(this.u8); this.buf = b; this.f = new Float32Array(b); this.i8 = new Int8Array(b); this.u8 = new Uint8Array(b); }
    const o = this.nv * VSTRIDE, f = o >> 2, bb = this.bb;
    this.f[f] = x; this.f[f + 1] = y; this.f[f + 2] = z;
    this.i8[o + 12] = nx * 127; this.i8[o + 13] = ny * 127; this.i8[o + 14] = nz * 127; this.i8[o + 15] = 127;
    this.u8[o + 16] = 255; this.u8[o + 17] = 255; this.u8[o + 18] = 255; this.u8[o + 19] = MAT.ROCK;
    if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (z < bb[2]) bb[2] = z; if (x > bb[3]) bb[3] = x; if (y > bb[4]) bb[4] = y; if (z > bb[5]) bb[5] = z;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.icap) { this.icap *= 2; const n = new Uint32Array(this.icap); n.set(this.ib); this.ib = n; }
    this.ib[this.ni++] = a; this.ib[this.ni++] = b; this.ib[this.ni++] = c;
  }
  pack() { return { vb: this.buf.slice(0, this.nv * VSTRIDE), ib: this.ib.slice(0, this.ni), nv: this.nv, bb: this.bb }; }
}
// Mesh one chunk with origin (ox,oy,oz) and voxel size v into sink. Returns number of density evaluations.
function meshChunk(sink, ox, oy, oz, v, lvl, ext) {
  // coarse lattice (stride 4 voxels) covering fine indices [-4, N]
  let neg = 0, pos = 0;
  for (let i = 0; i < NC; i++) for (let k = 0; k < NC; k++) {
    column(ox + (i * 4 - 4) * v, oz + (k * 4 - 4) * v);
    for (let j = 0; j < NC; j++) { const d = dens(oy + (j * 4 - 4) * v, 0); cv[(i * NC + j) * NC + k] = d; if (d < 0) neg++; else pos++; }
  }
  let evals = NC * NC * NC;
  if (!neg || !pos) {
    // no sign change on the coarse lattice: skip unless the surface is close
    let near = false;
    const lim = 2.2 * v;
    for (let q = 0; q < NC * NC * NC; q++) if (Math.abs(cv[q]) < lim) { near = true; break; }
    if (!near) return evals;
  }
  // coarse cells that may contain surface (dilated by one cell)
  const CC = NC - 1;
  cf.fill(0);
  for (let i = 0; i < CC; i++) for (let j = 0; j < CC; j++) for (let k = 0; k < CC; k++) {
    let mn = 1e9, mx = -1e9;
    for (let c = 0; c < 8; c++) { const d = cv[((i + (c & 1)) * NC + j + ((c >> 1) & 1)) * NC + k + (c >> 2)]; if (d < mn) mn = d; if (d > mx) mx = d; }
    if ((mn < 0 && mx > 0) || Math.min(Math.abs(mn), Math.abs(mx)) < 1.2 * v) cf[(i * NC + j) * NC + k] = 1;
  }
  cf2.fill(0);
  for (let i = 0; i < CC; i++) for (let j = 0; j < CC; j++) for (let k = 0; k < CC; k++) {
    let a = 0;
    for (let di = -1; di <= 1 && !a; di++) for (let dj = -1; dj <= 1 && !a; dj++) for (let dk = -1; dk <= 1; dk++) {
      const ii = i + di, jj = j + dj, kk = k + dk;
      if (ii >= 0 && jj >= 0 && kk >= 0 && ii < CC && jj < CC && kk < CC && cf[(ii * NC + jj) * NC + kk]) { a = 1; break; }
    }
    cf2[(i * NC + j) * NC + k] = a;
  }
  // fine lattice: fine index f = array index - 1, coarse cell = floor((f + 4) / 4)
  for (let i = 0; i < NS; i++) {
    const ci = Math.min((i + 1) >> 2, CC - 1);
    for (let k = 0; k < NS; k++) {
      const ck = Math.min((k + 1) >> 2, CC - 1);
      let set = false;
      for (let j = 0; j < NS; j++) {
        const cj = Math.min((j + 1) >> 2, CC - 1), c = (ci * NC + cj) * NC + ck;
        if (cf2[c]) {
          if (!set) { column(ox + (i - AP) * v, oz + (k - AP) * v); set = true; }
          lat[(i * NS + j) * NS + k] = dens(oy + (j - AP) * v, lvl); evals++;
        } else lat[(i * NS + j) * NS + k] = cv[c] < 0 ? -1e3 : 1e3;
      }
    }
  }
  // surface nets
  const CS = NS - 1;
  for (let i = 0; i < CS; i++) for (let j = 0; j < CS; j++) for (let k = 0; k < CS; k++) {
    const b = (i * NS + j) * NS + k;
    const d0 = lat[b], d1 = lat[b + NS * NS], d2 = lat[b + NS], d3 = lat[b + NS * NS + NS], d4 = lat[b + 1], d5 = lat[b + NS * NS + 1], d6 = lat[b + NS + 1], d7 = lat[b + NS * NS + NS + 1];
    const m = (d0 < 0) + (d1 < 0) + (d2 < 0) + (d3 < 0) + (d4 < 0) + (d5 < 0) + (d6 < 0) + (d7 < 0);
    if (m === 0 || m === 8) { vid[b] = -1; continue; }
    // average of edge crossings; corner c: x = c&1, y = c>>1&1, z = c>>2
    sx = 0; sy = 0; sz = 0; n = 0;
    E(d0, d1, 0, 0, 0, 1, 0, 0); E(d2, d3, 0, 1, 0, 1, 0, 0); E(d4, d5, 0, 0, 1, 1, 0, 0); E(d6, d7, 0, 1, 1, 1, 0, 0);
    E(d0, d2, 0, 0, 0, 0, 1, 0); E(d1, d3, 1, 0, 0, 0, 1, 0); E(d4, d6, 0, 0, 1, 0, 1, 0); E(d5, d7, 1, 0, 1, 0, 1, 0);
    E(d0, d4, 0, 0, 0, 0, 0, 1); E(d1, d5, 1, 0, 0, 0, 0, 1); E(d2, d6, 0, 1, 0, 0, 0, 1); E(d3, d7, 1, 1, 0, 0, 0, 1);
    let gx = d1 + d3 + d5 + d7 - d0 - d2 - d4 - d6, gy = d2 + d3 + d6 + d7 - d0 - d1 - d4 - d5, gz = d4 + d5 + d6 + d7 - d0 - d1 - d2 - d3;
    const l = Math.hypot(gx, gy, gz) || 1;
    vid[b] = sink.vert(ox + (i - AP + sx / n) * v, oy + (j - AP + sy / n) * v, oz + (k - AP + sz / n) * v, gx / l, gy / l, gz / l);
  }
  // quads around sign-changing edges owned by this chunk (edge base point in [0,N))
  const S2 = NS * NS;
  // (edges on a region boundary reach two voxels further so that neighbouring resolutions overlap instead of cracking)
  const i0 = AP - (ext & 1 ? 2 : 0), i1 = AP + N - 1 + (ext & 2 ? 2 : 0), j0 = AP - (ext & 4 ? 2 : 0), j1 = AP + N - 1 + (ext & 8 ? 2 : 0), k0 = AP - (ext & 16 ? 2 : 0), k1 = AP + N - 1 + (ext & 32 ? 2 : 0);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
    const b = (i * NS + j) * NS + k, a = lat[b] < 0;
    if (a !== (lat[b + S2] < 0)) quad(sink, vid[b - NS - 1], vid[b - 1], vid[b], vid[b - NS], a);
    if (a !== (lat[b + NS] < 0)) quad(sink, vid[b - S2 - 1], vid[b - S2], vid[b], vid[b - 1], a);
    if (a !== (lat[b + 1] < 0)) quad(sink, vid[b - S2 - NS], vid[b - NS], vid[b], vid[b - S2], a);
  }
  return evals;
}
function quad(s, a, b, c, d, flip) {
  if (a < 0 || b < 0 || c < 0 || d < 0) return;
  if (flip) { s.tri(a, b, c); s.tri(a, c, d); } else { s.tri(a, c, b); s.tri(a, d, c); }
}

// Regions: [x0,y0,z0,x1,y1,z1, voxel, detail octaves]; finer regions take precedence.
export const REGIONS = [
  [-32, -32, -64, 64, 96, 64, 0.5, 2],
  [-192, -32, -544, 192, 288, 96, 1, 2],
  [-448, -32, -1056, 448, 352, 96, 2, 1],
  [-704, -32, -1696, 704, 480, 224, 4, 0],
];
// Builds all terrain meshes. emit(name, packedMesh) is called per group; returns stats.
export function buildTerrain(emit) {
  let evals = 0, tris = 0;
  const groups = new Map();
  for (let r = 0; r < REGIONS.length; r++) {
    const R = REGIONS[r], v = R[6], cs = N * v, G = Math.max(cs, 96);
    for (let x = R[0]; x < R[3]; x += cs) for (let z = R[2]; z < R[5]; z += cs) {
      const key = r + ':' + Math.floor(x / G) + ':' + Math.floor(z / G);
      let sink = groups.get(key);
      for (let y = R[1]; y < R[4]; y += cs) {
        // skip chunks fully covered by a finer region
        let covered = false;
        for (let q = 0; q < r; q++) { const F = REGIONS[q]; if (x >= F[0] && x + cs <= F[3] && y >= F[1] && y + cs <= F[4] && z >= F[2] && z + cs <= F[5]) covered = true; }
        if (covered) continue;
        if (!sink) { sink = new Sink(); groups.set(key, sink); }
        const ext = (x === R[0] ? 1 : 0) | (x + cs >= R[3] ? 2 : 0) | (y === R[1] ? 4 : 0) | (y + cs >= R[4] ? 8 : 0) | (z === R[2] ? 16 : 0) | (z + cs >= R[5] ? 32 : 0);
        evals += meshChunk(sink, x, y, z, v, R[7], r < REGIONS.length - 1 ? ext : 0);
      }
    }
  }
  const out = [];
  for (const [key, s] of groups) { if (!s.ni) continue; const m = s.pack(); m.vox = REGIONS[+key[0]][6]; tris += m.ib.length / 3; out.push(m); emit('terrain' + key, m); }
  return { evals, tris, meshes: out };
}
