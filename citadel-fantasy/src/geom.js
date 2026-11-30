// Procedural mesh builder (load time only).
// Vertex layout (24 bytes): pos f32x3 | normal snorm8x3 + ao snorm8 | color unorm8x3 + material u8 | aux unorm8x4
export const VSTRIDE = 24;
const NF = 15; // floats per vertex in the builder

export class MB {
  constructor() { this.v = []; this.i = []; this.col = [1, 1, 1]; this.mat = 1; this.ao = 1; this.aux = [0, 0, 0, 0]; }
  get nv() { return this.v.length / NF; }
  set(mat, col, ao = 1) { this.mat = mat; if (col) this.col = col; this.ao = ao; return this; }
  vert(x, y, z, nx, ny, nz, u = this.aux[0], v = this.aux[1]) {
    const c = this.col;
    this.v.push(x, y, z, nx, ny, nz, this.ao, c[0], c[1], c[2], this.mat, u, v, this.aux[2], this.aux[3]);
    return this.v.length / NF - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  // Quad from 4 points, CCW seen from the front.
  quad(a, b, c, d, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i0 = uv ? this.vert(a[0], a[1], a[2], nx, ny, nz, 0, 0) : this.vert(a[0], a[1], a[2], nx, ny, nz);
    if (uv) { this.vert(b[0], b[1], b[2], nx, ny, nz, 1, 0); this.vert(c[0], c[1], c[2], nx, ny, nz, 1, 1); this.vert(d[0], d[1], d[2], nx, ny, nz, 0, 1); }
    else { this.vert(b[0], b[1], b[2], nx, ny, nz); this.vert(c[0], c[1], c[2], nx, ny, nz); this.vert(d[0], d[1], d[2], nx, ny, nz); }
    this.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    return this;
  }
  tri3(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i0 = this.vert(a[0], a[1], a[2], nx, ny, nz); this.vert(b[0], b[1], b[2], nx, ny, nz); this.vert(c[0], c[1], c[2], nx, ny, nz);
    this.i.push(i0, i0 + 1, i0 + 2);
    return this;
  }
  // Axis-aligned box; skip = string of faces to omit: x X y Y z Z (lower = min side).
  box(x0, y0, z0, x1, y1, z1, skip = '') {
    if (!skip.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (!skip.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (!skip.includes('Y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!skip.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    if (!skip.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (!skip.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    return this;
  }
  // Parametric surface fn(u,v)->[x,y,z], smooth numeric normals. closeU wraps u.
  grid(nu, nv, fn, closeU = false, aoFn = null) {
    const b = this.nv, e = 1e-3, cu = nu + 1, cv = nv + 1;
    for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) {
      const u = i / nu, v = j / nv, p = fn(u, v);
      const a = fn(u + e, v), a2 = fn(u - e, v), c = fn(u, Math.min(v + e, 1)), c2 = fn(u, Math.max(v - e, 0));
      const ux = a[0] - a2[0], uy = a[1] - a2[1], uz = a[2] - a2[2], vx = c[0] - c2[0], vy = c[1] - c2[1], vz = c[2] - c2[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-12) { nx = 0; ny = v > 0.5 ? 1 : -1; nz = 0; l = 1; }
      if (aoFn) this.ao = aoFn(u, v);
      this.vert(p[0], p[1], p[2], nx / l, ny / l, nz / l, u, v);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = b + j * cu + i, c = a + 1, d = a + cu;
      this.i.push(a, c, d + 1, a, d + 1, d);
    }
    void closeU;
    return this;
  }
  // Sweep a 2D profile [[a,b],...] along frames {o,A,B,(NA,NB)}: P = o + A*a + B*b.
  // Profile corners sharper than `crease` (cos) are split; path is smooth unless frames come in pairs (facet).
  sweep(prof, frames, { crease = 0.8, facet = false } = {}) {
    const np = prof.length, slots = [];
    const sn = [];
    for (let k = 0; k < np - 1; k++) { const da = prof[k + 1][0] - prof[k][0], db = prof[k + 1][1] - prof[k][1], l = Math.hypot(da, db) || 1; sn.push([db / l, -da / l]); }
    for (let k = 0; k < np - 1; k++) {
      // start of segment k
      let n0 = sn[k], n1 = sn[k];
      if (k > 0 && sn[k][0] * sn[k - 1][0] + sn[k][1] * sn[k - 1][1] > crease) n0 = [sn[k][0] + sn[k - 1][0], sn[k][1] + sn[k - 1][1]];
      if (k < np - 2 && sn[k][0] * sn[k + 1][0] + sn[k][1] * sn[k + 1][1] > crease) n1 = [sn[k][0] + sn[k + 1][0], sn[k][1] + sn[k + 1][1]];
      slots.push([prof[k], n0, prof[k + 1], n1]);
    }
    const step = facet ? 2 : 1;
    for (let f = 0; f + 1 < frames.length; f += step) {
      const F0 = frames[f], F1 = frames[f + 1];
      for (const [p0, n0, p1, n1] of slots) {
        const b = this.nv;
        for (const [F, p, n] of [[F0, p0, n0], [F1, p0, n0], [F1, p1, n1], [F0, p1, n1]]) {
          const NA = F.NA || F.A, NB = F.NB || F.B;
          let nx = NA[0] * n[0] + NB[0] * n[1], ny = NA[1] * n[0] + NB[1] * n[1], nz = NA[2] * n[0] + NB[2] * n[1];
          const l = Math.hypot(nx, ny, nz) || 1;
          this.vert(F.o[0] + F.A[0] * p[0] + F.B[0] * p[1], F.o[1] + F.A[1] * p[0] + F.B[1] * p[1], F.o[2] + F.A[2] * p[0] + F.B[2] * p[1], nx / l, ny / l, nz / l);
        }
        this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
    return this;
  }
  // Revolve profile [[r,y],...] around the Y axis. facet => flat faces (polygonal ring with mitred corners).
  lathe(prof, segs, { a0 = 0, a1 = Math.PI * 2, facet = false, crease = 0.8 } = {}) {
    const fr = [];
    const mk = (a, an) => ({ o: [0, 0, 0], A: [Math.cos(a), 0, Math.sin(a)], B: [0, 1, 0], NA: [Math.cos(an), 0, Math.sin(an)], NB: [0, 1, 0] });
    if (facet) for (let s = 0; s < segs; s++) { const t0 = a0 + (a1 - a0) * s / segs, t1 = a0 + (a1 - a0) * (s + 1) / segs, tm = (t0 + t1) / 2; fr.push(mk(t0, tm), mk(t1, tm)); }
    else for (let s = 0; s <= segs; s++) { const t = a0 + (a1 - a0) * s / segs; fr.push(mk(t, t)); }
    return this.sweep(prof, fr, { crease, facet });
  }
  // Extrude a profile [[z,y]...] (depth, height) straight along X from x0 to x1.
  extrudeX(prof, x0, x1, crease = 0.8) {
    return this.sweep(prof, [{ o: [x0, 0, 0], A: [0, 0, 1], B: [0, 1, 0] }, { o: [x1, 0, 0], A: [0, 0, 1], B: [0, 1, 0] }], { crease });
  }
  // Flat convex/fan polygon in a plane (points CCW from front).
  fan(pts) {
    for (let k = 1; k + 1 < pts.length; k++) this.tri3(pts[0], pts[k], pts[k + 1]);
    return this;
  }
  // Merge another builder with a 4x4 transform (column-major array) and optional overrides.
  add(o, m) {
    const b = this.nv, v = o.v;
    if (!m) { for (let k = 0; k < v.length; k++) this.v.push(v[k]); }
    else {
      // normal transform = cofactor matrix
      const c00 = m[5] * m[10] - m[6] * m[9], c01 = m[6] * m[8] - m[4] * m[10], c02 = m[4] * m[9] - m[5] * m[8];
      const c10 = m[9] * m[2] - m[10] * m[1], c11 = m[10] * m[0] - m[8] * m[2], c12 = m[8] * m[1] - m[9] * m[0];
      const c20 = m[1] * m[6] - m[2] * m[5], c21 = m[2] * m[4] - m[0] * m[6], c22 = m[0] * m[5] - m[1] * m[4];
      const det = m[0] * c00 + m[1] * c01 + m[2] * c02, sg = det < 0 ? -1 : 1;
      for (let k = 0; k < v.length; k += NF) {
        const x = v[k], y = v[k + 1], z = v[k + 2], nx = v[k + 3], ny = v[k + 4], nz = v[k + 5];
        let ax = (c00 * nx + c10 * ny + c20 * nz) * sg, ay = (c01 * nx + c11 * ny + c21 * nz) * sg, az = (c02 * nx + c12 * ny + c22 * nz) * sg;
        const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
        this.v.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], ax, ay, az,
          v[k + 6], v[k + 7], v[k + 8], v[k + 9], v[k + 10], v[k + 11], v[k + 12], v[k + 13], v[k + 14]);
      }
    }
    for (let k = 0; k < o.i.length; k++) this.i.push(o.i[k] + b);
    return this;
  }
  // Multiply vertex AO of every vertex by fn(x,y,z).
  shade(fn) { const v = this.v; for (let k = 0; k < v.length; k += NF) v[k + 6] *= fn(v[k], v[k + 1], v[k + 2]); return this; }
  // Final packed mesh. Fixes triangle winding so that it agrees with the vertex normals.
  pack() {
    const v = this.v, idx = this.i, nv = v.length / NF;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * NF, b = idx[t + 1] * NF, c = idx[t + 2] * NF;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], vx = v[c] - v[a], vy = v[c + 1] - v[a + 1], vz = v[c + 2] - v[a + 2];
      const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
      const d = gx * (v[a + 3] + v[b + 3] + v[c + 3]) + gy * (v[a + 4] + v[b + 4] + v[c + 4]) + gz * (v[a + 5] + v[b + 5] + v[c + 5]);
      if (d < 0) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
    }
    const buf = new ArrayBuffer(nv * VSTRIDE), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    const q = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
    for (let k = 0, o = 0; k < v.length; k += NF, o += VSTRIDE) {
      const x = v[k], y = v[k + 1], z = v[k + 2];
      f[o / 4] = x; f[o / 4 + 1] = y; f[o / 4 + 2] = z;
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
      i8[o + 12] = Math.round(v[k + 3] * 127); i8[o + 13] = Math.round(v[k + 4] * 127); i8[o + 14] = Math.round(v[k + 5] * 127);
      i8[o + 15] = Math.round(Math.max(0, Math.min(1, v[k + 6])) * 127);
      u8[o + 16] = q(v[k + 7]); u8[o + 17] = q(v[k + 8]); u8[o + 18] = q(v[k + 9]); u8[o + 19] = v[k + 10];
      u8[o + 20] = q(v[k + 11]); u8[o + 21] = q(v[k + 12]); u8[o + 22] = q(v[k + 13]); u8[o + 23] = q(v[k + 14]);
    }
    return { vb: buf, ib: new Uint32Array(idx), nv, bb: [x0, y0, z0, x1, y1, z1] };
  }
}

// Arc frames in the XY plane (for arches): centre (cx,cy), angles a0..a1, A = radial, B = +Z.
export function arcFrames(cx, cy, z, a0, a1, n) {
  const fr = [];
  for (let s = 0; s <= n; s++) { const a = a0 + (a1 - a0) * s / n, c = Math.cos(a), sn = Math.sin(a); fr.push({ o: [cx, cy, z], A: [c, sn, 0], B: [0, 0, 1] }); }
  return fr;
}
// Classical moulding profile helpers: build [[depth, height]...] going up, from stacked pieces.
// piece = [type, height, projection]: 'f' fillet/flat band, 'o' ovolo (convex quarter), 'c' cavetto (concave quarter), 's' cyma, 'b' bevel
export function moulding(pieces, d0 = 0, y0 = 0, steps = 4) {
  const p = [[d0, y0]];
  let d = d0, y = y0;
  for (const [t, h, pr] of pieces) {
    if (t === 'f') { if (pr) p.push([d + pr, y]); d += pr; p.push([d, y + h]); }
    else if (t === 'b') { p.push([d + pr, y + h]); d += pr; }
    else for (let k = 1; k <= steps; k++) {
      const s = k / steps;
      let dd, hh;
      if (t === 'o') { dd = 1 - Math.cos(s * Math.PI / 2); hh = Math.sin(s * Math.PI / 2); }
      else if (t === 'c') { dd = Math.sin(s * Math.PI / 2); hh = 1 - Math.cos(s * Math.PI / 2); }
      else { dd = s - Math.sin(s * Math.PI * 2) / (Math.PI * 2) * 0.9; hh = s; }
      p.push([d + pr * dd, y + h * hh]);
      if (k === steps) d += pr;
    }
    y += h;
  }
  return p;
}
