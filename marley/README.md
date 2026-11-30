# Charcoal portrait — WebGL 2, fully procedural

`index.html` is the deliverable: one self-contained file, no engine, no asset. Open it in Chrome.
`reference.png` is only a visual target; the page never loads, embeds or samples it.

## Layout

- `src/main.js` — the whole piece (GLSL in template literals).
- `tools/build.mjs` — minifies JS + GLSL into `index.html` (`--dev dev.html` keeps the debug views: `#v=1` raw tone, `#v=2` clay).
- `tools/capture.mjs` — renders the six fixed poses and the scripted sweep at 2560×1440 in GPU-accelerated Chrome, driven by a virtual clock (deterministic, consecutive 60 fps frames) with real mouse events.
- `tools/perf.mjs` — real-time 30 s mouse sweep in a visible Chrome window; GPU timer queries (`EXT_disjoint_timer_query_webgl2`), JS callback time, frame intervals → `verification/perf-report.md`, `verification/perf-log.json`.
- `tools/heap.mjs` — per-frame allocation check → `verification/heap-report.md`.
- `verification/critic/` — what each independent critic round was given and its review.

## Commands

```sh
npm install
npm run build          # -> index.html, prints the minified size
npm run capture -- --sweep
npm run perf
node tools/heap.mjs
```

## How it works

- **Geometry (load time, ~0.6 s):** head, neck/shoulders and the hair mass are signed-distance models evaluated in JS and meshed with surface nets; vertices are snapped onto the surface and carry analytic normals, multi-scale occlusion and a bent normal baked from the distance field. The eyes are ray-traced spheres seen through the analytic lid opening.
- **Strands:** brush strokes, wisps, pencil curls, flyaways and arcs are instanced ribbons (4 consecutive points per segment, expanded and anti-aliased in the shader). Head pose reaches them through three progressively lagged quaternions, so tips trail behind; idle sway is done in the vertex shader.
- **Frame:** one 4× MSAA tone pass (mesh + ribbons) → resolve + mip chain → one full-screen composite that turns tone into charcoal (smudged continuous layer + cross-hatch layer) using three page-fixed textures (grain, hatch fields, weave, warp, drips, scratches, splatter, washes) that are baked only when the canvas size changes.
- **No per-frame garbage:** all state lives in preallocated typed arrays; uniforms are uploaded from preallocated `Float32Array`s.
