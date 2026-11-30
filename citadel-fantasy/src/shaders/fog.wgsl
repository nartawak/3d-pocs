// Height fog shared by the volumetric march and the analytic far segment.
const FOG_B = 0.00095;
const FOG_H = 320.0;
const VOL_DIST = 520.0;
fn fogDens(p: vec3f) -> f32 {
  var d = FOG_B * exp(-max(p.y, -20.0) / FOG_H);
  // waterfall mist
  let q = (p - vec3f(4.0, 14.0, -418.0)) / vec3f(46.0, 30.0, 40.0);
  d += 0.0032 * exp(-dot(q, q) * 1.6);
  return d;
}
fn fogOD(o: vec3f, d: vec3f, t: f32) -> f32 {
  let k = d.y / FOG_H;
  let e0 = exp(-max(o.y, -20.0) / FOG_H);
  let x = k * t;
  var integ = t;
  if (abs(x) > 1e-3) { integ = (1.0 - exp(-x)) / k; }
  return FOG_B * e0 * integ;
}
fn fogPhase(mu: f32) -> f32 { return 0.15 + 0.6 * pow(max(mu, 0.0), 6.0) + 0.05 * max(-mu, 0.0); }
const FOG_AMB = vec3f(0.33, 0.47, 0.76) * 1.0;
