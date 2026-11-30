struct View {
  vp: mat4x4f,
  planes: array<vec4f, 6>,
  lodCam: vec4f,
  par: vec4f,      // time, mode (0 main, 1 shadow), texel world size, frame
}
struct Inst { m0: vec4f, m1: vec4f, m2: vec4f, bs: vec4f, tint: u32, mesh: u32, lodScale: f32, anim: f32 }
struct MeshI { d: vec4f, b0: u32, n: u32, mask: u32, pad: u32 }
struct Ind { indexCount: u32, instanceCount: atomic<u32>, firstIndex: u32, baseVertex: u32, firstInstance: u32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> insts: array<Inst>;
@group(0) @binding(2) var<storage, read> meshes: array<MeshI>;
@group(0) @binding(3) var<storage, read> boff: array<u32>;
@group(0) @binding(4) var<storage, read_write> vis: array<u32>;
@group(0) @binding(5) var<storage, read_write> ind: array<Ind>;

fn push(M: MeshI, lod: u32, e: u32) {
  if ((M.mask & (1u << lod)) == 0u) { return; }
  let b = M.b0 + lod;
  let s = atomicAdd(&ind[b].instanceCount, 1u);
  vis[boff[b] + s] = e;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= arrayLength(&insts)) { return; }
  let I = insts[i];
  let c = I.bs.xyz; let r = I.bs.w;
  for (var p = 0; p < 6; p++) { if (dot(view.planes[p].xyz, c) + view.planes[p].w < -r) { return; } }
  let M = meshes[I.mesh];
  let shadow = view.par.y > 0.5;
  if (shadow && r < view.par.z * 1.5) { return; }
  var dn = max(distance(c, view.lodCam.xyz) - r, 0.0) * view.lodCam.w / I.lodScale;
  if (view.par.y > 1.5) { dn = view.lodCam.w / I.lodScale; }
  var l = M.n;
  for (var k = 0u; k < M.n; k++) { if (dn < M.d[k]) { l = k; break; } }
  if (l >= M.n) { return; }
  if (shadow) { push(M, l, i); return; }
  let t = (dn - M.d[l] * 0.9) / (M.d[l] * 0.1);
  if (t > 0.0) {
    let q = u32(clamp(t, 0.0, 1.0) * 126.0) + 1u;
    push(M, l, i | (q << 24u));
    if (l + 1u < M.n) { push(M, l + 1u, i | ((q | 128u) << 24u)); }
  } else { push(M, l, i); }
}
