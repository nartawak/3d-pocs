// Scene registry: meshes (with LOD chains) and instances, packed for GPU-driven rendering.
import { VSTRIDE } from './geom.js';

export const MAT = {
  ASHLAR: 1, MARBLE: 2, RUSTIC: 3, ROCK: 4, TILE: 5, STUCCO: 6, GLASS: 7, LEAF: 8, BARK: 9, LEAD: 10, GOLD: 11, PAVE: 12,
  BALSLAB: 13, COFFER: 14, CANOPY: 15, WOODP: 16, SAIL: 17, BIRD: 18, DARK: 19, GRASSB: 20, COBBLE: 21, FALL: 22, GLASSP: 23, FAR: 24,
};
export const ISTRIDE = 20; // floats per instance (80 bytes)
export const meshes = []; // {name, lods:[{vb,ib,nv}|null], dist:[], two, c:[x,y,z], r, count, bucket0}
const byName = new Map();
let icap = 1 << 16;
export let idata = new Float32Array(icap * ISTRIDE);
let iu32 = new Uint32Array(idata.buffer);
export let icount = 0;

// lods: array of packed meshes (or null for "nothing at this LOD"); dist: max normalised distance per LOD.
export function defMesh(name, lods, dist, two = false) {
  const first = lods.find((l) => l);
  const b = first.bb, c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
  const r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2;
  const m = { name, lods, dist, two, c, r, count: 0, id: meshes.length };
  meshes.push(m); byName.set(name, m);
  return m.id;
}
export const meshId = (name) => { const m = byName.get(name); if (!m) throw new Error('no mesh ' + name); return m.id; };
export const hasMesh = (name) => byName.has(name);

// m: column-major 4x4 array. tint: [r,g,b] multiplier where 1 = unchanged (max 2). anim: type + phase.
export function addInst(mesh, m, tint, lodScale = 1, anim = 0, bsOverride = null) {
  const id = typeof mesh === 'number' ? mesh : meshId(mesh), me = meshes[id];
  if (icount === icap) { icap *= 2; const n = new Float32Array(icap * ISTRIDE); n.set(idata); idata = n; iu32 = new Uint32Array(n.buffer); }
  const o = icount * ISTRIDE, d = idata;
  d[o] = m[0]; d[o + 1] = m[4]; d[o + 2] = m[8]; d[o + 3] = m[12];
  d[o + 4] = m[1]; d[o + 5] = m[5]; d[o + 6] = m[9]; d[o + 7] = m[13];
  d[o + 8] = m[2]; d[o + 9] = m[6]; d[o + 10] = m[10]; d[o + 11] = m[14];
  const c = me.c, sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]), s = Math.max(sx, sy, sz);
  if (bsOverride) { d[o + 12] = bsOverride[0]; d[o + 13] = bsOverride[1]; d[o + 14] = bsOverride[2]; d[o + 15] = bsOverride[3]; }
  else {
    d[o + 12] = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12]; d[o + 13] = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13];
    d[o + 14] = m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14]; d[o + 15] = me.r * s;
  }
  const t = tint || [1, 1, 1], q = (x) => Math.max(0, Math.min(255, Math.round(x * 127.5)));
  iu32[o + 16] = q(t[0]) | (q(t[1]) << 8) | (q(t[2]) << 16) | (255 << 24);
  iu32[o + 17] = id;
  d[o + 18] = lodScale * Math.cbrt(sx * sy * sz);
  d[o + 19] = anim;
  me.count++; icount++;
  return icount - 1;
}

// Pack all geometry into one vertex/index buffer and build bucket tables.
export function packScene() {
  let nv = 0, ni = 0, nb = 0, nvis = 0;
  for (const m of meshes) { m.bucket0 = nb; for (const l of m.lods) { if (l) { nv += l.nv; ni += l.ib.length; } nb++; nvis += m.count; } }
  const vb = new Uint8Array(nv * VSTRIDE), ib = new Uint32Array(ni);
  const ind = new Uint32Array(nb * 5), boff = new Uint32Array(nb), minfo = new ArrayBuffer(meshes.length * 32);
  const mf = new Float32Array(minfo), mu = new Uint32Array(minfo), bucketTwo = new Uint8Array(nb);
  let v0 = 0, i0 = 0, b = 0, off = 0, tris = 0;
  for (const m of meshes) {
    const o = m.id * 8;
    let mask = 0;
    for (let k = 0; k < 4; k++) mf[o + k] = k < m.lods.length ? m.dist[k] : 0;
    m.lods.forEach((l, k) => {
      if (l) {
        vb.set(new Uint8Array(l.vb), v0 * VSTRIDE); ib.set(l.ib, i0);
        ind[b * 5] = l.ib.length; ind[b * 5 + 2] = i0; ind[b * 5 + 3] = v0;
        v0 += l.nv; i0 += l.ib.length; mask |= 1 << k; tris += l.ib.length / 3;
      }
      boff[b] = off; off += m.count; bucketTwo[b] = m.two ? 1 : 0; b++;
    });
    mu[o + 4] = m.bucket0; mu[o + 5] = m.lods.length; mu[o + 6] = mask;
  }
  return { vb, ib, ind, boff, minfo: new Uint8Array(minfo), nb, nvis: Math.max(nvis, 1), bucketTwo, nv, tris };
}
