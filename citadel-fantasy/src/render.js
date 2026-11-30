// WebGPU renderer: GPU-driven instancing (compute culling + LOD, indirect draws replayed from render bundles),
// deferred shading, cascaded + static shadows, sky-visibility maps, volumetric light, TAA, bloom.
import { perspRevInf, viewFromBasis, mul, invert, planes } from './math.js';
import * as scene from './scene.js';
import { VSTRIDE } from './geom.js';
import geomSrc from './shaders/geom.wgsl';
import cullSrc from './shaders/cull.wgsl';
import lightSrc from './shaders/light.wgsl';
import aoSrc from './shaders/ao.wgsl';
import volSrc from './shaders/vol.wgsl';
import atmoSrc from './shaders/atmo.wgsl';
import cloudSrc from './shaders/cloud.wgsl';
import taaSrc from './shaders/taa.wgsl';
import postSrc from './shaders/post.wgsl';
import finalSrc from './shaders/final.wgsl';
import waterSrc from './shaders/water.wgsl';
import partSrc from './shaders/part.wgsl';

export const FOVY = (60 * Math.PI) / 180;
const NEAR = 0.2;
const CASC_RES = 2048, STAT_RES = 4096, SV_RES = 2048, PANO_W = 4096, PANO_H = 768;
const CASC_FAR = [10, 48, 220];
const sl = Math.hypot(0.72, 0.58, 0.34);
export const SUN = [0.72 / sl, 0.58 / sl, 0.34 / sl];
// world box covered by the static shadow / sky-visibility maps
const WB = [-560, -30, -1250, 560, 470, 130];
const HALTON = new Float32Array(32);
for (let i = 0; i < 16; i++) {
  let f = 1, r = 0, k = i + 1; while (k > 0) { f /= 2; r += f * (k % 2); k = Math.floor(k / 2); } HALTON[i * 2] = r - 0.5;
  f = 1; r = 0; k = i + 1; while (k > 0) { f /= 3; r += f * (k % 3); k = Math.floor(k / 3); } HALTON[i * 2 + 1] = r - 0.5;
}
const PASSES = ['cull', 'shadow', 'gbuffer', 'ao', 'light', 'water', 'vol', 'atmo', 'taa', 'bloom', 'final'];

export async function createRenderer(canvas, world, wantTS) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('WebGPU is not available in this browser.');
  const hasTS = wantTS && adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({
    requiredFeatures: hasTS ? ['timestamp-query'] : [],
    requiredLimits: { maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 1 << 30), maxBufferSize: Math.min(adapter.limits.maxBufferSize, 1 << 30) },
  });
  const errors = [];
  device.addEventListener('uncapturederror', (e) => { if (errors.length < 20) { errors.push(e.error.message); console.log('GPU error: ' + e.error.message); } });
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const checks = [];
  const mod = (code, label) => {
    const m = device.createShaderModule({ code, label });
    checks.push(m.getCompilationInfo().then((i) => { for (const x of i.messages) if (x.type === 'error') throw new Error(`${label}:${x.lineNum}:${x.linePos} ${x.message}`); }));
    return m;
  };
  const buf = (size, usage, data) => {
    const b = device.createBuffer({ size: Math.max(16, Math.ceil(size / 4) * 4), usage });
    if (data) device.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  const BU = GPUBufferUsage, TU = GPUTextureUsage;

  // ---------- scene buffers ----------
  const S = scene.packScene();
  const NB = S.nb, NI = scene.icount;
  const vbuf = buf(S.vb.byteLength, BU.VERTEX | BU.COPY_DST, S.vb);
  const ibuf = buf(S.ib.byteLength, BU.INDEX | BU.COPY_DST, S.ib);
  const instBuf = buf(NI * scene.ISTRIDE * 4, BU.STORAGE | BU.COPY_DST, scene.idata.subarray(0, NI * scene.ISTRIDE));
  const meshBuf = buf(S.minfo.byteLength, BU.STORAGE | BU.COPY_DST, S.minfo);
  const boffBuf = buf(S.boff.byteLength, BU.STORAGE | BU.COPY_DST, S.boff);
  const indTemplate = buf(S.ind.byteLength, BU.COPY_SRC | BU.COPY_DST, S.ind);
  const drawData = new Uint32Array(NB * 64);
  for (let b = 0; b < NB; b++) drawData[b * 64] = S.boff[b];
  const drawBuf = buf(drawData.byteLength, BU.UNIFORM | BU.COPY_DST, drawData);
  const frameBuf = buf(1024, BU.UNIFORM | BU.COPY_DST);
  const FD = new Float32Array(256);
  const NV = 5; // main, 3 cascades, aux (init-time bakes)
  const views = [];
  for (let v = 0; v < NV; v++) views.push({ data: new Float32Array(48), ubuf: buf(192, BU.UNIFORM | BU.COPY_DST), vis: buf(S.nvis * 4, BU.STORAGE), ind: buf(S.ind.byteLength, BU.STORAGE | BU.INDIRECT | BU.COPY_DST) });

  // ---------- pipelines ----------
  const geomMod = mod(geomSrc, 'geom'), cullMod = mod(cullSrc, 'cull');
  const bgl0 = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
    { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
  ] });
  const bgl1 = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } }] });
  const geomLayout = device.createPipelineLayout({ bindGroupLayouts: [bgl0, bgl1] });
  const vlayout = [{ arrayStride: VSTRIDE, attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
    { shaderLocation: 2, offset: 16, format: 'unorm8x4' }, { shaderLocation: 3, offset: 20, format: 'unorm8x4' }] }];
  const gbufPipe = device.createRenderPipeline({
    layout: geomLayout, vertex: { module: geomMod, entryPoint: 'vs', buffers: vlayout },
    fragment: { module: geomMod, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }, { format: 'rgba16float' }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const shadowPipe = (leaf) => device.createRenderPipeline({
    layout: geomLayout, vertex: { module: geomMod, entryPoint: 'vs', buffers: vlayout },
    fragment: leaf ? { module: geomMod, entryPoint: 'fsShadow', targets: [] } : undefined,
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 1, depthBiasSlopeScale: 1.75 },
  });
  const shPipe = shadowPipe(false), shLeafPipe = shadowPipe(true);
  const cullPipe = device.createComputePipeline({ layout: 'auto', compute: { module: cullMod, entryPoint: 'main' } });
  const drawBG = device.createBindGroup({ layout: bgl1, entries: [{ binding: 0, resource: { buffer: drawBuf, size: 16 } }] });
  for (const v of views) {
    v.bg = device.createBindGroup({ layout: bgl0, entries: [{ binding: 0, resource: { buffer: v.ubuf } }, { binding: 1, resource: { buffer: instBuf } }, { binding: 2, resource: { buffer: v.vis } }] });
    v.cullBG = device.createBindGroup({ layout: cullPipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: v.ubuf } }, { binding: 1, resource: { buffer: instBuf } }, { binding: 2, resource: { buffer: meshBuf } },
      { binding: 3, resource: { buffer: boffBuf } }, { binding: 4, resource: { buffer: v.vis } }, { binding: 5, resource: { buffer: v.ind } }] });
  }
  // render bundles: the draw list never changes, only the indirect buffers do
  const bundle = (v, main) => {
    const e = device.createRenderBundleEncoder(main ? { colorFormats: ['rgba8unorm', 'rgba16float'], depthStencilFormat: 'depth32float' } : { colorFormats: [], depthStencilFormat: 'depth32float' });
    e.setVertexBuffer(0, vbuf); e.setIndexBuffer(ibuf, 'uint32'); e.setBindGroup(0, v.bg);
    for (let pass = 0; pass < (main ? 1 : 2); pass++) {
      e.setPipeline(main ? gbufPipe : pass ? shLeafPipe : shPipe);
      for (let b = 0; b < NB; b++) {
        if (!S.ind[b * 5] || (!main && S.bucketTwo[b] !== pass)) continue;
        e.setBindGroup(1, drawBG, [b * 256]); e.drawIndexedIndirect(v.ind, b * 20);
      }
    }
    return e.finish();
  };
  views.forEach((v, k) => { v.bundle = [bundle(v, k === 0)]; });

  const fsPipe = (m, entry, formats, blend) => device.createRenderPipeline({
    layout: 'auto', vertex: { module: m, entryPoint: 'vs' },
    fragment: { module: m, entryPoint: entry, targets: formats.map((f) => ({ format: f, blend })) }, primitive: { topology: 'triangle-list' },
  });
  const HDR = 'rgba16float';
  const lightPipe = fsPipe(mod(lightSrc, 'light'), 'fs', [HDR]);
  const aoPipe = fsPipe(mod(aoSrc, 'ao'), 'fs', [HDR]);
  const volPipe = fsPipe(mod(volSrc, 'vol'), 'fs', [HDR]);
  const atmoPipe = fsPipe(mod(atmoSrc, 'atmo'), 'fs', [HDR]);
  const cloudPipe = fsPipe(mod(cloudSrc, 'cloud'), 'fs', [HDR]);
  const taaPipe = fsPipe(mod(taaSrc, 'taa'), 'fs', [HDR]);
  const postMod = mod(postSrc, 'post');
  const down0Pipe = fsPipe(postMod, 'fsDown0', [HDR]), downPipe = fsPipe(postMod, 'fsDown', [HDR]);
  const upPipe = fsPipe(postMod, 'fsUp', [HDR], { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } });
  const finalPipe = fsPipe(mod(finalSrc, 'final'), 'fs', [format]);
  // forward: water (opaque replace, writes depth) and particles (premultiplied alpha)
  const waterMod = mod(waterSrc, 'water'), partMod = mod(partSrc, 'part');
  const waterPipe = device.createRenderPipeline({
    layout: 'auto', vertex: { module: waterMod, entryPoint: 'vs', buffers: [{ arrayStride: 16, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] }] },
    fragment: { module: waterMod, entryPoint: 'fs', targets: [{ format: HDR }] }, primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const partPipe = device.createRenderPipeline({
    layout: 'auto', vertex: { module: partMod, entryPoint: 'vs' },
    fragment: { module: partMod, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater' },
  });
  const waterVB = buf(world.water.byteLength, BU.VERTEX | BU.COPY_DST, world.water);
  const NWATER = world.water.length / 4;
  const NPART = world.nPart;

  // ---------- static textures ----------
  const tex = (w, h, f, usage, layers = 1) => device.createTexture({ size: [w, h, layers], format: f, usage });
  const cascT = tex(CASC_RES, CASC_RES, 'depth32float', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, 3);
  const statT = tex(STAT_RES, STAT_RES, 'depth32float', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
  const svT = tex(SV_RES, SV_RES, 'depth32float', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, 4);
  const panoT = tex(PANO_W, PANO_H, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
  const cascV = cascT.createView({ dimension: '2d-array' }), statV = statT.createView(), svV = svT.createView({ dimension: '2d-array' }), panoV = panoT.createView();
  const cascL = [0, 1, 2].map((l) => cascT.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 }));
  const svL = [0, 1, 2, 3].map((l) => svT.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 }));
  const cmpS = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
  const linS = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const repS = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'clamp-to-edge' });

  // ---------- timing ----------
  let qs = null, qResolve = null, qRead = [], qFree = [], tsOn = false;
  const gpuMs = new Float64Array(PASSES.length + 1);
  let gpuSamples = 0;
  if (hasTS) {
    qs = device.createQuerySet({ type: 'timestamp', count: PASSES.length * 2 });
    qResolve = buf(PASSES.length * 16, BU.QUERY_RESOLVE | BU.COPY_SRC);
    for (let i = 0; i < 6; i++) qFree.push(buf(PASSES.length * 16, BU.MAP_READ | BU.COPY_DST));
  }
  const tsw = PASSES.map((_, i) => ({ querySet: qs, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 }));
  const tswB = PASSES.map((_, i) => ({ querySet: qs, beginningOfPassWriteIndex: i * 2 })), tswE = PASSES.map((_, i) => ({ querySet: qs, endOfPassWriteIndex: i * 2 + 1 }));
  const PIDX = {}; PASSES.forEach((n, i) => { PIDX[n] = i; });
  const tsFor = (name, both) => (tsOn ? (both === 1 ? tswB : both === 2 ? tswE : tsw)[PIDX[name]] : undefined);

  // ---------- size dependent resources ----------
  let W = 0, H = 0, T = null, frameNo = 0, histIdx = 0, resetHist = true;
  const RT = TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING;
  const bg = (pipe, entries) => device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: entries.map((r, i) => ({ binding: i, resource: r })) });
  const fb = { buffer: frameBuf };
  // fsDown / fsUp do not use the frame uniform: their auto layouts start at binding 1
  const bgAt = (pipe, pairs) => device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: pairs.map(([b, r]) => ({ binding: b, resource: r })) });
  function resize(w, h) {
    if (T) for (const k in T.tex) T.tex[k].destroy();
    W = w; H = h; canvas.width = w; canvas.height = h;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    const t = {
      g0: tex(w, h, 'rgba8unorm', RT), g1: tex(w, h, HDR, RT), depth: tex(w, h, 'depth32float', RT | TU.COPY_SRC), depthC: tex(w, h, 'depth32float', TU.TEXTURE_BINDING | TU.COPY_DST),
      ao: tex(hw, hh, HDR, RT), hdrA: tex(w, h, HDR, RT | TU.COPY_SRC), hdrC: tex(w, h, HDR, TU.TEXTURE_BINDING | TU.COPY_DST), hdrB: tex(w, h, HDR, RT),
      vol: tex(hw, hh, HDR, RT), h0: tex(w, h, HDR, RT), h1: tex(w, h, HDR, RT),
    };
    const bl = [];
    for (let i = 0, bw = hw, bh = hh; i < 6; i++) { t['b' + i] = tex(bw, bh, HDR, RT); bl.push(t['b' + i]); bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); }
    const v = {}; for (const k in t) v[k] = t[k].createView();
    const att = (view, load = 'clear') => ({ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 0] });
    T = { tex: t, v,
      gPass: { colorAttachments: [att(v.g0), att(v.g1)], depthStencilAttachment: { view: v.depth, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } },
      aoPass: { colorAttachments: [att(v.ao)] }, lightPass: { colorAttachments: [att(v.hdrA)] },
      waterPass: { colorAttachments: [att(v.hdrA, 'load')], depthStencilAttachment: { view: v.depth, depthLoadOp: 'load', depthStoreOp: 'store' } },
      volPass: { colorAttachments: [att(v.vol)] }, atmoPass: { colorAttachments: [att(v.hdrB)] },
      partPass: { colorAttachments: [att(v.hdrB, 'load')], depthStencilAttachment: { view: v.depth, depthReadOnly: true } },
      taaPass: [{ colorAttachments: [att(v.h0)] }, { colorAttachments: [att(v.h1)] }],
      downPass: bl.map((_, i) => ({ colorAttachments: [att(v['b' + i])] })), upPass: bl.map((_, i) => ({ colorAttachments: [att(v['b' + i], 'load')] })),
      finalPass: { colorAttachments: [att(null)] },
      aoBG: bg(aoPipe, [fb, v.g1, v.depth, svV, cmpS]),
      lightBG: bg(lightPipe, [fb, v.g0, v.g1, v.depth, v.ao, cascV, statV, cmpS]),
      waterBG: bg(waterPipe, [fb, v.hdrC, v.depthC, panoV, repS, cascV, statV, cmpS]),
      volBG: bg(volPipe, [fb, v.depth, cascV, statV, svV, cmpS]),
      atmoBG: bg(atmoPipe, [fb, v.hdrA, v.depth, v.vol, panoV, repS]),
      partBG: bg(partPipe, [fb, v.depthC, cascV, statV, cmpS]),
      taaBG: [bg(taaPipe, [fb, v.hdrB, v.h1, v.depth, linS]), bg(taaPipe, [fb, v.hdrB, v.h0, v.depth, linS])],
      down0BG: [bg(down0Pipe, [fb, v.h0, linS]), bg(down0Pipe, [fb, v.h1, linS])],
      downBG: bl.map((_, i) => (i ? bgAt(downPipe, [[1, v['b' + (i - 1)]], [2, linS]]) : null)),
      upBG: bl.map((_, i) => (i < bl.length - 1 ? bgAt(upPipe, [[1, v['b' + (i + 1)]], [2, linS]]) : null)),
      cpA: { texture: t.hdrA }, cpC: { texture: t.hdrC }, cpD: { texture: t.depth }, cpDC: { texture: t.depthC }, sz: [w, h],
      finalBG: [bg(finalPipe, [fb, v.h0, v.b0, linS]), bg(finalPipe, [fb, v.h1, v.b0, linS])],
      nBloom: bl.length,
    };
    resetHist = true;
  }

  // ---------- frame state ----------
  const proj = new Float32Array(16), viewM = new Float32Array(16), vp = new Float32Array(16), ivp = new Float32Array(16);
  const projNJ = new Float32Array(16), vpNJ = new Float32Array(16), pvpNJ = new Float32Array(16), tmpM = new Float32Array(16);
  const basis = new Float32Array(9);
  // light basis (right, up, toward sun)
  const lb = new Float32Array(9);
  function lightBasis(o, dx, dy, dz, ux, uy, uz) {
    let rx = uy * dz - uz * dy, ry = uz * dx - ux * dz, rz = ux * dy - uy * dx; const l = Math.hypot(rx, ry, rz); rx /= l; ry /= l; rz /= l;
    o[0] = rx; o[1] = ry; o[2] = rz; o[3] = dy * rz - dz * ry; o[4] = dz * rx - dx * rz; o[5] = dx * ry - dy * rx; o[6] = dx; o[7] = dy; o[8] = dz;
  }
  // Fills a View (clip matrix + cull planes) and the Frame sampling matrix for an orthographic light view.
  function orthoView(V, b, cx, cy, hx, hy, zmin, zmax, fdOff) {
    const d = V.data, iz = 1 / (zmax - zmin);
    d[0] = b[0] / hx; d[4] = b[1] / hx; d[8] = b[2] / hx; d[12] = -cx / hx;
    d[1] = b[3] / hy; d[5] = b[4] / hy; d[9] = b[5] / hy; d[13] = -cy / hy;
    d[2] = -b[6] * iz; d[6] = -b[7] * iz; d[10] = -b[8] * iz; d[14] = zmax * iz;
    d[3] = 0; d[7] = 0; d[11] = 0; d[15] = 1;
    // planes
    d[16] = b[0]; d[17] = b[1]; d[18] = b[2]; d[19] = -(cx - hx);
    d[20] = -b[0]; d[21] = -b[1]; d[22] = -b[2]; d[23] = cx + hx;
    d[24] = b[3]; d[25] = b[4]; d[26] = b[5]; d[27] = -(cy - hy);
    d[28] = -b[3]; d[29] = -b[4]; d[30] = -b[5]; d[31] = cy + hy;
    for (let k = 32; k < 40; k += 4) { d[k] = 0; d[k + 1] = 0; d[k + 2] = 0; d[k + 3] = 1; }
    if (fdOff >= 0) {
      const f = FD;
      f[fdOff] = d[0] * 0.5; f[fdOff + 4] = d[4] * 0.5; f[fdOff + 8] = d[8] * 0.5; f[fdOff + 12] = d[12] * 0.5 + 0.5;
      f[fdOff + 1] = -d[1] * 0.5; f[fdOff + 5] = -d[5] * 0.5; f[fdOff + 9] = -d[9] * 0.5; f[fdOff + 13] = -d[13] * 0.5 + 0.5;
      f[fdOff + 2] = d[2]; f[fdOff + 6] = d[6]; f[fdOff + 10] = d[10]; f[fdOff + 14] = d[14];
      f[fdOff + 3] = 0; f[fdOff + 7] = 0; f[fdOff + 11] = 0; f[fdOff + 15] = 1;
    }
  }
  function boxExtents(b, o) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = 0; k < 8; k++) {
      const x = WB[k & 1 ? 3 : 0], y = WB[k & 2 ? 4 : 1], z = WB[k & 4 ? 5 : 2];
      const a = x * b[0] + y * b[1] + z * b[2], c = x * b[3] + y * b[4] + z * b[5], e = x * b[6] + y * b[7] + z * b[8];
      x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, c); y1 = Math.max(y1, c); z0 = Math.min(z0, e); z1 = Math.max(z1, e);
    }
    o[0] = (x0 + x1) / 2; o[1] = (y0 + y1) / 2; o[2] = (x1 - x0) / 2; o[3] = (y1 - y0) / 2; o[4] = z0; o[5] = z1;
  }
  const submitArr = [null];
  const depthOnly = (view) => ({ colorAttachments: [], depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
  const cascPass = cascL.map(depthOnly);
  const cullDesc = { timestampWrites: undefined }, groups = Math.ceil(NI / 64);
  function cullAndDraw(enc, V, passDesc) {
    enc.copyBufferToBuffer(indTemplate, 0, V.ind, 0, S.ind.byteLength);
    const c = enc.beginComputePass(cullDesc);
    c.setPipeline(cullPipe); c.setBindGroup(0, V.cullBG); c.dispatchWorkgroups(groups); c.end();
    const p = enc.beginRenderPass(passDesc);
    p.executeBundles(V.bundle); p.end();
  }

  // ---------- init-time bakes: static sun shadow, sky visibility, cloud panorama ----------
  async function bake() {
    const aux = views[4], ext = new Float32Array(6);
    lightBasis(lb, SUN[0], SUN[1], SUN[2], 0, 1, 0);
    const run = (b, target, fdOff, texRes) => {
      boxExtents(b, ext);
      orthoView(aux, b, ext[0], ext[1], ext[2], ext[3], ext[4] - 10, ext[5] + 10, fdOff);
      const d = aux.data; d[40] = 0; d[41] = 60; d[42] = -300; d[43] = 70; d[44] = 0; d[45] = 2; d[46] = (2 * Math.max(ext[2], ext[3])) / texRes; d[47] = 0;
      device.queue.writeBuffer(aux.ubuf, 0, d);
      const enc = device.createCommandEncoder();
      cullAndDraw(enc, aux, depthOnly(target));
      device.queue.submit([enc.finish()]);
      return [(2 * Math.max(ext[2], ext[3])) / texRes, ext[5] - ext[4] + 20];
    };
    const [tw, range] = run(lb, statV, 96 + 48, STAT_RES);
    FD[160 + 12] = tw; FD[160 + 13] = 1 / STAT_RES; FD[160 + 14] = (tw * 1.6) / range; FD[160 + 15] = 0;
    const b2 = new Float32Array(9);
    for (let i = 0; i < 4; i++) {
      const az = (30 + 120 * (i - 1)) * Math.PI / 180, el = i ? 0.66 : Math.PI / 2;
      const dx = Math.cos(el) * Math.cos(az), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(az);
      lightBasis(b2, dx, dy, dz, i ? 0 : 0, i ? 1 : 0, i ? 0 : 1);
      const [t2] = run(b2, svL[i], 176 + i * 16, SV_RES);
      FD[240 + i * 4] = dx; FD[240 + i * 4 + 1] = dy; FD[240 + i * 4 + 2] = dz; FD[240 + i * 4 + 3] = (5.5 / t2) / SV_RES;
      await device.queue.onSubmittedWorkDone();
    }
    // clouds, in vertical bands so that no single submit runs long
    FD.fill(0, 64, 96);
    FD[68] = SUN[0]; FD[69] = SUN[1]; FD[70] = SUN[2]; FD[72] = PANO_W; FD[73] = PANO_H; FD[74] = 1 / PANO_W; FD[75] = 1 / PANO_H;
    device.queue.writeBuffer(frameBuf, 0, FD);
    const cbg = bg(cloudPipe, [fb]);
    const bands = 32, bw = PANO_W / bands;
    for (let i = 0; i < bands; i++) {
      const enc = device.createCommandEncoder();
      const p = enc.beginRenderPass({ colorAttachments: [{ view: panoV, loadOp: i ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      p.setPipeline(cloudPipe); p.setBindGroup(0, cbg); p.setScissorRect(i * bw, 0, bw, PANO_H); p.draw(3); p.end();
      device.queue.submit([enc.finish()]);
      if (i % 4 === 3) await device.queue.onSubmittedWorkDone();
    }
  }

  function fsPass(enc, desc, pipe, bgr, name) {
    desc.timestampWrites = tsFor(name, 3);
    const p = enc.beginRenderPass(desc); p.setPipeline(pipe); p.setBindGroup(0, bgr); p.draw(3); p.end();
  }
  const mainPlanes = views[0].data.subarray(16, 40);
  // ---------- per-frame ----------
  const cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  let lodMul = 1, debug = 0, exposure = 0.2, cloudRot = 0;
  function frame(time, dt) {
    const aspect = W / H, tanY = Math.tan(FOVY / 2), tanX = tanY * aspect;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const fx = sy * cp, fy = sp, fz = -cy * cp, rx = cy, ry = 0, rz = sy;
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    const j = (frameNo % 16) * 2, jx = (HALTON[j] * 2) / W, jy = (HALTON[j + 1] * 2) / H;
    viewFromBasis(viewM, cam.x, cam.y, cam.z, rx, ry, rz, ux, uy, uz, fx, fy, fz);
    perspRevInf(proj, FOVY, aspect, NEAR, jx, jy); mul(vp, proj, viewM); invert(ivp, vp);
    perspRevInf(projNJ, FOVY, aspect, NEAR, 0, 0);
    if (resetHist) { mul(pvpNJ, projNJ, viewM); } else pvpNJ.set(vpNJ);
    mul(vpNJ, projNJ, viewM);
    const f = FD;
    f.set(vp, 0); f.set(ivp, 16); f.set(vpNJ, 32); f.set(pvpNJ, 48);
    f[64] = cam.x; f[65] = cam.y; f[66] = cam.z; f[67] = time;
    f[68] = SUN[0]; f[69] = SUN[1]; f[70] = SUN[2]; f[71] = frameNo % 64;
    f[72] = W; f[73] = H; f[74] = 1 / W; f[75] = 1 / H;
    f[78] = resetHist ? 1 : 0; f[79] = 0; f[76] = jx; f[77] = jy;
    f[80] = NEAR; f[81] = (2 * tanY) / H; f[82] = exposure; f[83] = debug;
    cloudRot = time * 0.0011;
    f[84] = fx; f[85] = fy; f[86] = fz; f[87] = cloudRot;
    f[88] = rx * tanX; f[89] = ry * tanX; f[90] = rz * tanX; f[91] = dt;
    f[92] = ux * tanY; f[93] = uy * tanY; f[94] = uz * tanY; f[95] = world.nMist;
    // main view
    const m = views[0].data;
    m.set(vp, 0); planes(mainPlanes, vp);
    m[40] = cam.x; m[41] = cam.y; m[42] = cam.z; m[43] = lodMul * (1440 / H);
    m[44] = time; m[45] = 0; m[46] = 0; m[47] = frameNo % 64;
    // cascades: bounding sphere of each frustum slice, snapped to texels
    lightBasis(lb, SUN[0], SUN[1], SUN[2], 0, 1, 0);
    const kd = Math.sqrt(tanX * tanX + tanY * tanY);
    for (let c = 0; c < 3; c++) {
      const far = CASC_FAR[c], r = far * Math.max(kd, 1) * 1.02, V = views[c + 1];
      const px = cam.x + fx * far * 0.92, py = cam.y + fy * far * 0.92, pz = cam.z + fz * far * 0.92;
      const tw = (2 * r) / CASC_RES;
      const lx = Math.round((px * lb[0] + py * lb[1] + pz * lb[2]) / tw) * tw, ly = Math.round((px * lb[3] + py * lb[4] + pz * lb[5]) / tw) * tw;
      const lz = px * lb[6] + py * lb[7] + pz * lb[8], zmin = lz - r - 30, zmax = lz + r + 950;
      orthoView(V, lb, lx, ly, r, r, zmin, zmax, 96 + c * 16);
      const d = V.data; d[40] = cam.x; d[41] = cam.y; d[42] = cam.z; d[43] = lodMul * 1.5 * (1440 / H); d[44] = time; d[45] = 1; d[46] = tw; d[47] = 0;
      f[160 + c * 4] = tw; f[161 + c * 4] = 1 / CASC_RES; f[162 + c * 4] = (tw * 1.1) / (zmax - zmin); f[163 + c * 4] = 0;
      device.queue.writeBuffer(V.ubuf, 0, d);
    }
    device.queue.writeBuffer(views[0].ubuf, 0, m);
    device.queue.writeBuffer(frameBuf, 0, f);

    const enc = device.createCommandEncoder();
    // shadows
    cullDesc.timestampWrites = tsFor('cull', 3);
    for (let c = 0; c < 3; c++) {
      cascPass[c].timestampWrites = c === 0 ? tsFor('shadow', 1) : c === 2 ? tsFor('shadow', 2) : undefined;
      cullAndDraw(enc, views[c + 1], cascPass[c]);
      cullDesc.timestampWrites = undefined;
    }
    // g-buffer
    T.gPass.timestampWrites = tsFor('gbuffer', 3);
    cullAndDraw(enc, views[0], T.gPass);
    let p;
    fsPass(enc, T.aoPass, aoPipe, T.aoBG, 'ao');
    fsPass(enc, T.lightPass, lightPipe, T.lightBG, 'light');
    // water (forward, refracts/reflects the lit scene)
    enc.copyTextureToTexture(T.cpA, T.cpC, T.sz);
    enc.copyTextureToTexture(T.cpD, T.cpDC, T.sz);
    T.waterPass.timestampWrites = tsFor('water', 3);
    p = enc.beginRenderPass(T.waterPass); p.setPipeline(waterPipe); p.setBindGroup(0, T.waterBG); p.setVertexBuffer(0, waterVB); p.draw(NWATER); p.end();
    fsPass(enc, T.volPass, volPipe, T.volBG, 'vol');
    T.atmoPass.timestampWrites = tsFor('atmo', 1);
    p = enc.beginRenderPass(T.atmoPass); p.setPipeline(atmoPipe); p.setBindGroup(0, T.atmoBG); p.draw(3); p.end();
    T.partPass.timestampWrites = tsFor('atmo', 2);
    p = enc.beginRenderPass(T.partPass); p.setPipeline(partPipe); p.setBindGroup(0, T.partBG); p.draw(6, NPART); p.end();
    fsPass(enc, T.taaPass[histIdx], taaPipe, T.taaBG[histIdx], 'taa');
    // bloom
    const nb = T.nBloom;
    for (let i = 0; i < nb; i++) {
      const d = T.downPass[i]; d.timestampWrites = i === 0 ? tsFor('bloom', 1) : undefined;
      p = enc.beginRenderPass(d); p.setPipeline(i ? downPipe : down0Pipe); p.setBindGroup(0, i ? T.downBG[i] : T.down0BG[histIdx]); p.draw(3); p.end();
    }
    for (let i = nb - 2; i >= 0; i--) {
      const d = T.upPass[i]; d.timestampWrites = i === 0 ? tsFor('bloom', 2) : undefined;
      p = enc.beginRenderPass(d); p.setPipeline(upPipe); p.setBindGroup(0, T.upBG[i]); p.draw(3); p.end();
    }
    T.finalPass.colorAttachments[0].view = ctx.getCurrentTexture().createView();
    fsPass(enc, T.finalPass, finalPipe, T.finalBG[histIdx], 'final');
    let rb = null;
    if (tsOn && qFree.length) { rb = qFree.pop(); enc.resolveQuerySet(qs, 0, PASSES.length * 2, qResolve, 0); enc.copyBufferToBuffer(qResolve, 0, rb, 0, PASSES.length * 16); }
    submitArr[0] = enc.finish();
    device.queue.submit(submitArr);
    if (rb) {
      rb.mapAsync(GPUMapMode.READ).then(() => {
        const a = new BigInt64Array(rb.getMappedRange());
        // frame GPU time = span from the first pass beginning to the last pass ending
        let t0 = a[0], t1 = a[1];
        for (let i = 0; i < PASSES.length; i++) {
          const b0 = a[i * 2], b1 = a[i * 2 + 1], ms = Number(b1 - b0) / 1e6;
          if (ms >= 0 && ms < 1000) gpuMs[i] = ms;
          if (b0 < t0) t0 = b0; if (b1 > t1) t1 = b1;
        }
        const tot = Number(t1 - t0) / 1e6;
        gpuMs[PASSES.length] = tot; gpuSamples++;
        if (R.onGpu) R.onGpu(tot, gpuMs);
        rb.unmap(); qFree.push(rb);
      });
    }
    histIdx ^= 1; frameNo++; resetHist = false;
  }

  // patch bloom bind groups: built lazily because their auto layouts omit the frame uniform
  const origResize = resize;
  const R = {
    device, canvas, cam, errors, hasTS, gpuMs, PASSES, stats: { tris: S.tris, verts: S.nv, inst: NI, buckets: NB },
    resize(w, h) { origResize(w, h); },
    frame, bake,
    get size() { return [W, H]; },
    set debug(v) { debug = v; }, set lodMul(v) { lodMul = v; }, set exposure(v) { exposure = v; }, set timing(v) { tsOn = hasTS && v; },
    reset() { resetHist = true; },
    get gpuSamples() { return gpuSamples; },
    onGpu: null,
    ready: () => Promise.all(checks),
  };
  return R;
}
