#include "common.wgsl"
struct View {
  vp: mat4x4f,
  planes: array<vec4f, 6>,
  lodCam: vec4f,   // xyz = LOD reference camera, w = distance multiplier
  par: vec4f,      // time, mode (0 main, 1 shadow), texel world size, frame
}
struct Inst { m0: vec4f, m1: vec4f, m2: vec4f, bs: vec4f, tint: u32, mesh: u32, lodScale: f32, anim: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> insts: array<Inst>;
@group(0) @binding(2) var<storage, read> vis: array<u32>;
@group(1) @binding(0) var<uniform> draw: vec4u;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) n: vec3f,
  @location(1) col: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) mf: vec2u,  // material, fade code
  @location(4) ao: f32,
}
fn rotY(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }

@vertex fn vs(@location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) col: vec4f, @location(3) aux: vec4f, @builtin(instance_index) ii: u32) -> VOut {
  let e = vis[draw.x + ii];
  let I = insts[e & 0xffffffu];
  var lp = vec4f(pos, 1.0);
  var ln = nrm.xyz;
  let time = view.par.x;
  let at = u32(I.anim); let ph = fract(I.anim) * 6.2831853;
  var wp: vec3f;
  var wn: vec3f;
  if (at == 3u) {
    // birds: circle around the instance centre, flap wings
    let R = I.bs.w * (0.45 + 0.5 * fract(ph * 7.31));
    let a = time * (0.11 + 0.07 * fract(ph * 3.7)) * select(-1.0, 1.0, fract(ph * 1.7) > 0.3) + ph;
    let flap = sin(time * (7.0 + 3.0 * fract(ph * 5.1)) + ph * 9.0);
    var q = pos * I.m0.x;
    q.y += aux.z * abs(q.x) * flap * 0.9;
    q = rotY(q, -a - 1.5708 * select(-1.0, 1.0, fract(ph * 1.7) > 0.3) + 1.5708);
    let c = I.bs.xyz + vec3f(cos(a) * R, sin(a * 2.3 + ph) * I.bs.w * 0.12 + (fract(ph * 2.9) - 0.5) * I.bs.w * 0.5, sin(a) * R);
    wp = c + q; wn = vec3f(0.0, 1.0, 0.0);
  } else {
    wp = vec3f(dot(I.m0, lp), dot(I.m1, lp), dot(I.m2, lp));
    let r0 = I.m0.xyz; let r1 = I.m1.xyz; let r2 = I.m2.xyz;
    wn = normalize(vec3f(dot(cross(r1, r2), ln), dot(cross(r2, r0), ln), dot(cross(r0, r1), ln)) * sign(dot(r0, cross(r1, r2))));
    if (at == 1u) {
      // foliage wind: slow sway of the whole plant + leaf flutter
      let w = aux.z;
      let g = sin(time * 0.9 + ph + wp.x * 0.05 + wp.z * 0.07) * 0.5 + sin(time * 0.37 + ph * 2.0) * 0.5;
      let fl = vec3f(sin(time * 3.1 + wp.y * 2.3 + ph), sin(time * 2.7 + wp.x * 2.9), sin(time * 3.7 + wp.z * 2.1 + ph)) * 0.035;
      wp += w * (vec3f(0.11, 0.0, 0.07) * g * I.lodScale + fl * min(I.lodScale, 2.0));
    } else if (at == 2u) {
      // boats: drift, bob and roll around the instance centre
      let c = I.bs.xyz;
      var q = wp - c;
      let roll = sin(time * 0.9 + ph) * 0.04;
      q = vec3f(q.x * cos(roll) - q.y * sin(roll), q.x * sin(roll) + q.y * cos(roll), q.z);
      wp = c + q + vec3f(sin(time * 0.045 + ph) * 7.0, sin(time * 1.1 + ph) * 0.06, cos(time * 0.03 + ph * 1.3) * 9.0);
    }
  }
  var o: VOut;
  o.pos = view.vp * vec4f(wp, 1.0);
  o.n = wn;
  let t = vec3f(f32(I.tint & 255u), f32((I.tint >> 8u) & 255u), f32((I.tint >> 16u) & 255u)) / 127.5;
  o.col = col.rgb * t;
  o.uv = aux.xy;
  o.mf = vec2u(u32(col.a * 255.0 + 0.5), e >> 24u);
  o.ao = nrm.w;
  return o;
}

fn leafAlpha(mat: u32, uv: vec2f) -> bool {
  if (mat == 8u) {
    // a sprig: 3x3 jittered cells with one pointed leaf each
    let g = uv * 5.6 - 0.3; let c = floor(g);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let cc = c + vec2f(f32(i), f32(j));
      if (cc.x < 0.0 || cc.y < 0.0 || cc.x > 4.0 || cc.y > 4.0) { continue; }
      let h = hash21(cc * 7.3 + 1.7); let h2 = hash21(cc * 3.1 + 9.2);
      let d = g - (cc + 0.5 + (vec2f(h, h2) - 0.5) * 0.5);
      let a = h * 6.2831853;
      let q = vec2f(d.x * cos(a) + d.y * sin(a), -d.x * sin(a) + d.y * cos(a));
      if (abs(q.y) < 0.3 * (1.0 - abs(q.x) / 0.66) * (0.6 + 0.4 * smoothstep(-0.66, 0.2, q.x))) { return true; }
    } }
    return false;
  }
  // grass tuft: a dozen tapered, leaning blades
  let x = uv.x * 12.0; let id = floor(x);
  let h = 0.45 + 0.55 * fract(sin(id * 12.9898) * 43758.5453);
  let bend = (fract(sin(id * 78.233) * 43758.5453) - 0.5) * 0.9 * uv.y * uv.y;
  return abs(fract(x) - 0.5 - bend) < 0.36 * (1.0 - uv.y / h) && uv.y < h;
}
struct GOut { @location(0) a: vec4f, @location(1) b: vec4f }

@fragment fn fs(i: VOut, @builtin(front_facing) ff: bool) -> GOut {
  let mat = i.mf.x; let f = i.mf.y;
  if (f != 0u) {
    let t = f32(f & 127u) / 127.0;
    let n = ign(floor(i.pos.xy), view.par.w);
    if ((f & 128u) != 0u) { if (n >= t) { discard; } } else { if (n < t) { discard; } }
  }
  var n = normalize(i.n);
  let leaf = mat == 8u || mat == 20u;
  if (leaf) { if (!leafAlpha(mat, i.uv)) { discard; } }
  if (mat == 22u) {
    // ragged edges and torn strands of the falling water
    let e = min(i.uv.x, 1.0 - i.uv.x);
    let w = vnoise(vec3f(i.uv.x * 46.0, i.uv.y * 5.0 - view.par.x * 1.4, 1.0)) + 0.5 * vnoise(vec3f(i.uv.x * 110.0, i.uv.y * 11.0 - view.par.x * 2.6, 5.0));
    if (e * 9.0 + w * 0.9 < 1.0 - 0.3 * i.uv.y) { discard; }
  }
  if (mat == 13u && ign(floor(i.pos.xy), view.par.w) < 0.42) { discard; }
  else if (!ff) { n = -n; }
  var o: GOut;
  o.a = vec4f(i.col, f32(mat) / 255.0);
  o.b = vec4f(octEnc(n), i.ao, i.uv.y);
  return o;
}
// shadow pass fragment (only for alpha-tested foliage)
@fragment fn fsShadow(i: VOut) {
  if ((i.mf.x == 8u || i.mf.x == 20u) && !leafAlpha(i.mf.x, i.uv)) { discard; }
}
