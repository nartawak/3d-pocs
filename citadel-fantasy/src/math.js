// Minimal math. Runtime functions write into preallocated outputs (no per-frame allocation).
// Matrices are column-major Float32Array(16).
export const PI = Math.PI;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Reversed-Z, infinite far plane. depth = near / viewZ.
export function perspRevInf(o, fovy, aspect, near, jx, jy) {
  const f = 1 / Math.tan(fovy / 2);
  o.fill(0);
  o[0] = f / aspect; o[5] = f; o[8] = -jx; o[9] = -jy; o[11] = -1; o[14] = near;
}
export function ortho(o, l, r, b, t, n, f) {
  o.fill(0);
  o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -1 / (f - n);
  o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -n / (f - n); o[15] = 1;
}
// View matrix from position + orthonormal basis (right r, up u, forward f).
export function viewFromBasis(o, px, py, pz, rx, ry, rz, ux, uy, uz, fx, fy, fz) {
  o[0] = rx; o[4] = ry; o[8] = rz; o[12] = -(rx * px + ry * py + rz * pz);
  o[1] = ux; o[5] = uy; o[9] = uz; o[13] = -(ux * px + uy * py + uz * pz);
  o[2] = -fx; o[6] = -fy; o[10] = -fz; o[14] = fx * px + fy * py + fz * pz;
  o[3] = 0; o[7] = 0; o[11] = 0; o[15] = 1;
}
export function mul(o, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
}
export function invert(o, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
}
// Frustum planes (xyz normal pointing inside, w) from a view-projection matrix -> o[plane*4..]
// Reversed-Z infinite: no far plane (written as a plane that always passes).
export function planes(o, m, nplanes) {
  const set = (i, x, y, z, w) => { const l = 1 / Math.hypot(x, y, z); o[i * 4] = x * l; o[i * 4 + 1] = y * l; o[i * 4 + 2] = z * l; o[i * 4 + 3] = w * l; };
  set(0, m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]);
  set(1, m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]);
  set(2, m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]);
  set(3, m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]);
  for (let i = 4; i < 6; i++) { o[i * 4] = 0; o[i * 4 + 1] = 0; o[i * 4 + 2] = 0; o[i * 4 + 3] = 1; }
  void nplanes;
}

// ---- load-time helpers (allocate freely) ----
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// value noise from a periodic 64^3 lattice table (much faster than hashing 8 corners per sample)
const NT = 64, NM = NT - 1, ntab = new Float32Array(NT * NT * NT);
for (let i = 0; i < ntab.length; i++) ntab[i] = hash3(i & NM, (i >> 6) & NM, i >> 12);
export function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const x0 = ix & NM, x1 = (ix + 1) & NM, y0 = (iy & NM) << 6, y1 = ((iy + 1) & NM) << 6, z0 = (iz & NM) << 12, z1 = ((iz + 1) & NM) << 12;
  const a = ntab[x0 + y0 + z0], b = ntab[x1 + y0 + z0], c = ntab[x0 + y1 + z0], d = ntab[x1 + y1 + z0];
  const e = ntab[x0 + y0 + z1], f = ntab[x1 + y0 + z1], g = ntab[x0 + y1 + z1], h = ntab[x1 + y1 + z1];
  const p0 = a + (b - a) * fx, p1 = c + (d - c) * fx, p2 = e + (f - e) * fx, p3 = g + (h - g) * fx;
  const q0 = p0 + (p1 - p0) * fy, q1 = p2 + (p3 - p2) * fy;
  return q0 + (q1 - q0) * fz; // [0,1)
}
export function fbm(x, y, z, oct) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * (vnoise(x, y, z) * 2 - 1); x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; a *= 0.5; }
  return s; // ~[-1,1]
}
// 4x4 builders (column-major arrays)
export const M = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  T: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  S: (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  RX: (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  RY: (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  RZ: (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  mul: (...ms) => ms.reduce((a, b) => { const o = new Array(16); mul(o, a, b); return o; }),
  // transform point
  pt: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
};
