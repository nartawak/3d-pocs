# Performance report

- Page: `index.html` — canvas 2560×1440 (devicePixelRatio 1), visible window
- GPU: ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max, Unspecified Version)
- Browser: Chrome/158.0.0.0, display refresh ≈ 120 Hz
- Scripted mouse sweep: 30 s, 2337 real mouse-move events (Lissajous sweep over the whole page + a fast flick every 5 s)
- GPU time: `EXT_disjoint_timer_query_webgl2` TIME_ELAPSED around every frame (available, 0 disjoint events discarded)

| metric (ms) | frames | avg | p50 | p99 | max |
|---|---|---|---|---|---|
| GPU frame time | 3601 |   4.85 |   4.43 |   9.58 |  12.41 |
| JS frame callback (CPU) | 3601 |   0.06 |   0.00 |   0.20 |   1.60 |
| frame interval (rAF to rAF) | 3600 |   8.33 |   8.30 |   9.40 |   9.50 |

- Frames slower than 16.7 ms (interval): **0** of 3600

Gate: GPU avg ≤ 8 ms → **PASS** · no frame > 16.7 ms → **PASS** (GPU max 12.41 ms, interval max 9.50 ms)
