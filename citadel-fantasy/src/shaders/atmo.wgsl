// Sky, clouds, aerial perspective and light shafts composited over the lit scene.
#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var lit: texture_2d<f32>;
@group(0) @binding(2) var gd: texture_depth_2d;
@group(0) @binding(3) var volT: texture_2d<f32>;
@group(0) @binding(4) var pano: texture_2d<f32>;
@group(0) @binding(5) var lin: sampler;
#include "fsq.wgsl"
#include "fog.wgsl"
fn sky(dir: vec3f) -> vec3f {
  let sun = F.sun.xyz;
  var c = skyCol(dir, sun);
  let mu = dot(dir, sun);
  c += SUNCOL * 40.0 * smoothstep(0.99985, 0.99996, mu);
  // clouds
  let az = atan2(dir.z, dir.x) + F.fwd.w;
  let el = asin(clamp(dir.y, -1.0, 1.0));
  let uv = vec2f(az / 6.2831853, 1.0 - (el + 0.03) / 1.02);
  if (uv.y > 0.0 && uv.y < 1.0) {
    // four-tap tent: removes the bake's single-texel grain, the detail noise below restores crisp edges
    let ts = vec2f(0.7 / 4096.0, 0.7 / 768.0);
    var cl = 0.25 * (textureSampleLevel(pano, lin, uv + ts, 0.0) + textureSampleLevel(pano, lin, uv - ts, 0.0) + textureSampleLevel(pano, lin, uv + vec2f(ts.x, -ts.y), 0.0) + textureSampleLevel(pano, lin, uv + vec2f(-ts.x, ts.y), 0.0));
    // re-sharpen cloud edges with view-direction detail noise
    let rd = vec3f(cos(el) * cos(az), sin(el), cos(el) * sin(az));
    let n = fbm3(rd * 55.0, 4) - 0.47;
    let edge = 4.0 * cl.a * (1.0 - cl.a);
    let T2 = clamp(cl.a + n * edge * 0.9, 0.0, 1.0);
    let k = (1.0 - T2) / max(1.0 - cl.a, 1e-3);
    c = c * T2 + cl.rgb * k;
  }
  return c;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let depth = textureLoad(gd, px, 0);
  let dir = viewRay(fc.xy);
  // depth-aware upsample of the half-res volumetrics
  let hp = fc.xy * 0.5 - 0.5; let hb = floor(hp);
  let hmax = vec2i(textureDimensions(volT)) - 1;
  let dims = vec2i(textureDimensions(gd)) - 1;
  var v = vec4f(0.0); var wsum = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let q = clamp(vec2i(hb) + o, vec2i(0), hmax);
    let dq = textureLoad(gd, min(q * 2, dims), 0);
    let hf = hp - hb;
    let bw = mix(1.0 - hf.x, hf.x, f32(o.x)) * mix(1.0 - hf.y, hf.y, f32(o.y));
    let w = (bw + 0.02) / (0.0005 + abs(dq - depth) / max(depth, 1e-6));
    v += textureLoad(volT, q, 0) * w; wsum += w;
  }
  v /= wsum;
  let mu = dot(dir, F.sun.xyz);
  let fogS = SUNCOL * fogPhase(mu) + FOG_AMB;
  var col: vec3f;
  var dist = 1e6;
  if (depth > 0.0) { dist = F.par.x / depth / dot(dir, F.fwd.xyz); col = textureLoad(lit, px, 0).rgb; }
  else { col = sky(dir); }
  col = col * v.a + v.rgb;
  if (dist > VOL_DIST) {
    // the sky keeps its deep blue: only a fraction of the haze is applied beyond the terrain
    let T2 = exp(-fogOD(F.cam.xyz + dir * VOL_DIST, dir, min(dist, 60000.0) - VOL_DIST) * select(1.0, 0.45, depth <= 0.0));
    col = (col - v.rgb) * T2 + v.rgb + v.a * (1.0 - T2) * fogS;
  }
  return vec4f(col, 1.0);
}
