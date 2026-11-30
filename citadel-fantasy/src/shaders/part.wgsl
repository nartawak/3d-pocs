// Soft particles: waterfall mist (first F.ry.w instances) and dust motes drifting around the camera.
#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var sdepth: texture_depth_2d;
@group(0) @binding(2) var smC: texture_depth_2d_array;
@group(0) @binding(3) var smS: texture_depth_2d;
@group(0) @binding(4) var cmp: sampler_comparison;
#include "shadow.wgsl"
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec4f, @location(2) soft: f32 }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let cs = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(1, 1), vec2f(0, 0), vec2f(1, 1), vec2f(0, 1));
  let c = cs[vi];
  let h = hash33(vec3f(f32(ii) * 0.731 + 1.0, f32(ii) * 1.37 + 7.0, f32(ii) * 0.213 + 3.0));
  let h2 = hash33(h * 91.7 + 2.0);
  let t = F.cam.w;
  var P: vec3f; var size: f32; var col: vec4f; var soft = 0.0;
  if (f32(ii) < F.ry.w) {
    let T = 7.0 + h.x * 6.0;
    let life = fract(t / T + h.y);
    // two thirds of the puffs boil at the foot of the falls, the rest drift up and downstream
    let low = step(h2.z, 0.66);
    P = vec3f((h.z - 0.5) * 36.0, 0.5 + life * mix(6.0 + h2.x * 30.0, 3.0 + h2.x * 8.0, low) * (0.25 + h2.y), -427.0 + h2.z * 8.0 + life * mix(8.0 + 34.0 * h.x, 4.0 + 8.0 * h.x, low));
    P.x += sin(t * 0.3 + h.x * 20.0) * 3.0 * life;
    size = mix(8.0, 20.0, life) * (0.6 + 0.6 * h2.y);
    let sh = sunShadow(P, F.sun.xyz, 0.5, 2);
    let lightC = SUNCOL * (0.03 + 0.4 * sh) + vec3f(0.42, 0.55, 0.8) * 0.75;
    col = vec4f(lightC * 0.85, sin(life * 3.14159) * mix(0.07, 0.16, low));
    soft = 4.0;
  } else {
    // motes: a cloud that wraps around the camera
    let B = 26.0;
    let cell = h * B + vec3f(sin(t * 0.13 + h2.x * 6.0), sin(t * 0.09 + h2.y * 6.0) * 0.6 - t * 0.02, cos(t * 0.11 + h2.z * 6.0)) * 0.9;
    let rel = (fract((cell - F.cam.xyz) / B + 0.5) - 0.5) * B;
    P = F.cam.xyz + rel;
    let d = length(rel);
    size = 0.012 + 0.02 * h2.x;
    size = max(size, d * F.par.y * 1.6);
    let sh = sunShadow(P, F.sun.xyz, 0.5, 1);
    let mu = dot(normalize(rel), F.sun.xyz);
    let ph = 0.25 + 1.6 * pow(max(mu, 0.0), 4.0);
    let fade = smoothstep(0.5, 1.5, d) * smoothstep(B * 0.5, B * 0.3, d);
    col = vec4f(SUNCOL * vec3f(1.0, 0.95, 0.85) * sh * ph * 0.04 * fade * (0.4 + 0.6 * h2.y), 0.0);
    soft = 0.05;
  }
  let r = normalize(F.rx.xyz); let u = normalize(F.ry.xyz);
  let wp = P + (r * (c.x - 0.5) + u * (c.y - 0.5)) * size;
  var o: VO;
  o.pos = F.vp * vec4f(wp, 1.0); o.uv = c * 2.0 - 1.0; o.col = col; o.soft = soft;
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let r2 = dot(i.uv, i.uv);
  if (r2 > 1.0) { discard; }
  var a = (1.0 - r2); a *= a;
  if (i.col.a > 0.0) { a *= 0.35 + 0.9 * vnoise(vec3f(i.uv * 2.3 + i.col.rg * 9.0, F.cam.w * 0.15)); }
  let zs = F.par.x / max(textureLoad(sdepth, vec2i(i.pos.xy), 0), 1e-7);
  let zp = F.par.x / i.pos.z;
  a *= clamp((zs - zp) / i.soft, 0.0, 1.0) * clamp((zp - 0.4) / 1.5, 0.0, 1.0);
  if (i.col.a > 0.0) { return vec4f(i.col.rgb * i.col.a * a, i.col.a * a); }
  return vec4f(i.col.rgb * a, 0.0);
}
