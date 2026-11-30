#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var lin: sampler;
#include "fsq.wgsl"
fn aces(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let dims = vec2i(textureDimensions(src)) - 1;
  let c = textureLoad(src, px, 0).rgb;
  // contrast-adaptive sharpen (in a compressed range)
  let n = textureLoad(src, clamp(px + vec2i(0, -1), vec2i(0), dims), 0).rgb;
  let s = textureLoad(src, clamp(px + vec2i(0, 1), vec2i(0), dims), 0).rgb;
  let e = textureLoad(src, clamp(px + vec2i(1, 0), vec2i(0), dims), 0).rgb;
  let w = textureLoad(src, clamp(px + vec2i(-1, 0), vec2i(0), dims), 0).rgb;
  let lc = lum(c); let ln = lum(n); let ls = lum(s); let le = lum(e); let lw = lum(w);
  let mn = min(lc, min(min(ln, ls), min(le, lw))); let mx = max(lc, max(max(ln, ls), max(le, lw)));
  let amp = sqrt(clamp(mn / max(mx, 1e-4), 0.0, 1.0));
  let k = -amp * 0.16;
  var col = max((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), vec3f(0.0));
  col += textureSampleLevel(bloom, lin, fc.xy * F.res.zw, 0.0).rgb * 0.085;
  col *= F.par.z;
  // filmic curve + a touch of saturation
  col = aces(col * 1.02);
  let l = lum(col);
  col = mix(vec3f(l), col, 1.10);
  // vignette
  let uv = fc.xy * F.res.zw - 0.5;
  col *= 1.0 - dot(uv, uv) * 0.22;
  col = pow(clamp(col, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
  // dither
  col += (hash21(fc.xy + fract(F.sun.w * 0.618) * 100.0) - 0.5) / 255.0;
  return vec4f(col, 1.0);
}
