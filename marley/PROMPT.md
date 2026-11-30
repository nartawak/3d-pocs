Build a real-time 3D charcoal portrait that runs in the browser, matching the reference image `./reference.png` (2944×1648, in this folder — open it and study it before writing any code). It only needs to look beautiful and react to my mouse: the head turns and the eyes follow the cursor.

![Reference image](./reference.png)

PRIORITIES (in this order when they conflict)
1. Visual quality and fidelity to the reference image
2. Stable frame pacing at the target spec
3. Small bundle size

CONSTRAINTS
- No Three.js/Babylon.js or other engines.
- WebGL 2 rendered (no WebGPU, no 2D canvas, no CSS/SVG tricks for the drawing itself).
- Everything procedural: no texture/model/image files, and `reference.png` is a visual target only: it must NOT be embedded, loaded or sampled by the page. The head is real 3D geometry (mesh or SDF), not a flat picture being warped. Deliverable is a single self-contained index.html. Report minified size.
- Zero per-frame JS allocations (no GC stutter). Preallocate all buffers.

TARGET
- macOS, Chrome (latest), Apple M1 Max, 100–120 Hz display
- High definition: native device-pixel-ratio rendering up to 2560×1440 internal resolution. GPU frame time ≤ 8 ms average, no frame > 16.7 ms during a scripted 30 s mouse sweep.
- Must stay crisp when the window is resized or moved to another display (re-create targets on resize only, never per frame).

SCENE (reproduce the reference at rest)
- Subject: a man's head and neck, three-quarter frontal, chin slightly raised, head slightly tilted; long, thick, unruly hair forming a wide dark mass around the face; heavy brows, broad nose, full closed lips, thin moustache and scruffy goatee; heavy-lidded, downcast eyes.
- Framing: 16:9, head slightly right of centre, hair nearly touching the top edge, neck and shoulders dissolving into the paper at the bottom.
- Medium: charcoal / dry-brush ink on warm cream paper (≈ #EDDCBF) with near-black warm ink (≈ #1B1713). Monochrome sepia, no other colours.
- Light from the upper right: lit skin disappears into bare paper; shadows (eye sockets, under nose, under lip, under chin, left cheek) are dense black broken by paper grain.
- Texture: ragged stippled edges between light and dark, fine horizontal hatch lines inside dark areas, thin white scratches crossing the darks in random directions, vertical white drips through the hair.
- Around the head: thin scribbled pencil lines radiating from the hair (dense short curls near the silhouette, long near-straight flyaways reaching far left, large sweeping arcs above), soft grey smudge clouds (strongest upper right), powder speckle and a few ink splatters.
- The paper, grain, scratches and splatters stay fixed to the page; the drawing moves underneath them.

INTERACTION
- The head rotates (yaw, pitch, a little roll) toward the cursor position on the page, smoothly damped, pivoting at the neck; the neck and shoulders stay put.
- The eyes lead the head: irises/pupils track the cursor faster and further than the head, eyelids follow the vertical gaze, occasional blinks.
- Hair strands and scribble lines follow the head with inertia (tips lag behind), plus a subtle idle sway and breathing.
- With no pointer activity for a few seconds, the portrait eases back to the reference pose (eyes closing, chin raised). Touch works like the mouse.
- No UI, no text overlay, no pointer lock.

VERIFICATION
- Visual critic: a separate subagent that sees ONLY your renders and `./reference.png`, never your code or reasoning. Give it 6 fixed poses (rest pose, cursor at centre, far left, far right, top, bottom-right), rendered at 2560×1440 in GPU-accelerated Chrome, plus a short recording of a mouse sweep to catch shimmer, aliasing, popping, banding and uncanny eye/eyelid motion. It returns prioritized, concrete defects, including likeness and style gaps versus the reference. Iterate until it reports nothing above "minor".
- Performance: GPU timer queries (EXT_disjoint_timer_query_webgl2) plus a frame-time log from the scripted mouse sweep. Report average, 99th percentile and max.

DONE WHEN: both verification gates pass. Deliver index.html, the bundle size, the perf report and the critic's final review.
