// Bakes the cumulus field into a panorama (rgb = in-scattered light, a = transmittance).
#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
const CB = 1300.0;
const CT = 6200.0;
fn cov2(p: vec2f) -> f32 {
  let q = vec3f(p * 0.00007, 0.37);
  let w = vnoise(q) * 0.55 + vnoise(q * 2.3 + 5.0) * 0.3 + vnoise(q * 5.1 + 9.0) * 0.15;
  var c = smoothstep(0.52, 0.72, w) * 0.8;
  // hero cumulus towers up the gorge, behind the arch
  let h1 = (p - vec2f(-900.0, -9000.0)) / vec2f(3300.0, 2900.0);
  let h1b = (p - vec2f(-4400.0, -9800.0)) / vec2f(2700.0, 2400.0);
  let h1c = (p - vec2f(2200.0, -10400.0)) / vec2f(2500.0, 2200.0);
  let h2 = (p - vec2f(7500.0, -13000.0)) / vec2f(4200.0, 3300.0);
  let h3 = (p - vec2f(-7000.0, -13500.0)) / vec2f(3600.0, 3000.0);
  let h4 = (p - vec2f(3600.0, -15500.0)) / vec2f(3000.0, 2600.0);
  let hero = max(exp(-pow(dot(h1, h1), 2.0)), max(0.86 * exp(-pow(dot(h1b, h1b), 2.0)), 0.74 * exp(-pow(dot(h1c, h1c), 2.0))));
  c = max(c, max(hero, max(0.78 * exp(-dot(h2, h2) * 1.4), max(0.8 * exp(-pow(dot(h3, h3), 2.0)), 0.9 * exp(-pow(dot(h4, h4), 2.0))))) * (0.8 + 0.4 * w));
  // keep the zenith over the citadel clear
  return c * smoothstep(2500.0, 6000.0, length(p));
}
fn billow(p0: vec3f, oct: i32) -> f32 {
  var p = p0; var s = 0.0; var a = 0.5;
  for (var i = 0; i < oct; i++) { s += a * abs(vnoise(p) * 2.0 - 1.0); p = p * 2.07 + vec3f(13.1, 5.7, 7.2); a *= 0.5; }
  return 1.0 - s * 1.9;
}
fn dens(p: vec3f, lod: i32) -> f32 {
  let h = (p.y - CB) / (CT - CB);
  if (h <= 0.0 || h >= 1.0) { return 0.0; }
  let c = cov2(p.xz);
  if (c < 0.05) { return 0.0; }
  let tw = vnoise(vec3f(p.xz * 0.00035, 4.0));
  let tower = mix(0.14, 0.62 + 0.38 * tw, c * c);
  let prof = smoothstep(0.0, 0.04, h) * (1.0 - smoothstep(tower * 0.78, tower, h));
  var d = c * prof;
  if (d < 0.02) { return 0.0; }
  // cauliflower lumps: billowy noise carves the shape, more aggressively toward the top
  let n = billow(p * 0.00058 + vec3f(0.0, 3.0, 0.0), lod);
  d = clamp((d * 1.55 - (1.0 - n) * (1.45 + 0.5 * h)) * 2.6, 0.0, 1.0);
  return d;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * F.res.zw;   // res = pano size here
  let az = uv.x * 6.2831853;
  let el = (1.0 - uv.y) * 1.02 - 0.03;
  let dir = vec3f(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  let sun = F.sun.xyz;
  if (dir.y < 0.004) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let o = vec3f(0.0, 120.0, 0.0);
  let t0 = (CB - o.y) / dir.y; let t1 = min((CT - o.y) / dir.y, 90000.0);
  if (t0 >= t1) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  const N = 160;
  let dt = (t1 - t0) / f32(N);
  let mu = dot(dir, sun);
  let phase = 0.78 + 0.7 * pow(max(mu, 0.0), 5.0) + 0.12 * max(-mu, 0.0);
  var L = vec3f(0.0); var T = 1.0; var tw = 0.0; var ws = 0.0;
  let jit = 0.25 + 0.5 * hash21(fc.xy * 1.37 + 3.1);
  for (var i = 0; i < N; i++) {
    let t = t0 + dt * (f32(i) + jit);
    let p = o + dir * t;
    let d = dens(p, 5);
    if (d <= 0.0) { continue; }
    let sig = d * 0.03;
    // light march toward the sun
    var od = 0.0; var ls = 90.0;
    var lp = p;
    for (var k = 0; k < 5; k++) { lp += sun * ls; od += dens(lp, 4) * 0.03 * ls; ls *= 1.6; }
    let h = (p.y - CB) / (CT - CB);
    let sunT = max(exp(-od), 0.52 * exp(-od * 0.12));
    let amb = mix(vec3f(0.26, 0.33, 0.52), vec3f(0.52, 0.66, 0.95), h) * 1.7 * (0.55 + 0.45 * exp(-od * 0.5));
    let S = SUNCOL * vec3f(1.0, 0.97, 0.92) * 0.98 * sunT * phase + amb;
    let e = exp(-sig * dt);
    L += T * (1.0 - e) * S;
    tw += T * (1.0 - e) * t; ws += T * (1.0 - e);
    T *= e;
    if (T < 0.003) { T = 0.0; break; }
  }
  // aerial perspective on the cloud itself
  if (ws > 0.0) {
    let tm = tw / ws;
    let f = exp(-tm / 42000.0);
    L = L * f + skyCol(vec3f(dir.x, 0.03, dir.z), sun) * (1.0 - f) * (1.0 - T);
  }
  return vec4f(L, T);
}
