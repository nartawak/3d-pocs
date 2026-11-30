Build a real-time fantasy citadel scene that runs in the browser. It only needs to look beautiful and let me fly a free camera through the air along and around the castle, and look at it from any distance, from the far silhouette down to arm's length from a wall.

REFERENCE
- reference.png (next to this file) is the art direction: architecture, materials, palette, light, mood and sense of scale. Study it before designing anything.
- It is a portrait concept image and the build targets a landscape viewport. Match what the place is, not the exact framing. The world must also hold up from every angle the image doesn't show: behind the great arch, on top of the citadel, down in the town streets.
- Reference only: nothing from it may be embedded, sampled or traced in the deliverable.

PRIORITIES (in this order when they conflict)
1. Visual quality, including close-up detail
2. Stable frame pacing at the target spec
3. Small bundle size

CONSTRAINTS
- No Three.js/Babylon.js or other engines.
- WebGPU rendered.
- Everything procedural: no texture/model files. Deliverable is a single self-contained index.html. Report minified size.
- Zero per-frame JS allocations (no GC stutter). Preallocate all buffers.

TARGET
- Windows 11 25H2, Chrome 157, RTX 5070 Ti, Ryzen 7800X3D, 180 Hz monitor
- 2560×1440 at full resolution. GPU frame time ≤ 11 ms average, no frame > 16.7 ms during a scripted 60 s fly-through.

SCENE
A deep limestone river gorge on a clear late afternoon, with a colossal white-marble citadel built into and across it. Indicative scale: gorge ≈ 1.5 km long, great arch span ≈ 150 m with its crown ≈ 250 m above the river, tallest spires ≈ 400 m, town houses 6–10 m.
- The great arch: one gigantic semicircular arch bridging the gorge between two tower massifs, with a deeply coffered soffit, moulded archivolts, corbelled turrets along its flanks, and a colonnaded gallery running across the top
- The citadel above and beside it: stacked palace tiers, ribbed domes on drums, lanterns, needle spires, bartizans, balustraded terraces, climbing far higher than the arch
- Cliff palaces: tall façades fused with the left cliff, superimposed orders of columns and pilasters, arched windows, loggias, cornices, balconies, rock breaking through between them
- Second gate: a smaller triumphal-arch viaduct deeper in the gorge, balustraded, crowned with a pedimented pavilion, sky visible through its opening
- Hillside town: hundreds of small pale-stone houses with terracotta roofs cascading down both slopes, punctuated by domed rotundas and churches, stairs and retaining walls
- Stone bridge on arches at the foot of the town, a broad waterfall dropping behind it into the river, with billowing mist
- River: calm, reflective, turquoise in the shallows, mirroring citadel and sky; ripples, foam below the falls, sandy banks, small sailing boats
- Cliffs: stratified, fractured warm limestone with ledges and overhangs; a dark cave mouth and rock overhang framing the starting view; worn stone steps and grass at its floor
- Vegetation: dense dark-green shrubs, trees and hanging ivy on every ledge, slope and terrace, spilling over the masonry
- Sky: deep saturated blue, towering sunlit cumulus, slow drift
- Animated life: drifting clouds, waterfall and mist, water ripples, wind in the foliage, bird flocks circling the spires, boats moving on the river, dust motes in the light shafts
- World: bounded, but the boundaries can't be visible from the starting area or from anywhere along the fly-through, including from the top of the citadel

DETAIL (the bar is very high)
- Detail must hold at every distance the camera can reach. No surface may turn flat, blurry or generically noisy when approached to 1 m.
- Architectural detail is real form that catches light and casts shadow, not a colour pattern: column fluting, capitals and bases, entablatures, dentils, coffers, balusters, window surrounds, masonry courses and joints, roof tiles, chipped edges, rain streaks and weathering.
- It must be composed like architecture: aligned bays, consistent orders, rhythm with variation, clear hierarchy from massing down to ornament. No random greebles.
- Rock and vegetation carry the same range: bedding and fractures down to pebbles, canopies down to leaf clumps.
- LOD transitions are invisible: no popping, and distant fine detail (sub-pixel balusters, coffers, tiles, foliage) must stay stable in motion, without shimmer or moiré.

LIGHT
- Low warm sun, hard long shadows, strong contrast between the dark back-lit cave frame and the blazing marble
- Shadows across the whole view range, stable in motion; contact shadow and ambient occlusion in recesses (coffers, colonnades, window reveals)
- Warm bounce light in shadowed stone, cool sky fill, aerial perspective with distance
- Light shafts through the great arch, the cave mouth and the waterfall mist
- HDR pipeline with filmic tonemapping; no banding in the sky gradient

CONTROLS
WASD move, mouse look (pointer lock), Q/E up/down, Shift to accelerate. Base speed suited to the scale of the place. The camera starts inside the cave mouth, on the framing of the reference, and cannot pass through solid geometry.

FLY-THROUGH
One deterministic 60 s spline path, no cuts, used for both verification gates: out of the cave mouth, low over the river past the boats, over the bridge and through the waterfall mist, up the cliff-palace façade at about 3 m from the wall, through the great arch just under the coffered soffit, around the domes and spires at the summit, then a long dive back down the gorge to the second gate.

VERIFICATION
- Visual critic: a separate subagent that sees ONLY your renders and reference.png, never your code or reasoning. Give it 6 fixed camera poses, rendered at 2560×1440 in GPU-accelerated Chrome, plus a short recording of the fly-through to catch shimmer, aliasing, popping and banding. The poses: (1) the starting view matching the reference, (2) a façade at about 2 m, (3) under the great arch looking up into the coffers, (4) from above the summit looking down the gorge, (5) town, bridge and waterfall at mid distance, (6) at water level across the reflections. It judges fidelity to the reference, close-up detail and motion stability, and returns prioritized, concrete defects. Iterate until it reports nothing above "minor".
- Performance: GPU timestamp queries plus a frame-time log from the scripted fly-through. Report average, 99th percentile and max.

DONE WHEN: both verification gates pass. Deliver index.html, the bundle size, the perf report and the critic's final review.
