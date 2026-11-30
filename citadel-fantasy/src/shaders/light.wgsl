// Deferred lighting. All surface detail (masonry, weathering, strata, tiles...) is synthesised here,
// once per pixel, from world position + geometric normal + material id, band-limited by the pixel footprint.
#include "common.wgsl"
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var g0: texture_2d<f32>;
@group(0) @binding(2) var g1: texture_2d<f32>;
@group(0) @binding(3) var gd: texture_depth_2d;
@group(0) @binding(4) var aoT: texture_2d<f32>;
@group(0) @binding(5) var smC: texture_depth_2d_array;
@group(0) @binding(6) var smS: texture_depth_2d;
@group(0) @binding(7) var cmp: sampler_comparison;
#include "fsq.wgsl"
#include "shadow.wgsl"

struct Surf { alb: vec3f, n: vec3f, rough: f32, spec: f32, trans: f32, occ: f32, metal: f32 }

fn bandFade(lambda: f32, fw: f32) -> f32 { return clamp(lambda / (fw * 2.5) - 0.4, 0.0, 1.0); }

// running-bond block pattern. uv in block units, fw = pixel footprint in block units, jw = joint half width.
// returns (joint mask, slope u, slope v, block hash)
fn brick(uvIn: vec2f, fw: vec2f, jw: vec2f, jit: f32) -> vec4f {
  var uv = uvIn;
  let row = floor(uv.y);
  uv.x += 0.5 * (row - 2.0 * floor(row * 0.5)) + hash11(row * 7.13 + 1.7) * jit;
  let id = vec2f(floor(uv.x), row);
  let s = fract(uv) - 0.5;
  let dj = 0.5 - abs(s);
  let wv = jw + fw;
  let m = 1.0 - smoothstep(vec2f(0.0), wv, dj);
  let k = jw / wv;
  let slope = m * (1.0 - m) * 4.0 * sign(s) * k;
  return vec4f(max(m.x * k.x, m.y * k.y), slope, hash21(id + 0.5));
}
// bump from a noise gradient
fn bumpN(n: vec3f, g: vec3f) -> vec3f { return normalize(n - (g - n * dot(g, n))); }

// stone family: 0 smooth marble, 1 ashlar, 2 rusticated, 3 paving, 4 cobbles
fn stone(P: vec3f, N: vec3f, base: vec3f, fw: f32, kind: i32, ao: f32) -> Surf {
  var s: Surf;
  var n = N; var alb = base; var occ = 1.0;
  let isFlat = abs(N.y) > 0.7;
  let ax = abs(N.x) > abs(N.z);
  let h = select(P.x, P.z, ax);
  let T = select(vec3f(1, 0, 0), vec3f(0, 0, 1), ax);
  var uv = vec2f(h, P.y); var Tu = T; var Tv = vec3f(0, 1, 0);
  if (isFlat) { uv = P.xz; Tu = vec3f(1, 0, 0); Tv = vec3f(0, 0, 1); }
  var bs = vec2f(1.35, 0.55); var jw = 0.006; var depth = 1.3; var jit = 0.4;
  if (kind == 2) { bs = vec2f(2.1, 0.92); jw = 0.035; depth = 2.2; }
  if (kind == 3) { bs = vec2f(1.2, 1.2); jw = 0.007; depth = 1.0; jit = 0.0; }
  if (kind == 4) { bs = vec2f(0.42, 0.3); jw = 0.02; depth = 1.6; jit = 0.5; }
  if (kind == 0) { bs = vec2f(4.0, 1.6); jw = 0.003; depth = 0.8; if (isFlat) { bs = vec2f(40.0, 40.0); } }
  let b = brick(uv / bs, vec2f(fw) / bs, vec2f(jw) / bs, jit);
  n = normalize(n + (Tu * b.y + Tv * b.z) * depth);
  let jm = b.x;
  // per-block tone
  let bh = b.w;
  alb *= 0.9 + 0.17 * bh;
  alb = mix(alb, alb * vec3f(1.04, 0.99, 0.93), fract(bh * 7.7));
  // large scale mottling + veins
  let m1 = vnoise(P * 0.21 + 3.1); let m2 = vnoise(P * 0.9 + 11.0);
  alb *= 0.86 + 0.2 * m1 + 0.1 * (m2 - 0.5);
  let vq = vec3f(P.x + P.y * 0.7, P.y * 0.3, P.z + P.y * 0.7) * vec3f(1.9, 1.0, 1.9);
  let vn = noised(vq + vnoise(P * 0.8) * 2.5);
  let vein = (1.0 - smoothstep(0.0, 0.03 + fw * 2.0, abs(vn.x - 0.5))) * smoothstep(0.35, 0.7, m2);
  alb *= 1.0 - 0.16 * vein * bandFade(0.3, fw);
  // rain streaks: thin vertical stains, stronger where occluded
  if (!isFlat) {
    let st = vnoise(vec3f(h * 2.6, P.y * 0.11, 0.0)) * vnoise(vec3f(h * 0.5, P.y * 0.05, 7.0));
    let streak = smoothstep(0.22, 0.62, st) * bandFade(0.38, fw);
    alb *= 1.0 - streak * (0.36 + 0.3 * (1.0 - ao));
    alb = mix(alb, alb * vec3f(0.80, 0.86, 0.72), smoothstep(0.5, 0.9, vnoise(P * 0.33 + 40.0)) * 0.35 * (1.2 - ao));
  }
  // joints: darker, dirt collects
  alb *= 1.0 - jm * 0.5;
  occ *= 1.0 - jm * 0.45;
  // grain, pitting and tool marks at close range
  let gf = bandFade(0.04, fw);
  if (gf > 0.0) {
    let g = noised(P * 37.0);
    n = bumpN(n, g.yzw * 0.045 * gf * select(1.0, 2.6, kind == 2 || kind == 4));
    alb *= 1.0 + (g.x - 0.5) * 0.12 * gf;
    let pf = bandFade(0.012, fw);
    if (pf > 0.0) {
      let pit = noised(P * 140.0);
      let pm = smoothstep(0.78, 0.9, pit.x) * pf * (0.4 + 0.6 * m2);
      alb *= 1.0 - 0.14 * pm; occ *= 1.0 - 0.12 * pm;
      n = bumpN(n, pit.yzw * 0.5 * pm);
      let tool = sin(dot(P, vec3f(170.0, 330.0, 170.0)) + m1 * 6.0) * 0.5 + 0.5;
      alb *= 1.0 - 0.035 * tool * pf * select(0.3, 1.0, kind == 1);
    }
  }
  // lichen and weathered crust, patchy, heavier on tops and ledges
  let li = smoothstep(0.62, 0.8, vnoise(P * 1.9 + 21.0) * 0.6 + vnoise(P * 7.0) * 0.4) * (0.25 + 0.75 * smoothstep(0.2, 0.9, N.y));
  alb = mix(alb, alb * vec3f(0.62, 0.6, 0.42), li * 0.5 * bandFade(0.14, fw));
  if (kind == 2 || kind == 4) {
    let g2 = noised(P * 6.0);
    n = bumpN(n, g2.yzw * 0.28 * bandFade(0.17, fw) * (1.0 - jm));
  }
  // grime in crevices
  let gr = smoothstep(0.95, 0.25, ao);
  alb = mix(alb, alb * vec3f(0.50, 0.44, 0.36), gr * 0.75);
  s.alb = alb; s.n = n; s.rough = select(0.42, 0.62, kind >= 2) + 0.2 * gr; s.spec = 0.04; s.trans = 0.0; s.occ = occ; s.metal = 0.0;
  return s;
}

fn rock(P: vec3f, N: vec3f, base: vec3f, fw: f32) -> Surf {
  var s: Surf;
  // warped bedding coordinate
  let w1 = vnoise(P * 0.035); let w2 = vnoise(P * 0.19 + 5.0);
  let ys = P.y + (w1 - 0.5) * 9.0 + (w2 - 0.5) * 1.3;
  // strata: beds of irregular thickness separated by dark recessed partings
  let bt = ys / 2.3;
  let bedv = bt + 0.25 * sin(bt * 2.1) + 0.08 * sin(bt * 5.3 + 1.0); let bi = floor(bedv); let bf = fract(bedv);
  let bh = hash11(bi * 3.31 + 0.7); let bh2 = hash11(bi * 7.77 + 2.1);
  let wall = smoothstep(0.85, 0.45, abs(N.y));
  let pw = 0.06 + 0.12 * bh2;
  let present = smoothstep(0.25, 0.6, vnoise(vec3f(P.x * 0.13, bi * 3.7, P.z * 0.13))) * (0.35 + 0.65 * bh2);
  let crack = (1.0 - smoothstep(0.0, pw + fw * 0.7, min(bf, 1.0 - bf) * 2.3)) * wall * present;
  let ck = clamp(0.25 / (0.25 + fw), 0.0, 1.0);
  var alb = base * mix(vec3f(0.60, 0.54, 0.45), vec3f(0.86, 0.79, 0.67), bh);
  alb *= 0.9 + 0.2 * noised(P * vec3f(0.31, 0.9, 0.31) + 2.0).x;
  alb = mix(alb, alb * vec3f(1.12, 0.96, 0.8), smoothstep(0.4, 0.75, vnoise(P * 0.09 + 12.0)));
  // bump: several octaves of gradient noise, stretched along the beds
  var g = vec3f(0.0); var hsum = 0.0;
  var f = 0.5; var a = 1.0;
  for (var i = 0; i < 7; i++) {
    let fd = bandFade(1.0 / f, fw);
    if (fd <= 0.0) { break; }
    let sc = vec3f(f, f * 1.7, f);
    let nd = noised(P * sc + f32(i) * 7.3);
    g += nd.yzw * sc * a * fd / f * 0.5;
    hsum += (nd.x - 0.5) * a * fd;
    f *= 2.6; a *= 0.66;
  }
  // blocky vertical joints
  let jv = vec3f(P.x + (w2 - 0.5) * 3.0, bi * 5.3, P.z + (w1 - 0.5) * 3.0) * vec3f(0.17, 1.0, 0.17);
  let jn = noised(jv);
  let joint = (1.0 - smoothstep(0.0, 0.02 + fw * 0.25, abs(jn.x - 0.5))) * wall * bandFade(0.6, fw) * smoothstep(0.35, 0.65, vnoise(P * 0.11 + 31.0));
  var n = bumpN(N, g);
  // every bed overhangs the one below: shaded underside, lit rounded lip
  let ledge = smoothstep(0.62, 1.0, bf) * wall * (0.3 + 0.7 * bh2) * ck;
  let lip = (1.0 - smoothstep(0.0, 0.22, bf)) * wall * ck;
  n = normalize(n + vec3f(0.0, (0.5 - bf) * crack * 2.4 * ck - ledge * 0.7 + lip * 0.45, 0.0) + vec3f(jn.y, 0.0, jn.w) * joint * 0.5 * sign(jn.x - 0.5));
  var occ = (1.0 - 0.6 * crack * ck - 0.12 * joint) * (1.0 - 0.42 * ledge);
  alb *= 1.0 + hsum * 0.22;
  occ *= clamp(0.9 + hsum * 0.8, 0.55, 1.08);
  alb *= mix(1.0, occ, 0.6);
  // dark water stains running down, pale lime wash below ledges
  let st = noised(vec3f(P.x * 0.3, P.y * 0.07, P.z * 0.3) + 9.0).x;
  alb *= 1.0 - 0.2 * smoothstep(0.5, 0.8, st) * wall;
  alb = mix(alb, vec3f(0.5, 0.48, 0.3), 0.16 * smoothstep(0.55, 0.85, noised(P * 0.5 + 60.0).x));
  var rough = 0.88;
  // ground cover on flat parts: sand near the water, scrubby grass elsewhere
  let up = N.y + (vnoise(P * 0.5) - 0.5) * 0.22 + hsum * 0.12;
  let cov = smoothstep(0.84, 0.94, up);
  if (cov > 0.0) {
    let gn = noised(P * 8.0);
    let gn2 = vnoise(P * 31.0);
    var gc = mix(vec3f(0.13, 0.17, 0.05), vec3f(0.26, 0.28, 0.1), noised(P * 0.4 + 4.0).x);
    gc *= 0.65 + 0.7 * gn.x * bandFade(0.12, fw);
    gc *= 0.8 + 0.4 * gn2 * bandFade(0.03, fw);
    let dry = smoothstep(0.42, 0.72, vnoise(P * 0.15 + 30.0));
    gc = mix(gc, vec3f(0.33, 0.27, 0.15), dry * 0.6);
    let bare = smoothstep(0.52, 0.75, vnoise(P * 0.9 + 77.0)) * 0.6;
    gc = mix(gc, alb * 0.85, bare);
    let sand = smoothstep(2.4, 0.5, P.y) * step(P.y, 30.0);
    let sc2 = vec3f(0.56, 0.49, 0.37) * (0.8 + 0.3 * vnoise(P * 3.0)) * (0.85 + 0.3 * gn2);
    gc = mix(gc, sc2, sand);
    alb = mix(alb, gc, cov);
    n = normalize(mix(n, bumpN(N, gn.yzw * 0.55 * bandFade(0.12, fw)), cov));
    rough = mix(rough, 0.95, cov);
    occ = mix(occ, 0.75 + 0.25 * gn.x, cov);
  }
  s.alb = alb; s.n = n; s.rough = rough; s.spec = 0.03; s.trans = 0.0; s.occ = occ; s.metal = 0.0;
  return s;
}

fn tiles(P: vec3f, N: vec3f, base: vec3f, fw: f32) -> Surf {
  var s: Surf;
  var T = cross(vec3f(0, 1, 0), N);
  let tl = length(T);
  if (tl < 0.05) { T = vec3f(1, 0, 0); } else { T /= tl; }
  let B = cross(N, T);
  let ts = vec2f(0.26, 0.42);
  var uv = vec2f(dot(P, T), dot(P, B)) / ts;
  let row = floor(uv.y);
  uv.x += 0.5 * (row - 2.0 * floor(row * 0.5));
  let id = vec2f(floor(uv.x), row);
  let f = fract(uv);
  let h = hash21(id);
  let fd = bandFade(ts.x, fw);
  var alb = base * mix(vec3f(0.62, 0.30, 0.17), vec3f(0.95, 0.52, 0.30), h);
  alb = mix(alb, alb * vec3f(0.6, 0.62, 0.5), smoothstep(0.55, 0.85, vnoise(P * 0.8)) * 0.6);
  alb *= 0.8 + 0.3 * vnoise(P * 0.13 + 2.0);
  // barrel profile across, overlap step along the slope
  let prof = sin(f.x * 6.2831853);
  let edge = smoothstep(0.0, 0.12 + fw / ts.y, f.y);
  let n = normalize(N + T * prof * 0.75 * fd + B * (1.0 - edge) * 0.8 * fd);
  let cav = mix(1.0, (0.55 + 0.45 * abs(cos(f.x * 3.14159))) * (0.55 + 0.45 * edge), fd);
  s.alb = alb * mix(0.78, 1.0, fd) * cav; s.n = n; s.rough = 0.8; s.spec = 0.03; s.trans = 0.0; s.occ = cav; s.metal = 0.0;
  return s;
}

fn surface(mat: u32, P: vec3f, N: vec3f, base: vec3f, fw: f32, ao: f32, par: f32) -> Surf {
  var s: Surf;
  s.alb = base; s.n = N; s.rough = 0.7; s.spec = 0.04; s.trans = 0.0; s.occ = 1.0; s.metal = 0.0;
  switch (mat) {
    case 1u: { s = stone(P, N, base, fw, 1, ao); }
    case 2u: { s = stone(P, N, base, fw, 0, ao); }
    case 3u: { s = stone(P, N, base, fw, 2, ao); }
    case 12u: { s = stone(P, N, base, fw, 3, ao); }
    case 21u: { s = stone(P, N, base, fw, 4, ao); }
    case 13u: { s = stone(P, N, base * 0.8, fw, 0, ao); }
    case 4u: { s = rock(P, N, base, fw); }
    case 5u: { s = tiles(P, N, base, fw); }
    case 6u: {
      // stucco
      let m = vnoise(P * 0.4); let g = noised(P * 14.0);
      var alb = base * (0.82 + 0.25 * m);
      let st = vnoise(vec3f((P.x + P.z) * 1.7, P.y * 0.12, 3.0));
      alb *= 1.0 - 0.3 * smoothstep(0.45, 0.8, st) * bandFade(0.5, fw);
      alb = mix(alb, alb * vec3f(0.55, 0.5, 0.42), smoothstep(0.9, 0.3, ao) * 0.7);
      s.alb = alb * (1.0 + (g.x - 0.5) * 0.14 * bandFade(0.07, fw));
      s.n = bumpN(N, g.yzw * 0.1 * bandFade(0.07, fw)); s.rough = 0.9;
    }
    case 7u: {
      // window: dark glass with glazing bars
      let ax = abs(N.x) > abs(N.z); let h = select(P.x, P.z, ax);
      let c = vec2f(h, P.y) / 0.5; let fr = abs(fract(c) - 0.5);
      let bar = 1.0 - smoothstep(0.42 - fw, 0.46 + fw, max(fr.x, fr.y));
      let k = bandFade(0.5, fw);
      s.alb = mix(vec3f(0.30, 0.29, 0.26), vec3f(0.015, 0.02, 0.03), mix(0.85, bar, k));
      s.rough = mix(0.5, 0.06, bar * k); s.spec = 0.06;
      s.n = normalize(N + (hash33(floor(vec3f(c, 1.0))) - 0.5) * 0.03);
    }
    case 23u: {
      // clear glass behind real glazing bars: dark interior with the odd lit room, mirror-like at grazing angles
      let room = vnoise(P * vec3f(0.33, 0.21, 0.33) + 4.0);
      s.alb = mix(vec3f(0.012, 0.016, 0.024), vec3f(0.10, 0.08, 0.05), smoothstep(0.62, 0.8, room) * 0.6);
      s.alb += skyCol(reflect(normalize(P - F.cam.xyz), N), F.sun.xyz) * 0.035;
      s.rough = 0.04; s.spec = 0.09;
      s.n = normalize(N + (hash33(floor(P * 1.8)) - 0.5) * 0.02);
    }
    case 8u, 15u, 20u: {
      // foliage
      let v = vnoise(P * 1.3); let v2 = vnoise(P * 6.0);
      var alb = base * (0.55 + 0.75 * v);
      if (mat == 15u) {
        let g = noised(P * 2.2);
        alb *= 0.45 + 0.75 * smoothstep(0.25, 0.75, g.x);
        s.n = bumpN(N, g.yzw * 0.9 * bandFade(0.45, fw));
        s.occ = 0.5 + 0.5 * smoothstep(0.2, 0.7, g.x);
      } else { alb *= 0.8 + 0.4 * v2; }
      s.alb = alb; s.rough = 0.6; s.spec = 0.03; s.trans = 0.55;
    }
    case 9u: {
      let g = noised(P * vec3f(9.0, 1.6, 9.0));
      s.alb = base * (0.7 + 0.5 * g.x); s.n = bumpN(N, g.yzw * 0.4 * bandFade(0.1, fw)); s.rough = 0.9;
    }
    case 10u: {
      // lead / weathered zinc roofing
      let st = noised(vec3f(P.x * 2.0, P.y * 0.2, P.z * 2.0)).x;
      s.alb = base * (1.0 - 0.14 * smoothstep(0.45, 0.8, st) * bandFade(0.5, fw));
      s.rough = 0.42; s.spec = 0.25; s.metal = 0.5;
    }
    case 11u: { s.alb = base; s.rough = 0.28; s.spec = 1.0; s.metal = 1.0; }
    case 16u: { s.alb = base * (0.8 + 0.3 * vnoise(P * 3.0)); s.rough = 0.7; }
    case 17u: { s.alb = base; s.rough = 0.9; s.trans = 0.35; }
    case 18u: { s.alb = base; s.rough = 0.8; }
    case 19u: { s.alb = base * 0.25; s.rough = 0.9; s.occ = 0.25; }
    case 22u: {
      // falling water: streaks rushing down, sheets of white
      let ax = abs(N.x) > abs(N.z); let h = select(P.x, P.z, ax);
      let t = F.cam.w;
      let a = vnoise(vec3f(h * 2.6, P.y * 0.3 + t * 3.4, 1.0)); let b = vnoise(vec3f(h * 9.0, P.y * 0.8 + t * 6.5, 7.0)) * 0.6 + vnoise(vec3f(h * 27.0, P.y * 2.1 + t * 11.0, 2.0)) * 0.4 * bandFade(0.04, fw);
      let c = vnoise(vec3f(h * 0.5, P.y * 0.07 + t * 1.3, 3.0));
      let w = clamp(a * 0.5 + b * 0.6 + c * 0.4 - 0.2, 0.0, 1.0);
      s.alb = mix(vec3f(0.36, 0.56, 0.66), vec3f(0.97, 0.98, 1.0), smoothstep(0.22, 0.7, w));
      s.rough = 0.5; s.spec = 0.04; s.trans = 0.5;
      s.n = normalize(N + vec3f((a - 0.5) * 0.7, (b - 0.5) * 1.1, (c - 0.5) * 0.5));
    }
    case 24u: {
      // distant mountains: forest on the gentler slopes, pale rock on the steep ones, no fine detail
      let big = noised(P * 0.0035); let mid = noised(P * 0.013 + 3.0);
      let fine = noised(P * 0.06 + 9.0); let finer = noised(P * 0.19 + 1.0);
      let kf = bandFade(16.0, fw); let kff = bandFade(5.0, fw);
      let steepness = smoothstep(0.8, 0.5, N.y + (mid.x - 0.5) * 0.3 + (fine.x - 0.5) * 0.25 * kf);
      var forest = mix(vec3f(0.045, 0.075, 0.035), vec3f(0.11, 0.15, 0.055), mid.x);
      forest *= 0.7 + 0.6 * mix(0.5, fine.x, kf) * mix(1.0, 0.6 + 0.8 * finer.x, kff);
      let clearing = smoothstep(0.62, 0.75, noised(P * 0.008 + 40.0).x);
      forest = mix(forest, vec3f(0.3, 0.27, 0.15), clearing * 0.6);
      let strata = 0.85 + 0.3 * vnoise(vec3f(P.x * 0.004, P.y * 0.09, P.z * 0.004));
      s.alb = mix(forest, vec3f(0.5, 0.46, 0.38) * strata * (0.85 + 0.3 * big.x), steepness * 0.85);
      s.n = bumpN(N, big.yzw * 0.3 + mid.yzw * 0.3 + fine.yzw * 0.5 * kf + finer.yzw * 0.4 * kff);
      s.occ = 0.75 + 0.25 * mix(1.0, fine.x * 1.4, kf);
      s.rough = 0.95;
    }
    default: {}
  }
  _ = par;
  return s;
}

fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let nh = max(dot(n, h), 0.0); let nv = max(dot(n, v), 1e-3); let nl = max(dot(n, l), 0.0); let vh = max(dot(v, h), 0.0);
  let a = rough * rough; let a2 = a * a;
  let d = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  let k = a * 0.5;
  let g = 1.0 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k) * 4.0);
  let fr = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return fr * d * g * nl;
}

@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let depth = textureLoad(gd, px, 0);
  if (depth <= 0.0) { return vec4f(0.0); }
  let a = textureLoad(g0, px, 0);
  let b = textureLoad(g1, px, 0);
  let mat = u32(a.a * 255.0 + 0.5);
  let Ng = octDec(b.xy);
  let P = worldPos(fc.xy, depth);
  let Vv = F.cam.xyz - P;
  let dist = length(Vv); let V = Vv / dist;
  let fw = dist * F.par.y / max(abs(dot(Ng, V)), 0.25);
  let noise = ign(fc.xy, F.sun.w);

  // half-res AO + sky visibility, depth-aware upsample
  let hp = fc.xy * 0.5 - 0.5; let hb = floor(hp); let hf = hp - hb;
  var aoSum = vec4f(0.0); var wSum = 0.0;
  let zc = F.par.x / depth;
  let hmax = vec2i(textureDimensions(aoT)) - 1;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let q = clamp(vec2i(hb) + o, vec2i(0), hmax);
    let t = textureLoad(aoT, q, 0);
    let bw = mix(1.0 - hf.x, hf.x, f32(o.x)) * mix(1.0 - hf.y, hf.y, f32(o.y));
    let dz = abs(t.b * 4096.0 - zc) / max(zc, 0.01);
    let w = (bw + 0.01) / (0.002 + dz * dz * 400.0);
    aoSum += t * w; wSum += w;
  }
  aoSum /= wSum;
  let vao = clamp(b.z, 0.0, 1.0);
  var s = surface(mat, P, Ng, a.rgb, fw, vao * aoSum.r, b.w);
  let ao = min(aoSum.r, 1.0) * vao * s.occ;
  let skyv = aoSum.g;

  let L = F.sun.xyz;
  let leaf = mat == 8u || mat == 20u || mat == 15u;
  var sh = sunShadow(P, Ng, noise, 6);
  let ngl = dot(Ng, L);
  var nl = max(dot(s.n, L), 0.0);
  if (!leaf) { nl *= smoothstep(-0.08, 0.12, ngl); }
  else { nl = mix(nl, abs(dot(s.n, L)) * 0.6 + 0.25, 0.75); }
  let direct = SUNCOL * sh;
  let f0 = mix(vec3f(s.spec), s.alb, s.metal);
  let dif = s.alb * (1.0 - s.metal);
  var col = dif * direct * nl + direct * ggx(s.n, V, L, s.rough, f0);
  // foliage / cloth translucency
  if (s.trans > 0.0) {
    let back = pow(max(dot(-V, L), 0.0), 3.0) * 0.6 + 0.25;
    col += s.alb * vec3f(1.1, 1.25, 0.5) * direct * s.trans * back * max(-dot(s.n, L) * 0.5 + 0.5, 0.0) * 0.45;
  }
  // sky light, shadowed by the baked sky-visibility maps
  let up = s.n.y * 0.5 + 0.5;
  let skyAmb = mix(vec3f(0.33, 0.38, 0.48), vec3f(0.24, 0.38, 0.70), up) * 3.0;
  // warm light bounced from sunlit stone and ground
  let bdir = normalize(vec3f(-L.x, -0.55, -L.z));
  let bounce = SUNCOL * vec3f(0.80, 0.71, 0.60) * (0.13 + 0.17 * max(dot(s.n, bdir), 0.0) + 0.2 * (1.0 - up) * (1.0 - up));
  let open = 0.5 + 0.5 * skyv;
  col += dif * (skyAmb * skyv * (0.35 + 0.65 * up) + bounce * open) * ao;
  // ambient specular: sky reflection
  let R = reflect(-V, s.n);
  let fr = f0 + (max(vec3f(1.0 - s.rough), f0) - f0) * pow(1.0 - max(dot(s.n, V), 0.0), 5.0);
  col += skyCol(R, L) * fr * skyv * ao * pow(1.0 - s.rough, 1.5) * select(1.0, 0.0, leaf);

  let dbg = i32(F.par.w);
  if (dbg == 1) { col = a.rgb; }
  if (dbg == 2) { col = Ng * 0.5 + 0.5; }
  if (dbg == 3) { col = vec3f(ao); }
  if (dbg == 4) { col = vec3f(skyv); }
  if (dbg == 5) { col = vec3f(sh); }
  if (dbg == 6) { col = s.n * 0.5 + 0.5; }
  if (dbg == 7) { col = fract(P * 0.1); }
  return vec4f(col, 1.0);
}
