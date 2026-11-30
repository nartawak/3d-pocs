#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
#include "fsq.wgsl"
// --- bloom: dual-filter down / up ---
@fragment fn fsDown(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ts = 1.0 / vec2f(textureDimensions(src));
  let uv = fc.xy * 2.0 * ts;
  var c = textureSampleLevel(src, lin, uv, 0.0).rgb * 4.0;
  c += textureSampleLevel(src, lin, uv + vec2f(-1.0, -1.0) * ts, 0.0).rgb;
  c += textureSampleLevel(src, lin, uv + vec2f(1.0, -1.0) * ts, 0.0).rgb;
  c += textureSampleLevel(src, lin, uv + vec2f(-1.0, 1.0) * ts, 0.0).rgb;
  c += textureSampleLevel(src, lin, uv + vec2f(1.0, 1.0) * ts, 0.0).rgb;
  return vec4f(c / 8.0, 1.0);
}
@fragment fn fsDown0(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ts = 1.0 / vec2f(textureDimensions(src));
  let uv = fc.xy * 2.0 * ts;
  var c = vec3f(0.0); var w = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1)) - 0.5;
    var s = min(textureSampleLevel(src, lin, uv + o * ts, 0.0).rgb, vec3f(60.0));
    let l = max(s.r, max(s.g, s.b));
    s *= smoothstep(0.9, 3.5, l * F.par.z * 4.0) ;
    let k2 = 1.0 / (1.0 + l);
    c += s * k2; w += k2;
  }
  return vec4f(c / w, 1.0);
}
@fragment fn fsUp(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let ts = 1.0 / vec2f(textureDimensions(src));
  let uv = fc.xy * 0.5 * ts;
  var c = vec3f(0.0);
  c += textureSampleLevel(src, lin, uv + vec2f(-1.0, 0.0) * ts, 0.0).rgb;
  c += textureSampleLevel(src, lin, uv + vec2f(1.0, 0.0) * ts, 0.0).rgb;
  c += textureSampleLevel(src, lin, uv + vec2f(0.0, -1.0) * ts, 0.0).rgb;
  c += textureSampleLevel(src, lin, uv + vec2f(0.0, 1.0) * ts, 0.0).rgb;
  c += textureSampleLevel(src, lin, uv + vec2f(-0.5, -0.5) * ts, 0.0).rgb * 2.0;
  c += textureSampleLevel(src, lin, uv + vec2f(0.5, -0.5) * ts, 0.0).rgb * 2.0;
  c += textureSampleLevel(src, lin, uv + vec2f(-0.5, 0.5) * ts, 0.0).rgb * 2.0;
  c += textureSampleLevel(src, lin, uv + vec2f(0.5, 0.5) * ts, 0.0).rgb * 2.0;
  return vec4f(c / 12.0 * 0.62, 1.0);
}
