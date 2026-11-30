// River surface: refraction with depth absorption, screen-space reflections with sky fallback, sun glints, foam.
#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var sceneT: texture_2d<f32>;
@group(0) @binding(2) var sdepth: texture_depth_2d;
@group(0) @binding(3) var pano: texture_2d<f32>;
@group(0) @binding(4) var lin: sampler;
@group(0) @binding(5) var smC: texture_depth_2d_array;
@group(0) @binding(6) var smS: texture_depth_2d;
@group(0) @binding(7) var cmp: sampler_comparison;
#include "recon.wgsl"
#include "shadow.wgsl"
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) par: f32 }
@vertex fn vs(@location(0) v: vec4f) -> VO {
  var o: VO; o.pos = F.vp * vec4f(v.xyz, 1.0); o.wp = v.xyz; o.par = v.w; return o;
}
fn skyRefl(d: vec3f) -> vec3f {
  var c = skyCol(d, F.sun.xyz);
  let az = atan2(d.z, d.x) + F.fwd.w; let el = asin(clamp(d.y, -1.0, 1.0));
  let uv = vec2f(az / 6.2831853, 1.0 - (el + 0.03) / 1.02);
  if (uv.y > 0.0 && uv.y < 1.0) { let cl = textureSampleLevel(pano, lin, uv, 0.0); c = c * cl.a + cl.rgb; }
  return c;
}
fn proj(P: vec3f) -> vec3f {
  let c = F.vp * vec4f(P, 1.0);
  return vec3f(c.xy / c.w * vec2f(0.5, -0.5) + 0.5, c.w);
}
fn sceneZ(uv: vec2f) -> f32 {
  let d = textureLoad(sdepth, vec2i(uv * F.res.xy), 0);
  return F.par.x / max(d, 1e-7);
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let fc = i.pos;
  let uv = fc.xy * F.res.zw;
  let Vv = F.cam.xyz - i.wp; let dist = length(Vv); let V = Vv / dist;
  let t = F.cam.w;
  let flow = i.par;
  // ripples: band-limited gradient noise, slow on the lagoon, running on the upper river
  let fwp = dist * F.par.y / max(V.y, 0.06);
  var g = vec2f(0.0);
  var f = 0.35; var a = 0.5;
  let drift = vec2f(0.03, 0.22 + flow * 1.2) * t;
  for (var k = 0; k < 5; k++) {
    let fd = clamp(1.0 / (f * fwp * 2.5) - 0.4, 0.0, 1.0);
    if (fd <= 0.0) { break; }
    let nd = noised(vec3f((i.wp.xz + drift * (1.0 + f32(k) * 0.3)) * f, t * (0.25 + 0.1 * f32(k)) + f32(k) * 3.7));
    g += nd.yz * a * fd;
    f *= 2.13; a *= 0.6;
  }
  // more agitation near the waterfall
  let fd2 = distance(i.wp.xz, vec2f(4.0, -412.0));
  let agit = mix(1.0, 3.0, smoothstep(60.0, 8.0, fd2)) * (1.0 + flow * 0.5);
  let N = normalize(vec3f(-g.x * 0.22 * agit, 1.0, -g.y * 0.22 * agit));
  let noise = ign(fc.xy, F.sun.w);
  // --- refraction ---
  let zw = F.par.x / fc.z;
  var ruv = uv + N.xz * 0.035 * clamp(40.0 / dist, 0.05, 1.0);
  var zs = sceneZ(ruv);
  if (zs < zw) { ruv = uv; zs = sceneZ(uv); }
  let dpx = textureLoad(sdepth, vec2i(ruv * F.res.xy), 0);
  var depthW = 30.0; var path = 60.0;
  if (dpx > 0.0) { let Pb = worldPos(ruv * F.res.xy, dpx); depthW = max(i.wp.y - Pb.y, 0.0); path = distance(Pb, i.wp); }
  let sh = sunShadow(i.wp, vec3f(0.0, 1.0, 0.0), noise, 4);
  let bed = textureSampleLevel(sceneT, lin, ruv, 0.0).rgb;
  let tr = exp(-path * vec3f(0.42, 0.10, 0.085));
  let scat = vec3f(0.016, 0.12, 0.15) * (SUNCOL * (0.12 + 0.5 * sh) * F.sun.y + vec3f(0.3, 0.5, 0.75) * 1.6);
  var under = bed * tr + scat * (1.0 - tr);
  // --- reflection ---
  let R = reflect(-V, N);
  // fallback when nothing is found on screen: sky high up, shaded cliffs low down (we are inside a gorge)
  var refl = mix(vec3f(0.055, 0.05, 0.045) * (1.0 + 2.0 * F.sun.y), skyRefl(vec3f(R.x, max(R.y, 0.02), R.z)), smoothstep(0.1, 0.45, R.y));
  var hit = 0.0;
  var s = 0.7; var ps = 0.0;
  for (var k = 0; k < 30; k++) {
    let st = s * (1.0 + noise * 0.25);
    let q = proj(i.wp + R * st);
    if (q.z <= 0.0 || any(q.xy < vec2f(0.0)) || any(q.xy > vec2f(1.0))) { break; }
    let z = sceneZ(q.xy);
    if (q.z > z + 0.05) {
      // refine between the previous and current step
      var lo = ps; var hi = st; var qh = q;
      for (var b = 0; b < 5; b++) {
        let mid = (lo + hi) * 0.5; let qm = proj(i.wp + R * mid);
        if (qm.z > sceneZ(qm.xy) + 0.02) { hi = mid; qh = qm; } else { lo = mid; }
      }
      let zh = sceneZ(qh.xy);
      if (abs(qh.z - zh) < 0.12 * hi + 1.5) {
        let e = min(min(qh.x, qh.y), min(1.0 - qh.x, 1.0 - qh.y));
        hit = smoothstep(0.0, 0.14, e);
        refl = mix(refl, textureSampleLevel(sceneT, lin, qh.xy, 0.0).rgb, hit);
      }
      break;
    }
    ps = st; s *= 1.27;
  }
  let nv = max(dot(N, V), 0.0);
  let fr = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  var col = mix(under, refl, fr);
  // sun glint
  let H = normalize(V + F.sun.xyz);
  col += SUNCOL * sh * pow(max(dot(N, H), 0.0), 900.0) * 14.0;
  // foam: shoreline and under the falls
  let fn1 = vnoise(vec3f(i.wp.xz * 1.6 + drift * 0.6, t * 0.4)); let fn2 = vnoise(vec3f(i.wp.xz * 5.0 - drift, t * 0.9));
  var foam = smoothstep(0.35, 0.0, depthW) * smoothstep(0.35, 0.75, fn1 * 0.6 + fn2 * 0.6) * 0.7;
  let fn3 = vnoise(vec3f(i.wp.xz * 0.35 + drift * 0.3, t * 0.25));
  foam += smoothstep(36.0, 4.0, fd2) * smoothstep(0.35, 0.8, fn3 * 0.7 + fn1 * 0.25 + smoothstep(24.0, 4.0, fd2) * 0.75) * (1.0 - flow);
  foam += flow * smoothstep(0.78, 0.98, fn1 * 0.5 + fn2 * 0.6) * 0.35;
  foam = clamp(foam, 0.0, 1.0);
  let foamC = vec3f(0.9, 0.93, 0.95) * (SUNCOL * sh * 0.75 * F.sun.y + vec3f(0.5, 0.65, 0.95));
  col = mix(col, foamC, foam);
  return vec4f(col, 1.0);
}
