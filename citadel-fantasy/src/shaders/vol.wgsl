// Half resolution volumetric light: sun shafts through the shadow maps, sky light through the zenith visibility map.
#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var gd: texture_depth_2d;
@group(0) @binding(2) var smC: texture_depth_2d_array;
@group(0) @binding(3) var smS: texture_depth_2d;
@group(0) @binding(4) var svT: texture_depth_2d_array;
@group(0) @binding(5) var cmp: sampler_comparison;
#include "fsq.wgsl"
#include "fog.wgsl"
const STEPS = 26;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy) * 2;
  let depth = textureLoad(gd, px, 0);
  let fpx = vec2f(px) + 0.5;
  let dir = viewRay(fpx);
  var dmax = VOL_DIST;
  if (depth > 0.0) { dmax = min(dmax, F.par.x / depth / dot(dir, F.fwd.xyz)); }
  let mu = dot(dir, F.sun.xyz);
  let ph = fogPhase(mu);
  let jit = ign(fc.xy, F.sun.w);
  var L = vec3f(0.0); var T = 1.0;
  var t0 = 0.0;
  for (var i = 0; i < STEPS; i++) {
    let t1 = dmax * pow((f32(i) + 1.0) / f32(STEPS), 1.7);
    let dt = t1 - t0;
    let P = F.cam.xyz + dir * (t0 + dt * jit);
    t0 = t1;
    let s = fogDens(P);
    var sh = 1.0;
    let q2 = (F.sm[2] * vec4f(P, 1.0)).xyz;
    if (all(q2.xy > vec2f(0.01)) && all(q2.xy < vec2f(0.99))) { sh = textureSampleCompareLevel(smC, cmp, q2.xy, 2, q2.z); }
    else { let q3 = (F.sm[3] * vec4f(P, 1.0)).xyz; sh = textureSampleCompareLevel(smS, cmp, q3.xy, q3.z); }
    let qz = (F.sv[0] * vec4f(P, 1.0)).xyz;
    var sv = textureSampleCompareLevel(svT, cmp, qz.xy, 0, qz.z);
    if (any(qz.xy < vec2f(0.0)) || any(qz.xy > vec2f(1.0))) { sv = 1.0; }
    let S = SUNCOL * ph * sh + FOG_AMB * (0.25 + 0.75 * sv);
    let e = exp(-s * dt);
    L += T * (1.0 - e) * S;
    T *= e;
  }
  return vec4f(L, T);
}
