# Citadel — delivery report

## Deliverable
- `index.html` — single self-contained file, WebGPU, no engine, no texture or model files.
- **Minified size: 162,166 bytes (158.4 kB); 49.9 kB gzipped.**
- Rebuild: `node tools/build.mjs` (sources in `src/`).

## Gates
| Gate | Status |
|---|---|
| Visual critic: nothing above "minor" | **Not passed** — 6 major, 5 moderate remain (see `critic-final-review.md`) |
| Performance on the target (RTX 5070 Ti, Chrome 157, Windows 11) | **Not verified** — no such machine was available; measured on an Apple M1 Max instead |

## Performance (measured machine, not the target)
Apple M1 Max, macOS, Chrome 158 headless (Metal), 2560×1440 full resolution, scripted 60 s fly-through in real time, after a 40-frame warm-up. Raw data: `perf.json`.

| | average | median | 99th percentile | max |
|---|---|---|---|---|
| GPU frame time (timestamp queries, first pass begin → last pass end) | 14.07 ms | 13.48 ms | 20.58 ms | 31.60 ms |
| Frame interval (requestAnimationFrame, 60 Hz display) | 17.13 ms | 16.70 ms | 33.40 ms | 50.00 ms |

- 3,508 GPU samples, 3,502 frame intervals.
- The 33 ms intervals are missed 60 Hz vsyncs in the first ~12 s (cave and lagoon), where the M1's GPU time sits at 17–19 ms. Two GPU samples exceeded 22 ms (at 27.8 s and 30.0 s, along the palace façade).
- On this machine the 11 ms / 16.7 ms targets are not met. The target GPU is roughly three times faster than an M1 Max in rasterisation benchmarks, which would put the average near 5 ms — an estimate, not a measurement.

## Per-frame allocations
JS heap growth over 1,800 fly-through frames: about 2.4 kB per frame, 84 kB retained after a forced GC. The renderer's own code allocates nothing per frame (preallocated typed arrays, pass descriptors, render bundles). The remaining growth is the WebGPU handle objects the API creates every frame (command encoder, pass encoders, command buffer, swap-chain texture view), so "zero" is not strictly reached.

## Load time
About 12 s on the M1 Max, of which ~9 s is terrain meshing in JavaScript on the main thread.

## Scene statistics
About 3.0 M triangles of unique geometry, 2.4 M vertices, ~129,000 instances in ~390 mesh/LOD buckets; culling and LOD selection run in a compute shader, draws are indirect and replayed from render bundles.

## Files
> The images and the video below are not versioned in Git (see `.gitignore`). Regenerate them with `node tools/verify.mjs` (output in `out/verify`). Lighter 1600 px copies of the six poses are kept in [`../screenshots/`](../screenshots).

- `pose1.jpg` … `pose6.jpg` — the six fixed poses at 2560×1440.
- `flythrough.mp4` — the scripted fly-through, 2560×1440, 30 fps.
- `perf.json` — raw performance data.
- `critic-final-review.md` — the critic's closing review and the trajectory over five rounds.

## Tools
- `node tools/verify.mjs` — captures poses, fly-through, stills and stability strips.
- `node tools/perf.mjs` — real-time performance run.
- `node tools/heap.mjs` — heap growth per frame.
- `node tools/shot.mjs name:pose0 name:fly@12 name:cam@x,y,z,yaw,pitch` — single captures.
