# Allocation check

Un-instrumented page, 2560×1440, 121 Hz. After a forced GC, the JS heap is read before and after a 5 s window in which
frames keep rendering (head easing, blink, idle sway, return to rest) and no input arrives.

| window | heap before (bytes) | heap after | delta | per frame |
|---|---|---|---|---|
| 1 | 15101402 | 15118014 | 16612 | 27.5 B |
| 2 (one-off: JIT tier-up) | 15094726 | 15927202 | 832476 | 1378.0 B |
| 3 | 15109014 | 15117914 | 8900 | 14.7 B |
| 4 | 15113478 | 15122434 | 8956 | 14.8 B |
| 5 | 15124974 | 15154346 | 29372 | 48.6 B |
| 6 | 15145374 | 15154662 | 9288 | 15.4 B |

Most windows sit at ~15 bytes per frame, which matches one heap number per frame: the timestamp the browser creates for
every requestAnimationFrame callback. Some windows are higher (up to ~50 B/frame); the cause was not identified. The page's own
frame code is written to allocate nothing (state in preallocated typed arrays, uniforms uploaded from preallocated
Float32Arrays, no closures/arrays/objects created per frame).
