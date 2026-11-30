// Architectural kit: every module is a function of LOD that returns a mesh builder.
// Module convention for facade bays: x along the facade (0..W), y up, wall plane z = 0, outside = +z.
import { MB, arcFrames, moulding } from './geom.js';
import { M, rng } from './math.js';
import { MAT, defMesh } from './scene.js';

export const W = 5;                       // bay width
export const TIER = { base: 9, arch: 11.5, niche: 11.5, loggia: 11.5, attic: 5.5, blank: 11.5 };
export const PIER = 2;                    // corner pier size
const STONE = [0.86, 0.84, 0.78], STONE2 = [0.9, 0.88, 0.83], GLASS = [1, 1, 1], LEADC = [0.60, 0.64, 0.66], GOLD = [1.0, 0.74, 0.32];
let gBars = false; // LOD0: real glazing bars in front of clear glass
const PI = Math.PI;

// ---------- profiles ----------
const entabProf = (lod, back = 0.9) => {
  const p = lod >= 2
    ? [[0, 0], [back, 0], [back, 0.76], [back - 0.08, 0.76], [back - 0.08, 1.35], [back + 0.55, 1.6], [back + 0.75, 1.85], [back + 0.75, 2.05], [-0.1, 2.05]]
    : moulding([['f', 0.28, back], ['f', 0.32, 0.04], ['s', 0.12, 0.08], ['f', 0.04, 0.02], ['f', 0.55, -0.10], ['o', 0.10, 0.08], ['f', 0.17, 0.02], ['f', 0.04, 0.12],
      ['f', 0.22, 0.36], ['s', 0.16, 0.14], ['f', 0.05, 0.03]], 0, 0, lod ? 2 : 4).concat([[-0.1, 2.05]]);
  return p;
};
const plinthProf = (lod) => (lod >= 2 ? [[0, 0], [0.14, 0], [0.14, 1.5], [0, 1.5]]
  : moulding([['f', 0.26, 0.16], ['c', 0.08, -0.05], ['f', 0.92, -0.03], ['o', 0.09, 0.07], ['f', 0.08, 0.02]], 0, 0, lod ? 2 : 3).concat([[0, 1.5]]));
const corniceProf = (lod, s = 1) => (lod >= 2 ? [[0, 0], [0.1 * s, 0], [0.42 * s, 0.5 * s], [0.42 * s, 0.8 * s], [-0.05, 0.8 * s]]
  : moulding([['f', 0.12 * s, 0.05 * s], ['o', 0.1 * s, 0.07 * s], ['f', 0.05 * s, 0.02 * s], ['f', 0.2 * s, 0.2 * s], ['s', 0.16 * s, 0.1 * s], ['f', 0.05 * s, 0.02 * s]], 0, 0, lod ? 2 : 4).concat([[-0.05, 0.68 * s]]));

// ---------- column (Corinthian flavour) ----------
// h: total height, D: lower diameter. Axis at x=z=0, base at y=0.
export function column(lod, h, D, half = false) {
  const m = new MB(); m.set(MAT.MARBLE, STONE2);
  const R = D / 2, hb = 0.5 * D, hc = 1.12 * D, hs = h - hb - hc;
  const seg = lod === 0 ? 20 : lod === 1 ? 10 : 6;
  if (lod < 2) {
    // attic base: plinth, torus, scotia, torus
    m.box(-R * 1.42, 0, -R * 1.42, R * 1.42, 0.15 * D, R * 1.42);
    const bp = lod ? [[R * 1.36, 0.15 * D], [R * 1.36, 0.3 * D], [R * 1.12, 0.36 * D], [R * 1.2, 0.5 * D], [R, 0.5 * D]]
      : [[R * 1.3, 0.15 * D], [R * 1.4, 0.19 * D], [R * 1.4, 0.26 * D], [R * 1.3, 0.3 * D], [R * 1.14, 0.32 * D], [R * 1.1, 0.37 * D], [R * 1.16, 0.41 * D], [R * 1.25, 0.43 * D], [R * 1.25, 0.47 * D], [R * 1.14, 0.5 * D], [R, 0.5 * D]];
    m.lathe(bp, seg, { crease: 0.3 });
  }
  // shaft with entasis (+ flutes at LOD0)
  const y0 = lod < 2 ? hb : 0, y1 = lod < 2 ? hb + hs : h * 0.9;
  if (lod === 0) {
    m.grid(144, 16, (u, v) => {
      const a = u * 2 * PI, t = v, rr = R * (1 - 0.15 * Math.pow(t, 1.7));
      const fl = Math.abs(Math.sin(a * 12)), ends = Math.min(1, Math.min(t, 1 - t) / 0.035);
      const r = rr * (1 - 0.055 * Math.pow(fl, 0.75) * Math.sqrt(ends));
      return [Math.cos(a) * r, y0 + (y1 - y0) * t, Math.sin(a) * r];
    }, true, (u) => 0.72 + 0.28 * (1 - Math.abs(Math.sin(u * 2 * PI * 12))));
    m.ao = 1;
  } else m.lathe([[R, y0], [R * 0.96, y0 + (y1 - y0) * 0.5], [R * 0.85, y1]], seg, { crease: -1 });
  const yc = y1, Rt = R * 0.85;
  if (lod === 0) {
    // astragal + bell
    m.lathe([[Rt, yc], [Rt * 1.1, yc + 0.03 * D], [Rt * 1.1, yc + 0.07 * D], [Rt, yc + 0.09 * D], [Rt * 0.98, yc + 0.5 * hc], [Rt * 1.3, yc + 0.9 * hc]], 16, { crease: 0.2 });
    // two tiers of acanthus leaves
    for (let tier = 0; tier < 2; tier++) for (let k = 0; k < 8; k++) {
      const a = (k + tier * 0.5) / 8 * 2 * PI, ca = Math.cos(a), sa = Math.sin(a);
      const lh = hc * (tier ? 0.62 : 0.4), lw = Rt * (tier ? 0.34 : 0.4), yb = yc + 0.09 * D;
      m.ao = 0.85;
      m.grid(2, 5, (u, v) => {
        const curl = v * v, out = Rt * (1.02 + 0.42 * curl + (tier ? 0.06 : 0)) + Math.sin(v * PI) * 0.03 * D, wv = (u - 0.5) * lw * (1 - 0.55 * v * v) * 2;
        const yy = yb + lh * (v - 0.22 * curl * curl * v);
        const bow = (1 - Math.abs(u - 0.5) * 2) * 0.03 * D;
        return [ca * (out + bow) - sa * wv, yy, sa * (out + bow) + ca * wv];
      });
    }
    m.ao = 1;
    // corner volutes
    for (let k = 0; k < 4; k++) {
      const a = (k + 0.5) / 4 * 2 * PI, ca = Math.cos(a), sa = Math.sin(a), r0 = Rt * 1.42, yy = yc + hc * 0.8;
      const v = new MB(); v.set(MAT.MARBLE, STONE2);
      v.lathe([[0.001, -0.05 * D], [0.115 * D, -0.05 * D], [0.115 * D, 0.05 * D], [0.001, 0.05 * D]], 10, { crease: 0.3 });
      m.add(v, M.mul(M.T(ca * r0, yy, sa * r0), M.RY(-a + PI / 4), M.RZ(PI / 2)));
      m.add(v, M.mul(M.T(ca * r0, yy, sa * r0), M.RY(-a - PI / 4), M.RZ(PI / 2)));
    }
    // abacus with a small moulding
    const A = Rt * 1.62;
    m.box(-A, yc + 0.88 * hc, -A, A, yc + hc, A);
    m.box(-A * 0.9, yc + 0.8 * hc, -A * 0.9, A * 0.9, yc + 0.88 * hc, A * 0.9, 'Y');
  } else if (lod === 1) {
    m.lathe([[Rt, yc], [Rt * 1.1, yc + 0.06 * D], [Rt * 1.05, yc + 0.4 * hc], [Rt * 1.5, yc + 0.85 * hc]], seg, { crease: -1 });
    const A = Rt * 1.6; m.box(-A, yc + 0.85 * hc, -A, A, yc + hc, A);
  } else { const A = Rt * 1.45; m.box(-A, y1, -A, A, h, A); }
  void half;
  return m;
}

// wall (z = 0, facing +z) with an arched opening; also builds the reveal and the back panel
function archWall(m, x0, x1, y0, y1, cx, ys, R, yb, seg, depth, glassMat, wallMat, col) {
  m.set(wallMat, col);
  if (cx - R > x0) m.quad([x0, y0, 0], [cx - R, y0, 0], [cx - R, y1, 0], [x0, y1, 0]);
  if (x1 > cx + R) m.quad([cx + R, y0, 0], [x1, y0, 0], [x1, y1, 0], [cx + R, y1, 0]);
  if (yb > y0) m.quad([cx - R, y0, 0], [cx + R, y0, 0], [cx + R, yb, 0], [cx - R, yb, 0]);
  for (let s = 0; s < seg; s++) {
    const a0 = PI - (PI * s) / seg, a1 = PI - (PI * (s + 1)) / seg;
    const p0 = [cx + R * Math.cos(a0), ys + R * Math.sin(a0), 0], p1 = [cx + R * Math.cos(a1), ys + R * Math.sin(a1), 0];
    m.quad(p0, p1, [p1[0], y1, 0], [p0[0], y1, 0]);
  }
  if (depth > 0) {
    // reveal: sides, sill and arch soffit
    m.set(MAT.MARBLE, col, 0.75);
    m.quad([cx - R, yb, -depth], [cx - R, yb, 0], [cx - R, ys, 0], [cx - R, ys, -depth]);
    m.quad([cx + R, yb, 0], [cx + R, yb, -depth], [cx + R, ys, -depth], [cx + R, ys, 0]);
    m.quad([cx - R, yb, 0], [cx - R, yb, -depth], [cx + R, yb, -depth], [cx + R, yb, 0]);
    const n = new MB(); n.set(MAT.MARBLE, col, 0.7);
    n.sweep([[R, -depth], [R, 0]], arcFrames(cx, ys, 0, 0, PI, seg), { crease: -1 });
    m.add(n);
    if (glassMat) {
      const bars = gBars && glassMat === MAT.GLASS;
      m.set(bars ? MAT.GLASSP : glassMat, glassMat === MAT.GLASS ? GLASS : [0.2, 0.2, 0.2], 0.8);
      m.quad([cx - R, yb, -depth], [cx + R, yb, -depth], [cx + R, ys + R, -depth], [cx - R, ys + R, -depth]);
      if (bars) {
        m.set(MAT.MARBLE, [0.8, 0.78, 0.72], 0.8);
        const z0 = -depth + 0.02, z1 = -depth + 0.07, t = 0.016;
        for (const dx of [-R / 3, R / 3]) m.box(cx + dx - t, yb, z0, cx + dx + t, ys + Math.sqrt(R * R - (Math.abs(dx) + t) * (Math.abs(dx) + t)) - 0.01, z1, 'z');
        m.box(cx - 0.03, yb, z0, cx + 0.03, ys + R - 0.01, z1 + 0.02, 'z');
        for (let y = yb + 0.6; y < ys + R - 0.2; y += 0.6) { const yt = y + t, hw = (yt <= ys ? R : Math.sqrt(R * R - (yt - ys) * (yt - ys))) - 0.01; m.box(cx - hw, y - t, z0, cx + hw, y + t, z1, 'z'); }
      }
    }
  }
  m.set(MAT.MARBLE, col, 1);
}
function rectWall(m, x0, x1, y0, y1, a0, a1, b0, b1, depth, glassMat, wallMat, col) {
  m.set(wallMat, col);
  m.quad([x0, y0, 0], [a0, y0, 0], [a0, y1, 0], [x0, y1, 0]); m.quad([a1, y0, 0], [x1, y0, 0], [x1, y1, 0], [a1, y1, 0]);
  if (b0 > y0) m.quad([a0, y0, 0], [a1, y0, 0], [a1, b0, 0], [a0, b0, 0]);
  if (y1 > b1) m.quad([a0, b1, 0], [a1, b1, 0], [a1, y1, 0], [a0, y1, 0]);
  if (depth > 0) {
    m.set(MAT.MARBLE, col, 0.75);
    m.quad([a0, b0, -depth], [a0, b0, 0], [a0, b1, 0], [a0, b1, -depth]); m.quad([a1, b0, 0], [a1, b0, -depth], [a1, b1, -depth], [a1, b1, 0]);
    m.quad([a0, b0, 0], [a0, b0, -depth], [a1, b0, -depth], [a1, b0, 0]); m.quad([a0, b1, -depth], [a0, b1, 0], [a1, b1, 0], [a1, b1, -depth]);
    if (glassMat) {
      const bars = gBars && glassMat === MAT.GLASS;
      m.set(bars ? MAT.GLASSP : glassMat, glassMat === MAT.GLASS ? GLASS : [0.2, 0.2, 0.2], 0.8); m.quad([a0, b0, -depth], [a1, b0, -depth], [a1, b1, -depth], [a0, b1, -depth]);
      if (bars) {
        m.set(MAT.MARBLE, [0.8, 0.78, 0.72], 0.8);
        const z0 = -depth + 0.02, z1 = -depth + 0.07, t = 0.016, w = a1 - a0;
        for (const f of [1 / 3, 2 / 3]) m.box(a0 + w * f - t, b0, z0, a0 + w * f + t, b1, z1, 'z');
        for (let y = b0 + 0.6; y < b1 - 0.15; y += 0.6) m.box(a0, y - t, z0, a1, y + t, z1, 'z');
      }
    }
  }
  m.set(MAT.MARBLE, col, 1);
}
// archivolt band around an arched opening, with jambs
const archivoltProf = (w, lod) => (lod ? [[0, 0], [0, 0.1], [w, 0.1], [w, 0]] : [[0, 0], [0, 0.09], [0.07, 0.09], [0.1, 0.13], [w - 0.09, 0.13], [w - 0.06, 0.1], [w, 0.1], [w, 0]]);
function archivolt(m, cx, ys, R, yb, w, seg, lod) {
  const pr = archivoltProf(w, lod).map(([a, b]) => [R + a, b]);
  m.sweep(pr, arcFrames(cx, ys, 0, 0, PI, seg), { crease: 0.5 });
  if (yb < ys) {
    const pj = archivoltProf(w, lod);
    m.sweep(pj.map(([a, b]) => [R + a, b]), [{ o: [cx, yb, 0], A: [1, 0, 0], B: [0, 0, 1] }, { o: [cx, ys, 0], A: [1, 0, 0], B: [0, 0, 1] }], { crease: 0.5 });
    m.sweep(pj.map(([a, b]) => [R + a, b]), [{ o: [cx, yb, 0], A: [-1, 0, 0], B: [0, 0, 1] }, { o: [cx, ys, 0], A: [-1, 0, 0], B: [0, 0, 1] }], { crease: 0.5 });
  }
}
function keystone(m, cx, y, w, h, d) {
  m.fan([[cx - w * 0.36, y, d], [cx + w * 0.36, y, d], [cx + w * 0.5, y + h, d * 1.25], [cx - w * 0.5, y + h, d * 1.25]]);
  m.quad([cx - w * 0.36, y, 0], [cx - w * 0.36, y, d], [cx - w * 0.5, y + h, d * 1.25], [cx - w * 0.5, y + h, 0]);
  m.quad([cx + w * 0.36, y, d], [cx + w * 0.36, y, 0], [cx + w * 0.5, y + h, 0], [cx + w * 0.5, y + h, d * 1.25]);
  m.quad([cx - w * 0.5, y + h, d * 1.25], [cx + w * 0.5, y + h, d * 1.25], [cx + w * 0.5, y + h, 0], [cx - w * 0.5, y + h, 0]);
  m.quad([cx - w * 0.36, y, 0], [cx + w * 0.36, y, 0], [cx + w * 0.36, y, d], [cx - w * 0.36, y, d]);
}
function dentils(m, x0, x1, y, d0, sz) {
  m.ao = 0.8;
  const n = Math.round((x1 - x0) / (sz * 2));
  for (let k = 0; k < n; k++) { const x = x0 + (k + 0.25) * (x1 - x0) / n; m.box(x, y, d0, x + sz, y + sz * 1.5, d0 + sz * 0.95, 'z'); }
  m.ao = 1;
}
const baluProf = [[0.075, 0], [0.075, 0.05], [0.045, 0.08], [0.06, 0.16], [0.095, 0.3], [0.088, 0.38], [0.04, 0.6], [0.04, 0.66], [0.062, 0.7], [0.062, 0.75], [0.045, 0.77], [0.075, 0.8]];
function baluster(m, x, y, z, s, lod) {
  const b = new MB(); b.set(MAT.MARBLE, STONE2);
  if (lod === 0) b.lathe(baluProf, 10, { crease: 0.2 }); else b.lathe([[0.07, 0], [0.045, 0.08], [0.095, 0.32], [0.04, 0.62], [0.07, 0.8]], 5, { crease: -1 });
  m.add(b, M.mul(M.T(x, y, z), M.S(s)));
}
const urnProf = [[0.12, 0], [0.12, 0.05], [0.06, 0.1], [0.07, 0.16], [0.2, 0.36], [0.22, 0.48], [0.16, 0.58], [0.1, 0.62], [0.13, 0.66], [0.05, 0.8], [0.03, 0.9], [0.05, 0.95], [0, 1.0]];

// ---------- facade bays ----------
export function bay(type, lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE);
  const H = TIER[type];
  gBars = lod === 0;
  if (lod === 3) {
    // far impostor: wall, dark window, cornice
    m.set(type === 'base' ? MAT.RUSTIC : MAT.ASHLAR, STONE); m.quad([0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0]);
    if (type !== 'blank') { m.set(type === 'loggia' ? MAT.DARK : MAT.GLASS, type === 'loggia' ? [0.3, 0.3, 0.3] : GLASS); const wy = type === 'attic' ? [1.6, 3.4] : type === 'base' ? [0.4, 5.5] : [2.6, 7.3]; m.quad([1.5, wy[0], 0.05], [3.5, wy[0], 0.05], [3.5, wy[1], 0.05], [1.5, wy[1], 0.05]); }
    m.set(MAT.MARBLE, STONE, 0.9);
    if (type === 'attic' || type === 'base') m.box(0, H - 0.8, 0, W, H, 0.45, 'xXz');
    else { m.box(0, H - 2.05, 0, W, H, 1.2, 'xXz'); m.box(-0.4, 0, 0, 0.4, H - 2.05, 0.9, 'z'); }
    return m;
  }
  const seg = lod === 0 ? 36 : lod === 1 ? 12 : 6;
  if (type === 'base') {
    // rusticated ground storey with an arched doorway
    archWall(m, 0, W, 0, H, W / 2, 4.6, 1.35, 0, seg, 0.9, MAT.DARK, MAT.RUSTIC, STONE);
    if (lod < 2) {
      m.set(MAT.MARBLE, STONE);
      const pl = new MB(); pl.set(MAT.RUSTIC, STONE); pl.extrudeX([[0, 0], [0.2, 0], [0.2, 0.75], [0.08, 0.85], [0, 0.85]].map(([d, y]) => [d, y]), 0, W / 2 - 1.35); m.add(pl); m.add(pl, M.T(W / 2 + 1.35, 0, 0));
      archivolt(m, W / 2, 4.6, 1.35, 4.6, 0.55, seg, lod + 1);
      keystone(m, W / 2, 5.75, 0.8, 1.2, 0.3);
    }
    const c = new MB(); c.set(MAT.MARBLE, STONE); c.extrudeX(corniceProf(lod, 1.15), 0, W); m.add(c, M.T(0, H - 0.8, 0));
    return m;
  }
  if (type === 'attic') {
    rectWall(m, 0, W, 0, H, W / 2 - 0.85, W / 2 + 0.85, 1.5, 3.5, 0.4, MAT.GLASS, MAT.ASHLAR, STONE);
    if (lod < 2) {
      m.set(MAT.MARBLE, STONE2);
      // window frame
      m.box(W / 2 - 1.1, 1.3, 0, W / 2 - 0.85, 3.7, 0.12, 'z'); m.box(W / 2 + 0.85, 1.3, 0, W / 2 + 1.1, 3.7, 0.12, 'z');
      m.box(W / 2 - 1.2, 3.5, 0, W / 2 + 1.2, 3.82, 0.2, 'z'); m.box(W / 2 - 1.25, 1.22, 0, W / 2 + 1.25, 1.5, 0.24, 'z');
      // pilaster strip
      m.box(-0.45, 0, 0, 0.45, H - 0.75, 0.14, 'z'); m.box(-0.55, 0, 0, 0.55, 0.5, 0.2, 'z'); m.box(-0.55, H - 1.15, 0, 0.55, H - 0.75, 0.2, 'z');
    }
    const c = new MB(); c.set(MAT.MARBLE, STONE); c.extrudeX(corniceProf(lod, 1.0), 0, W); m.add(c, M.T(0, H - 0.72, 0));
    return m;
  }
  // ----- principal storeys: plinth, engaged column, opening, full entablature -----
  const yE = H - 2.05, yP = 1.5, hc = yE - yP, D = 0.78;
  const col = STONE;
  if (type === 'arch' || type === 'loggia') {
    const open = type === 'loggia', R = open ? 1.55 : 1.15, yb = open ? yP : 2.7, ys = open ? 6.0 : 6.25;
    archWall(m, 0, W, 0, yE, W / 2, ys, R, yb, seg, open ? 0.9 : 0.55, open ? 0 : MAT.GLASS, MAT.ASHLAR, col);
    if (open) {
      // deep shaded gallery behind the arcade
      m.set(MAT.ASHLAR, [0.5, 0.48, 0.44], 0.5);
      m.quad([0, yP, -3.4], [W, yP, -3.4], [W, yE, -3.4], [0, yE, -3.4]);
      m.set(MAT.PAVE, [0.6, 0.58, 0.53], 0.6); m.quad([0, yP, -3.4], [0, yP, -0.9], [W, yP, -0.9], [W, yP, -3.4]);
      m.set(MAT.ASHLAR, [0.5, 0.48, 0.44], 0.4); m.quad([0, yE, -0.9], [0, yE, -3.4], [W, yE, -3.4], [W, yE, -0.9]);
      m.set(MAT.DARK, [0.25, 0.22, 0.2], 0.5); m.quad([W / 2 - 0.9, yP, -3.35], [W / 2 + 0.9, yP, -3.35], [W / 2 + 0.9, yP + 4.2, -3.35], [W / 2 - 0.9, yP + 4.2, -3.35]);
      m.set(MAT.MARBLE, col, 1);
      if (lod < 2) for (let k = 0; k < 7; k++) baluster(m, W / 2 - R + 0.22 + k * (2 * R - 0.44) / 6, yP + 0.12, -0.4, 1.0, lod);
      if (lod < 2) { m.box(W / 2 - R, yP, -0.58, W / 2 + R, yP + 0.12, -0.22); m.box(W / 2 - R, yP + 0.92, -0.6, W / 2 + R, yP + 1.06, -0.2); }
      else { m.set(MAT.BALSLAB, STONE2); m.box(W / 2 - R, yP, -0.5, W / 2 + R, yP + 1.06, -0.3); m.set(MAT.MARBLE, col); }
    }
    if (lod < 2) {
      m.set(MAT.MARBLE, STONE2);
      archivolt(m, W / 2, ys, R, yb, 0.34, seg, lod);
      keystone(m, W / 2, ys + R - 0.05, 0.5, 0.75, 0.26);
      // imposts
      m.box(W / 2 - R - 0.5, ys - 0.16, 0, W / 2 - R + 0.02, ys + 0.04, 0.2, 'z'); m.box(W / 2 + R - 0.02, ys - 0.16, 0, W / 2 + R + 0.5, ys + 0.04, 0.2, 'z');
      if (!open) {
        // sill on consoles and an apron panel
        m.box(W / 2 - R - 0.42, yb - 0.2, 0, W / 2 + R + 0.42, yb, 0.36, 'z');
        m.box(W / 2 - R - 0.3, yb - 0.62, 0, W / 2 - R - 0.02, yb - 0.2, 0.26, 'z'); m.box(W / 2 + R + 0.02, yb - 0.62, 0, W / 2 + R + 0.3, yb - 0.2, 0.26, 'z');
        if (lod === 0) { m.ao = 0.8; m.box(W / 2 - R + 0.1, 1.72, 0, W / 2 + R - 0.1, yb - 0.3, 0.07, 'z'); m.ao = 1; m.box(W / 2 - R + 0.3, 1.86, 0, W / 2 + R - 0.3, yb - 0.44, 0.12, 'z'); }
        // spandrel tablet
        if (lod === 0) { m.box(W / 2 - 1.2, ys + R + 0.72, 0, W / 2 + 1.2, yE - 0.3, 0.06, 'z'); m.box(W / 2 - 1.05, ys + R + 0.84, 0, W / 2 + 1.05, yE - 0.42, 0.11, 'z'); }
      }
    }
  } else if (type === 'niche') {
    const a0 = W / 2 - 0.95, a1 = W / 2 + 0.95, b0 = 2.7, b1 = 6.5;
    rectWall(m, 0, W, 0, yE, a0, a1, b0, b1, 0.5, MAT.GLASS, MAT.ASHLAR, col);
    if (lod < 2) {
      m.set(MAT.MARBLE, STONE2);
      // architrave surround
      m.box(a0 - 0.3, b0, 0, a0, b1 + 0.3, 0.13, 'z'); m.box(a1, b0, 0, a1 + 0.3, b1 + 0.3, 0.13, 'z'); m.box(a0, b1, 0, a1, b1 + 0.3, 0.13, 'z');
      m.box(a0 - 0.5, b0 - 0.22, 0, a1 + 0.5, b0, 0.34, 'z');
      m.box(a0 - 0.34, b0 - 0.66, 0, a0 - 0.04, b0 - 0.22, 0.24, 'z'); m.box(a1 + 0.04, b0 - 0.66, 0, a1 + 0.34, b0 - 0.22, 0.24, 'z');
      // frieze + pediment on consoles
      m.box(a0 - 0.3, b1 + 0.3, 0, a1 + 0.3, b1 + 0.62, 0.1, 'z');
      const pd = new MB(); pd.set(MAT.MARBLE, STONE2); pd.extrudeX(corniceProf(lod, 0.5), a0 - 0.5, a1 + 0.5); m.add(pd, M.T(0, b1 + 0.62, 0));
      const ph = 0.75, py = b1 + 0.96, pw = a1 - a0 + 1.3, px = W / 2;
      m.set(MAT.MARBLE, STONE2, 0.85); m.fan([[px - pw / 2, py, 0.1], [px + pw / 2, py, 0.1], [px, py + ph, 0.1]]);
      m.set(MAT.MARBLE, STONE2, 1);
      m.quad([px - pw / 2 - 0.05, py - 0.02, 0], [px - pw / 2 - 0.05, py - 0.02, 0.4], [px, py + ph + 0.1, 0.4], [px, py + ph + 0.1, 0]);
      m.quad([px + pw / 2 + 0.05, py - 0.02, 0.4], [px + pw / 2 + 0.05, py - 0.02, 0], [px, py + ph + 0.1, 0], [px, py + ph + 0.1, 0.4]);
      m.quad([px - pw / 2 - 0.05, py - 0.02, 0.4], [px - pw / 2 + 0.2, py - 0.02, 0.4], [px, py + ph - 0.12, 0.4], [px, py + ph + 0.1, 0.4]);
      m.quad([px + pw / 2 - 0.2, py - 0.02, 0.4], [px + pw / 2 + 0.05, py - 0.02, 0.4], [px, py + ph + 0.1, 0.4], [px, py + ph - 0.12, 0.4]);
      m.quad([px - pw / 2 + 0.2, py - 0.02, 0.4], [px - pw / 2 + 0.2, py - 0.02, 0.1], [px, py + ph - 0.12, 0.1], [px, py + ph - 0.12, 0.4]);
      m.quad([px + pw / 2 - 0.2, py - 0.02, 0.1], [px + pw / 2 - 0.2, py - 0.02, 0.4], [px, py + ph - 0.12, 0.4], [px, py + ph - 0.12, 0.1]);
    }
  } else { m.set(MAT.ASHLAR, col); m.quad([0, 0, 0], [W, 0, 0], [W, yE, 0], [0, yE, 0]); if (lod === 0) { m.set(MAT.MARBLE, STONE2, 0.85); m.box(1.2, 2.4, 0, W - 1.2, yE - 0.9, 0.06, 'z'); m.ao = 1; m.box(1.45, 2.65, 0, W - 1.45, yE - 1.15, 0.12, 'z'); } }
  // wall behind the entablature
  m.set(MAT.ASHLAR, col); m.quad([0, yE, 0], [W, yE, 0], [W, H, 0], [0, H, 0]);
  // plinth course, pedestal, pilaster, column
  m.set(MAT.MARBLE, col);
  const pl = new MB(); pl.set(MAT.MARBLE, col); pl.extrudeX(plinthProf(lod), 0.62, W - 0.62); m.add(pl);
  pedestal(m, 0, lod);
  m.set(MAT.MARBLE, col, 0.8); m.box(-0.5, yP, 0, 0.5, yE, 0.13, 'z'); m.ao = 1;
  m.add(column(lod, hc, D), M.T(0, yP, 0.53));
  // entablature
  const e = new MB(); e.set(MAT.MARBLE, col); e.extrudeX(entabProf(lod), 0, W, 0.5); m.add(e, M.T(0, yE, 0));
  if (lod === 0) {
    m.set(MAT.MARBLE, STONE2); dentils(m, 0, W, yE + 1.42, 1.02, 0.1);
    // modillions under the corona and paterae along the frieze
    for (let k = 0; k < 10; k++) { const x = (k + 0.5) * W / 10; m.box(x - 0.09, yE + 1.62, 1.1, x + 0.09, yE + 1.78, 1.5, 'zY'); }
    const pt = new MB(); pt.set(MAT.MARBLE, STONE2, 0.9); pt.lathe([[0.001, 0.07], [0.05, 0.075], [0.07, 0.04], [0.13, 0.045], [0.16, 0.02], [0.17, 0]], 14, { crease: 0.4 });
    for (let k = 0; k < 5; k++) m.add(pt, M.mul(M.T((k + 0.5) * W / 5, yE + 1.04, 0.84), M.RX(PI / 2)));
  }
  return m;
}
function pedestal(m, x, lod) {
  m.set(MAT.MARBLE, STONE);
  if (lod >= 2) { m.box(x - 0.6, 0, 0, x + 0.6, 1.5, 1.12, 'z'); return; }
  m.box(x - 0.56, 0.26, 0, x + 0.56, 1.3, 1.09, 'z');
  m.box(x - 0.68, 0, 0, x + 0.68, 0.26, 1.2, 'z'); m.box(x - 0.66, 1.3, 0, x + 0.66, 1.5, 1.18, 'z');
  if (lod === 0) { m.ao = 0.85; m.box(x - 0.36, 0.46, 1.09, x + 0.36, 1.12, 1.12, 'z'); m.ao = 1; }
}
// Corner of a block: origin at the outer vertical edge, pier in x<=0, z<=0. Faces +z and +x.
export function corner(type, lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE);
  const H = TIER[type], p = PIER;
  const frames = [{ o: [-p, 0, 0], A: [0, 0, 1], B: [0, 1, 0] }, { o: [0, 0, 0], A: [1, 0, 1], B: [0, 1, 0], NA: [0, 0, 1], NB: [0, 1, 0] }, { o: [0, 0, 0], A: [1, 0, 1], B: [0, 1, 0], NA: [1, 0, 0], NB: [0, 1, 0] }, { o: [0, 0, -p], A: [1, 0, 0], B: [0, 1, 0] }];
  const sweepL = (prof, y, mat = MAT.MARBLE) => { const s = new MB(); s.set(mat, STONE); s.sweep(prof, frames, { crease: 0.5, facet: true }); m.add(s, M.T(0, y, 0)); };
  const wm = type === 'base' ? MAT.RUSTIC : MAT.ASHLAR;
  m.set(wm, STONE); m.quad([-p, 0, 0], [0, 0, 0], [0, H, 0], [-p, H, 0]); m.quad([0, 0, 0], [0, 0, -p], [0, H, -p], [0, H, 0]);
  m.set(MAT.MARBLE, STONE);
  if (type === 'base') { sweepL(corniceProf(lod, 1.15), H - 0.8); if (lod < 2) sweepL([[0, 0], [0.2, 0], [0.2, 0.75], [0.08, 0.85], [0, 0.85]], 0, MAT.RUSTIC); return m; }
  if (type === 'attic') {
    sweepL(corniceProf(lod, 1.0), H - 0.72);
    if (lod < 2) { m.box(-p - 0.45, 0, 0, -p + 0.45, H - 0.75, 0.14, 'z'); m.box(-p + 0.5, 0, 0, -0.0, H - 0.75, 0.1, 'z'); m.box(0, 0, -p + 0.5, 0.1, H - 0.75, 0, 'x'); }
    return m;
  }
  const yE = H - 2.05, yP = 1.5;
  sweepL(entabProf(lod), yE);
  sweepL(plinthProf(lod), 0);
  if (lod < 3) {
    // closing column of this facade
    pedestal(m, -p, lod);
    m.set(MAT.MARBLE, STONE, 0.8); m.box(-p - 0.5, yP, 0, -p + 0.5, yE, 0.13, 'z'); m.ao = 1;
    m.add(column(Math.min(lod, 2), yE - yP, 0.78), M.T(-p, yP, 0.53));
    // corner pier faces
    if (lod < 2) { m.set(MAT.MARBLE, STONE, 0.9); m.box(-p + 0.75, yP, 0, 0, yE, 0.1, 'zX'); m.box(0, yP, -p + 0.75, 0.1, yE, 0, 'xZ'); m.ao = 1; }
  }
  return m;
}

// ---------- balustrade (W long, along x, centred on z=0, base y=0) ----------
export function balustrade(lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE2);
  const h = 1.3;
  // pedestal post at x = 0
  if (lod < 2) {
    m.box(-0.36, 0, -0.36, 0.36, 0.16, 0.36); m.box(-0.3, 0.16, -0.3, 0.3, h - 0.14, 0.3); m.box(-0.38, h - 0.14, -0.38, 0.38, h, 0.38);
    const u = new MB(); u.set(MAT.MARBLE, STONE2); u.lathe(urnProf, lod ? 6 : 12, { crease: 0.3 }); m.add(u, M.mul(M.T(0, h, 0), M.S(1.05)));
    m.box(0.36, 0, -0.2, W - 0.36, 0.14, 0.2);
    const r = new MB(); r.set(MAT.MARBLE, STONE2);
    r.extrudeX(lod ? [[-0.22, 0], [-0.22, 0.14], [0.22, 0.14], [0.22, 0], [-0.22, 0]] : [[-0.17, 0], [-0.23, 0.05], [-0.23, 0.11], [-0.18, 0.15], [0.18, 0.15], [0.23, 0.11], [0.23, 0.05], [0.17, 0], [-0.17, 0]], 0.36, W - 0.36, 0.6);
    m.add(r, M.T(0, h - 0.29, 0));
    const n = 12;
    for (let k = 0; k < n; k++) baluster(m, 0.36 + (k + 0.5) * (W - 0.72) / n, 0.14, 0, 1.09, lod);
  } else {
    m.box(-0.34, 0, -0.34, 0.34, h + (lod === 2 ? 0.6 : 0), 0.34);
    m.box(0.34, 0, -0.2, W - 0.34, 0.14, 0.2, 'xX'); m.box(0.34, h - 0.29, -0.22, W - 0.34, h - 0.14, 0.22, 'xX');
    m.set(MAT.BALSLAB, STONE2, 0.8); m.box(0.34, 0.14, -0.05, W - 0.34, h - 0.29, 0.05, 'xXyY');
  }
  return m;
}

// ---------- dome (drum radius 1) ----------
export function dome(lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE);
  const seg = lod === 0 ? 48 : lod === 1 ? 24 : 12, nc = 16;
  m.lathe([[1.16, 0], [1.16, 0.1], [1.06, 0.1], [1.06, 0.2], [0.9, 0.2], [0.9, 1.0]], seg, { crease: 0.5 });
  if (lod < 2) {
    for (let k = 0; k < nc; k++) {
      const a = (k / nc) * 2 * PI;
      m.add(column(Math.max(lod, 1), 0.8, 0.105), M.T(Math.cos(a) * 1.0, 0.2, Math.sin(a) * 1.0));
      // windows between the columns
      const b = ((k + 0.5) / nc) * 2 * PI, w = new MB(); w.set(MAT.GLASS, GLASS, 0.8);
      w.quad([-0.09, 0.3, 0], [0.09, 0.3, 0], [0.09, 0.78, 0], [-0.09, 0.78, 0]);
      if (lod === 0) { w.set(MAT.MARBLE, STONE2); w.box(-0.12, 0.26, 0, 0.12, 0.3, 0.03, 'z'); w.box(-0.12, 0.78, 0, 0.12, 0.83, 0.03, 'z'); w.box(-0.12, 0.3, 0, -0.09, 0.78, 0.02, 'z'); w.box(0.09, 0.3, 0, 0.12, 0.78, 0.02, 'z'); }
      m.add(w, M.mul(M.RY(-b + PI / 2), M.T(0, 0, 0.905)));
    }
  }
  // entablature ring, attic, ribs
  const ep = (lod >= 2 ? [[0.9, 1.0], [1.12, 1.0], [1.16, 1.2], [0.95, 1.2]] : moulding([['f', 0.06, 0.16], ['f', 0.07, -0.03], ['o', 0.03, 0.03], ['f', 0.04, 0.07], ['s', 0.03, 0.03]], 0.9, 1.0, 2).concat([[0.93, 1.23]]));
  m.set(MAT.MARBLE, STONE); m.lathe(ep, seg, { crease: 0.5 });
  m.lathe([[0.93, 1.2], [0.93, 1.4], [0.98, 1.42], [0.98, 1.46], [0.9, 1.47]], seg, { crease: 0.5 });
  m.set(MAT.LEAD, LEADC);
  const ribs = 16, y0 = 1.47, Rd = 0.9, Hd = 0.98;
  if (lod < 2) {
    m.grid(lod ? 64 : 128, lod ? 10 : 18, (u, v) => {
      const a = u * 2 * PI, t = v * PI / 2, rib = Math.pow(Math.abs(Math.cos(a * ribs / 2)), 14) * 0.035;
      const r = Rd * Math.cos(t) * (1 + rib) + 0.02 * Math.sin(t), y = y0 + Hd * Math.pow(Math.sin(t), 0.92);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    }, true);
  } else m.lathe([[0.9, y0], [0.83, y0 + 0.38], [0.64, y0 + 0.7], [0.36, y0 + 0.9], [0.1, y0 + Hd]], seg, { crease: -1 });
  // lantern
  const yl = y0 + Hd - 0.03;
  m.set(MAT.MARBLE, STONE2);
  m.lathe([[0.22, yl - 0.02], [0.22, yl + 0.04], [0.15, yl + 0.04], [0.15, yl + 0.36], [0.2, yl + 0.37], [0.2, yl + 0.41], [0.16, yl + 0.42]], lod < 2 ? 12 : 6, { crease: 0.5 });
  if (lod === 0) for (let k = 0; k < 8; k++) { const a = (k / 8) * 2 * PI; m.add(column(1, 0.31, 0.04), M.T(Math.cos(a) * 0.175, yl + 0.04, Math.sin(a) * 0.175)); }
  if (lod < 2) for (let k = 0; k < 8; k++) { const b = ((k + 0.5) / 8) * 2 * PI, w = new MB(); w.set(MAT.DARK, [0.3, 0.3, 0.3]); w.quad([-0.035, 0.08, 0], [0.035, 0.08, 0], [0.035, 0.3, 0], [-0.035, 0.3, 0]); m.add(w, M.mul(M.T(0, yl, 0), M.RY(-b + PI / 2), M.T(0, 0, 0.152))); }
  m.set(MAT.LEAD, LEADC); m.lathe([[0.17, yl + 0.42], [0.15, yl + 0.5], [0.09, yl + 0.57], [0.03, yl + 0.6]], lod < 2 ? 12 : 6, { crease: -1 });
  m.set(MAT.GOLD, GOLD); m.lathe([[0.012, yl + 0.59], [0.045, yl + 0.63], [0.012, yl + 0.67], [0.009, yl + 0.95], [0, yl + 0.97]], 6, { crease: 0.3 });
  return m;
}
// ---------- needle spire (height 1) ----------
export function spire(lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE2);
  const seg = lod === 0 ? 8 : lod === 1 ? 8 : 4, k = 0.5;
  const P = (a) => a.map(([r, y]) => [r * k, y]);
  m.lathe(P([[0.075, 0], [0.085, 0.012], [0.07, 0.03], [0.07, 0.11], [0.09, 0.118], [0.09, 0.132], [0.062, 0.14], [0.052, 0.22], [0.058, 0.225], [0.058, 0.235], [0.045, 0.24]]), seg, { facet: true, crease: 0.6 });
  if (lod < 2) for (let q = 0; q < 8; q++) { const a = ((q + 0.5) / 8) * 2 * PI, w = new MB(); w.set(MAT.DARK, [0.3, 0.3, 0.3]); w.quad([-0.006, 0.04, 0], [0.006, 0.04, 0], [0.006, 0.1, 0], [-0.006, 0.1, 0]); m.add(w, M.mul(M.RY(-a + PI / 2), M.T(0, 0, 0.066 * k))); }
  if (lod < 2) for (let q = 0; q < 4; q++) { const a = ((q + 0.5) / 4) * 2 * PI, s = new MB(); s.set(MAT.MARBLE, STONE2); s.lathe([[0.007, 0], [0.008, 0.06], [0.001, 0.13]], 4, { facet: true }); m.add(s, M.T(Math.cos(a) * 0.075 * k, 0.132, Math.sin(a) * 0.075 * k)); }
  m.set(MAT.MARBLE, STONE2);
  m.lathe(P([[0.045, 0.24], [0.036, 0.42], [0.043, 0.425], [0.043, 0.437], [0.034, 0.442], [0.022, 0.68], [0.028, 0.684], [0.028, 0.694], [0.02, 0.698], [0.006, 0.955]]), seg, { facet: true, crease: 0.6 });
  m.set(MAT.GOLD, GOLD); m.lathe(P([[0.004, 0.95], [0.016, 0.962], [0.004, 0.975], [0, 1.0]]), 6);
  return m;
}
// ---------- bartizan turret (body radius 1, y=0 at the base of the body, corbel below) ----------
export function turret(lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE);
  const seg = lod === 0 ? 20 : lod === 1 ? 12 : 6;
  m.lathe(lod < 2 ? [[0.02, -1.75], [0.2, -1.7], [0.26, -1.55], [0.3, -1.3], [0.5, -1.2], [0.56, -1.05], [0.6, -0.8], [0.84, -0.66], [0.92, -0.45], [0.95, -0.3], [1.1, -0.22], [1.1, 0], [1.0, 0], [1.0, 3.1], [1.12, 3.2], [1.16, 3.4], [1.0, 3.45]] : [[0.05, -1.75], [0.58, -0.95], [1.08, -0.22], [1.0, 0], [1.0, 3.2], [1.15, 3.4]], seg, { crease: 0.6 });
  if (lod < 2) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 2 * PI, w = new MB(); w.set(MAT.GLASS, GLASS, 0.8);
    w.quad([-0.17, 1.0, 0], [0.17, 1.0, 0], [0.17, 2.3, 0], [-0.17, 2.3, 0]);
    if (lod === 0) { w.set(MAT.MARBLE, STONE2); w.box(-0.24, 0.9, 0, 0.24, 1.0, 0.07, 'z'); w.box(-0.24, 2.3, 0, 0.24, 2.44, 0.07, 'z'); w.box(-0.24, 1.0, 0, -0.17, 2.3, 0.05, 'z'); w.box(0.17, 1.0, 0, 0.24, 2.3, 0.05, 'z'); }
    m.add(w, M.mul(M.RY(-a), M.T(0, 0, 1.005)));
  }
  m.set(MAT.LEAD, LEADC);
  m.lathe([[1.14, 3.42], [1.0, 3.7], [0.72, 4.3], [0.36, 5.0], [0.08, 5.45]], seg, { crease: -1 });
  m.set(MAT.GOLD, GOLD); m.lathe([[0.03, 5.4], [0.12, 5.56], [0.03, 5.7], [0.02, 6.3], [0, 6.4]], 6);
  return m;
}
// ---------- coffer (1 x 1 in the XY plane, opening toward +z, recess into -z) ----------
export function coffer(lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE);
  const ring = (a0, z0, a1, z1, ao) => {
    m.ao = ao;
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4]; m.quad([p[0] * a0, p[1] * a0, z0], [q[0] * a0, q[1] * a0, z0], [q[0] * a1, q[1] * a1, z1], [p[0] * a1, p[1] * a1, z1]); }
  };
  if (lod === 0) {
    ring(0.5, 0, 0.41, 0, 1); ring(0.41, 0, 0.39, -0.035, 0.95); ring(0.39, -0.035, 0.36, -0.035, 0.9); ring(0.36, -0.035, 0.33, -0.1, 0.85);
    ring(0.33, -0.1, 0.29, -0.1, 0.82); ring(0.29, -0.1, 0.26, -0.165, 0.78); ring(0.26, -0.165, 0.22, -0.165, 0.75); ring(0.22, -0.165, 0.2, -0.2, 0.72);
    m.ao = 0.72; m.quad([-0.2, -0.2, -0.2], [0.2, -0.2, -0.2], [0.2, 0.2, -0.2], [-0.2, 0.2, -0.2]);
    // rosette
    const r = new MB(); r.set(MAT.MARBLE, [0.95, 0.9, 0.8], 1);
    r.grid(32, 6, (u, v) => { const a = u * 2 * PI, pet = 0.72 + 0.28 * Math.abs(Math.cos(a * 4)), rr = 0.17 * v * pet; return [Math.cos(a) * rr, Math.sin(a) * rr, -0.2 + 0.075 * Math.cos(v * PI / 2) * (0.65 + 0.35 * Math.abs(Math.cos(a * 4))) + (v < 0.25 ? 0.03 : 0)]; }, true);
    m.add(r);
  } else if (lod === 1) {
    ring(0.5, 0, 0.4, 0, 1); ring(0.4, 0, 0.34, -0.1, 0.9); ring(0.34, -0.1, 0.27, -0.1, 0.82); ring(0.27, -0.1, 0.21, -0.2, 0.76);
    m.ao = 0.72; m.quad([-0.21, -0.21, -0.2], [0.21, -0.21, -0.2], [0.21, 0.21, -0.2], [-0.21, 0.21, -0.2]);
    m.set(MAT.MARBLE, [0.95, 0.9, 0.8], 1); m.fan([0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos(k * PI / 4) * 0.13, Math.sin(k * PI / 4) * 0.13, -0.17]));
    m.set(MAT.MARBLE, STONE);
  } else { ring(0.5, 0, 0.4, 0, 1); ring(0.4, 0, 0.26, -0.17, 0.85); m.ao = 0.74; m.quad([-0.26, -0.26, -0.17], [0.26, -0.26, -0.17], [0.26, 0.26, -0.17], [-0.26, 0.26, -0.17]); }
  m.ao = 1;
  return m;
}
// ---------- console bracket (1 wide in x, projects 1 in +z, 1.4 high, top at y=0) ----------
export function bracket(lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE);
  const o = lod < 2 ? [[0, 0], [1, 0], [1, -0.16], [0.93, -0.22], [0.95, -0.36], [0.8, -0.52], [0.58, -0.62], [0.42, -0.82], [0.3, -1.08], [0.14, -1.24], [0.1, -1.4], [0, -1.4]] : [[0, 0], [1, 0], [1, -0.3], [0.15, -1.4], [0, -1.4]];
  const s = new MB(); s.set(MAT.MARBLE, STONE);
  s.sweep(o.map(([z, y]) => [z, y]), [{ o: [-0.3, 0, 0], A: [0, 0, 1], B: [0, 1, 0] }, { o: [0.3, 0, 0], A: [0, 0, 1], B: [0, 1, 0] }], { crease: 0.7 });
  m.add(s);
  m.fan(o.map(([z, y]) => [-0.3, y, z])); m.fan(o.map(([z, y]) => [0.3, y, z]).reverse());
  if (lod === 0) { const c = new MB(); c.set(MAT.MARBLE, STONE2); c.lathe([[0.001, -0.36], [0.2, -0.36], [0.2, 0.36], [0.001, 0.36]], 12, { crease: 0.3 }); m.add(c, M.mul(M.T(0, -0.2, 0.86), M.RZ(PI / 2))); m.add(c, M.mul(M.T(0, -1.22, 0.16), M.RZ(PI / 2), M.S(0.7, 1, 0.7))); }
  return m;
}
// ---------- pediment / temple front gable: width 1, height h, depth d ----------
export function pediment(lod) {
  const m = new MB(); m.set(MAT.MARBLE, STONE);
  const h = 0.22, d = 0.08;
  m.set(MAT.MARBLE, STONE, 0.85); m.fan([[-0.5, 0, 0], [0.5, 0, 0], [0, h, 0]]);
  m.set(MAT.MARBLE, STONE, 1);
  const pr = lod < 2 ? moulding([['f', 0.012, 0.01], ['o', 0.01, 0.012], ['f', 0.014, 0.025], ['s', 0.012, 0.012]], 0, 0, 2).concat([[-0.02, 0.05]]) : [[0, 0], [0.05, 0.02], [0.05, 0.05], [-0.02, 0.05]];
  const rake = (sx) => { const s = new MB(); s.set(MAT.MARBLE, STONE); const l = Math.hypot(0.5, h), ux = (0.5 / l) * sx, uy = h / l; s.sweep(pr, [{ o: [-0.54 * sx, -0.016, 0], A: [0, 0, 1], B: [-uy * sx, ux * sx, 0] }, { o: [0, h, 0], A: [0, 0, 1], B: [-uy * sx, ux * sx, 0] }], { crease: 0.5 }); m.add(s); };
  rake(1); rake(-1);
  const b = new MB(); b.set(MAT.MARBLE, STONE); b.extrudeX(pr, -0.54, 0.54, 0.5); m.add(b, M.T(0, -0.05, 0));
  m.set(MAT.TILE, [1, 1, 1]); m.quad([-0.54, 0.03, d], [0, h + 0.05, d], [0, h + 0.05, -1], [-0.54, 0.03, -1]); m.quad([0, h + 0.05, d], [0.54, 0.03, d], [0.54, 0.03, -1], [0, h + 0.05, -1]);
  return m;
}

// ---------- registration ----------
export function buildKit() {
  const L = (fn, n) => { const o = []; for (let k = 0; k < n; k++) o.push(fn(k).pack()); return o; };
  for (const t of ['base', 'arch', 'niche', 'loggia', 'attic', 'blank']) {
    defMesh('bay_' + t, L((l) => bay(t, l), 4), [34, 170, 620, 1e9]);
  }
  for (const t of ['base', 'arch', 'attic']) defMesh('corner_' + t, L((l) => corner(t, l), 4), [34, 170, 620, 1e9]);
  defMesh('balustrade', L(balustrade, 3), [38, 130, 1e9]);
  defMesh('dome', L(dome, 3), [14, 60, 1e9]);
  defMesh('spire', L(spire, 3), [3.5, 16, 1e9]);
  defMesh('turret', L(turret, 3), [22, 90, 1e9]);
  defMesh('coffer', L(coffer, 3), [28, 110, 1e9]);
  defMesh('bracket', L(bracket, 3), [40, 150, 1e9]);
  defMesh('pediment', L(pediment, 3), [8, 40, 1e9]);
  defMesh('column', [column(0, 10, 1).pack(), column(1, 10, 1).pack(), column(2, 10, 1).pack()], [45, 180, 1e9]);
  void rng;
}
