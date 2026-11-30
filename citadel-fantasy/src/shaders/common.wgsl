struct Frame {
  vp: mat4x4f,      // jittered view-projection
  ivp: mat4x4f,
  vpNJ: mat4x4f,    // unjittered
  pvpNJ: mat4x4f,   // previous frame, unjittered
  cam: vec4f,       // xyz, time
  sun: vec4f,       // direction to sun, frame index
  res: vec4f,       // w, h, 1/w, 1/h
  jit: vec4f,       // jitter in ndc (xy), previous (zw)
  par: vec4f,       // near, radians per pixel, exposure, debug mode
  fwd: vec4f,       // camera forward, cloud rotation
  rx: vec4f,        // camera right * tan(fovx/2)
  ry: vec4f,        // camera up * tan(fovy/2)
  sm: array<mat4x4f, 4>,  // world -> shadow uv/depth (cascade 0..2, static)
  smi: array<vec4f, 4>,   // world size of one texel, 1/resolution, 0, 0
  sv: array<mat4x4f, 4>,  // world -> sky-visibility uv/depth
  svd: array<vec4f, 4>,   // sky-visibility directions
}
const PI = 3.14159265;
const SUNCOL = vec3f(1.0, 0.80, 0.58) * 7.0;

fn hash11(p: f32) -> f32 { var x = fract(p * 0.1031); x *= x + 33.33; x *= x + x; return fract(x); }
fn hash21(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn hash31(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn hash33(p: vec3f) -> vec3f { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn ign(p: vec2f, f: f32) -> f32 { let q = p + 5.588238 * f; return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715)))); }

// value noise, returns value in [0,1]
fn vnoise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3f(1, 0, 0)), u.x), mix(hash31(i + vec3f(0, 1, 0)), hash31(i + vec3f(1, 1, 0)), u.x), u.y),
             mix(mix(hash31(i + vec3f(0, 0, 1)), hash31(i + vec3f(1, 0, 1)), u.x), mix(hash31(i + vec3f(0, 1, 1)), hash31(i + vec3f(1, 1, 1)), u.x), u.y), u.z);
}
// value noise with analytic gradient: x = value [0,1], yzw = d/dp
fn noised(p: vec3f) -> vec4f {
  let i = floor(p); let w = fract(p);
  let u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  let du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  let a = hash31(i); let b = hash31(i + vec3f(1, 0, 0)); let c = hash31(i + vec3f(0, 1, 0)); let d = hash31(i + vec3f(1, 1, 0));
  let e = hash31(i + vec3f(0, 0, 1)); let f = hash31(i + vec3f(1, 0, 1)); let g = hash31(i + vec3f(0, 1, 1)); let h = hash31(i + vec3f(1, 1, 1));
  let k0 = a; let k1 = b - a; let k2 = c - a; let k3 = e - a; let k4 = a - b - c + d; let k5 = a - c - e + g; let k6 = a - b - e + f; let k7 = -a + b + c - d + e - f - g + h;
  return vec4f(k0 + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3f(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
fn fbm3(p0: vec3f, oct: i32) -> f32 {
  var p = p0; var s = 0.0; var a = 0.5;
  for (var i = 0; i < oct; i++) { s += a * vnoise(p); p = p * 2.03 + vec3f(17.1, 3.7, 9.2); a *= 0.5; }
  return s;
}
fn octEnc(n: vec3f) -> vec2f {
  let m = n / (abs(n.x) + abs(n.y) + abs(n.z));
  let s = vec2f(select(-1.0, 1.0, m.x >= 0.0), select(-1.0, 1.0, m.y >= 0.0));
  return select((1.0 - abs(m.yx)) * s, m.xy, m.z >= 0.0);
}
fn octDec(e: vec2f) -> vec3f {
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}
// Analytic sky radiance (no sun disc, no clouds).
fn skyCol(d: vec3f, sun: vec3f) -> vec3f {
  let y = max(d.y, 0.0);
  let zen = vec3f(0.035, 0.115, 0.42);
  let hor = vec3f(0.42, 0.60, 0.86);
  var c = mix(hor, zen, 1.0 - pow(1.0 - y, 3.2));
  let mu = max(dot(d, sun), 0.0);
  c += vec3f(1.0, 0.72, 0.45) * (0.22 * pow(mu, 6.0) + 0.9 * pow(mu, 80.0)) * (0.35 + 0.65 * (1.0 - y));
  let below = clamp(-d.y * 6.0, 0.0, 1.0);
  return mix(c, vec3f(0.34, 0.44, 0.56), below) * 2.6;
}
