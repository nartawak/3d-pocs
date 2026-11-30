fn worldPos(px: vec2f, depth: f32) -> vec3f {
  let ndc = vec2f(px.x * F.res.z * 2.0 - 1.0, 1.0 - px.y * F.res.w * 2.0) - F.jit.xy;
  return F.cam.xyz + (F.fwd.xyz + F.rx.xyz * ndc.x + F.ry.xyz * ndc.y) * (F.par.x / depth);
}
fn viewRay(px: vec2f) -> vec3f {
  let ndc = vec2f(px.x * F.res.z * 2.0 - 1.0, 1.0 - px.y * F.res.w * 2.0) - F.jit.xy;
  return normalize(F.fwd.xyz + F.rx.xyz * ndc.x + F.ry.xyz * ndc.y);
}
