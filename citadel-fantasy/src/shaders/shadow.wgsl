// Sun shadow lookup: 3 camera cascades + one static map covering the whole world.
const VOGEL = array<vec2f, 6>(vec2f(0.29, 0.0), vec2f(-0.37, 0.34), vec2f(0.06, -0.64), vec2f(0.50, 0.57), vec2f(-0.86, -0.07), vec2f(0.64, -0.69));
fn sunShadow(P: vec3f, N: vec3f, noise: f32, taps: i32) -> f32 {
  var c = 3; var q = vec3f(0.0);
  let nl = clamp(1.0 - dot(N, F.sun.xyz), 0.2, 1.0);
  for (var k = 0; k < 3; k++) {
    let t = (F.sm[k] * vec4f(P + N * (F.smi[k].x * 2.0 * nl), 1.0)).xyz;
    let e = min(min(t.x, t.y), min(1.0 - t.x, 1.0 - t.y));
    if (e > 0.01 + 0.07 * noise && t.z > 0.0 && t.z < 1.0) { c = k; q = t; break; }
  }
  if (c == 3) {
    q = (F.sm[3] * vec4f(P + N * (F.smi[3].x * 2.0 * nl), 1.0)).xyz;
    if (any(q.xy < vec2f(0.002)) || any(q.xy > vec2f(0.998)) || q.z > 1.0) { return 1.0; }
  }
  let ca = cos(noise * 6.2831853); let sa = sin(noise * 6.2831853);
  let rad = F.smi[c].y * select(1.5, 1.2, c == 3);
  let zref = q.z - F.smi[c].z;
  var s = 0.0;
  for (var k = 0; k < taps; k++) {
    let o = VOGEL[k]; let uv = q.xy + vec2f(o.x * ca - o.y * sa, o.x * sa + o.y * ca) * rad;
    if (c == 3) { s += textureSampleCompareLevel(smS, cmp, uv, zref); }
    else { s += textureSampleCompareLevel(smC, cmp, uv, c, zref); }
  }
  return s / f32(taps);
}
