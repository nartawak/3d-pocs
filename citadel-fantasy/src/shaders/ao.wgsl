// Half resolution: screen-space ambient occlusion + sky visibility from 4 static directional depth maps.
#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var g1: texture_2d<f32>;
@group(0) @binding(2) var gd: texture_depth_2d;
@group(0) @binding(3) var svT: texture_depth_2d_array;
@group(0) @binding(4) var cmp: sampler_comparison;
#include "fsq.wgsl"
const TAPS = 9;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy) * 2;
  let depth = textureLoad(gd, px, 0);
  if (depth <= 0.0) { return vec4f(1.0, 1.0, 16.0, 1.0); }
  let fpx = vec2f(px) + 0.5;
  let P = worldPos(fpx, depth);
  let N = octDec(textureLoad(g1, px, 0).xy);
  let z = F.par.x / depth;
  let n1 = ign(fc.xy, F.sun.w); let n2 = ign(fc.yx + 37.0, F.sun.w);
  // --- SSAO (two radii) ---
  let dims = vec2i(textureDimensions(gd)) - 1;
  var occ = 0.0;
  let rw = clamp(z * 0.035, 0.35, 2.2);            // world radius grows with distance
  let rpx = clamp(rw / (z * F.par.y), 3.0, 90.0);
  for (var k = 0; k < TAPS; k++) {
    let t = (f32(k) + n2) / f32(TAPS);
    let ang = (f32(k) * 2.39996 + n1 * 6.2831853);
    let o = vec2f(cos(ang), sin(ang)) * rpx * sqrt(t);
    let q = clamp(vec2i(fpx + o), vec2i(0), dims);
    let d = textureLoad(gd, q, 0);
    if (d <= 0.0) { continue; }
    let v = worldPos(vec2f(q) + 0.5, d) - P;
    let l2 = dot(v, v);
    occ += max(dot(v, N) - 0.02 * z * 0.05 - 0.015, 0.0) / (l2 + 0.0004 * z + 0.01) * smoothstep(rw * rw * 4.0, rw * rw, l2);
  }
  let ao = pow(clamp(1.0 - occ * (2.2 * rw / f32(TAPS)), 0.0, 1.0), 1.4);
  // --- sky visibility ---
  var e = 0.0; var ws = 0.0;
  for (var i = 0; i < 4; i++) {
    let w = max(dot(N, F.svd[i].xyz), 0.0) + 0.12;
    let q = (F.sv[i] * vec4f(P + N * 0.6, 1.0)).xyz;
    var v = 0.0;
    for (var k = 0; k < 3; k++) {
      let ang = (f32(k) * 2.39996 + (n1 + f32(i) * 0.25) * 6.2831853);
      let o = vec2f(cos(ang), sin(ang)) * F.svd[i].w * sqrt((f32(k) + n2) / 3.0);
      v += textureSampleCompareLevel(svT, cmp, q.xy + o, i, q.z - 0.0015);
    }
    if (any(q.xy < vec2f(0.0)) || any(q.xy > vec2f(1.0))) { v = 3.0; }
    e += w * v / 3.0; ws += w;
  }
  return vec4f(ao, e / ws, z / 4096.0, 1.0);
}
