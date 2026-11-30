#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var cur: texture_2d<f32>;
@group(0) @binding(2) var hist: texture_2d<f32>;
@group(0) @binding(3) var gd: texture_depth_2d;
@group(0) @binding(4) var lin: sampler;
#include "fsq.wgsl"
fn tm(c: vec3f) -> vec3f { return c / (1.0 + max(c.r, max(c.g, c.b))); }
fn itm(c: vec3f) -> vec3f { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-4); }
fn histCR(uv: vec2f) -> vec3f {
  // 5-tap Catmull-Rom
  let sp = uv * F.res.xy; let tc = floor(sp - 0.5) + 0.5; let f = sp - tc;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let o12 = w2 / w12;
  let t0 = (tc - 1.0) * F.res.zw; let t3 = (tc + 2.0) * F.res.zw; let t12 = (tc + o12) * F.res.zw;
  var r = vec4f(0.0);
  r += vec4f(textureSampleLevel(hist, lin, vec2f(t12.x, t0.y), 0.0).rgb, 1.0) * (w12.x * w0.y);
  r += vec4f(textureSampleLevel(hist, lin, vec2f(t0.x, t12.y), 0.0).rgb, 1.0) * (w0.x * w12.y);
  r += vec4f(textureSampleLevel(hist, lin, vec2f(t12.x, t12.y), 0.0).rgb, 1.0) * (w12.x * w12.y);
  r += vec4f(textureSampleLevel(hist, lin, vec2f(t3.x, t12.y), 0.0).rgb, 1.0) * (w3.x * w12.y);
  r += vec4f(textureSampleLevel(hist, lin, vec2f(t12.x, t3.y), 0.0).rgb, 1.0) * (w12.x * w3.y);
  return max(r.rgb / r.a, vec3f(0.0));
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let dims = vec2i(textureDimensions(cur)) - 1;
  // closest depth in a 3x3 cross for reprojection
  var dmax = 0.0; var dpx = px;
  var m1 = vec3f(0.0); var m2 = vec3f(0.0);
  var c0 = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = clamp(px + vec2i(x, y), vec2i(0), dims);
    let c = tm(textureLoad(cur, q, 0).rgb);
    m1 += c; m2 += c * c;
    if (x == 0 && y == 0) { c0 = c; }
    let d = textureLoad(gd, q, 0);
    if (d > dmax) { dmax = d; dpx = q; }
  } }
  m1 /= 9.0; m2 /= 9.0;
  let sig = sqrt(max(m2 - m1 * m1, vec3f(0.0)));
  var P: vec3f;
  if (dmax > 0.0) { P = worldPos(vec2f(dpx) + 0.5, dmax); } else { P = F.cam.xyz + viewRay(fc.xy) * 1e5; }
  let pc = F.pvpNJ * vec4f(P, 1.0);
  let pndc = pc.xy / pc.w;
  // motion of this pixel centre (unjittered current position vs previous)
  let cc = F.vpNJ * vec4f(P, 1.0);
  let vel = (pndc - cc.xy / cc.w) * vec2f(0.5, -0.5);
  let uvp = fc.xy * F.res.zw + vel;
  var alpha = 0.085;
  if (pc.w <= 0.0 || any(uvp < vec2f(0.0)) || any(uvp > vec2f(1.0)) || F.jit.z > 0.5) { return vec4f(itm(c0), 1.0); }
  var h = tm(histCR(uvp));
  let g = 1.15;
  let lo = m1 - sig * g; let hi = m1 + sig * g;
  let hc = clamp(h, min(lo, c0), max(hi, c0));
  h = hc;
  let speed = length(vel * F.res.xy);
  alpha = mix(alpha, 0.16, clamp(speed * 0.08, 0.0, 1.0));
  return vec4f(itm(mix(h, c0, alpha)), 1.0);
}
