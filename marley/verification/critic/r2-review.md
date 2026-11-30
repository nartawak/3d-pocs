# Critic review — round 2

Independent (fresh) subagent, given only `critic/r2/`. Coordinates are in the 2560×1440 render space.

**Verdict.** Technically clean and the interaction works, but at rest it does not yet read as the reference artwork. Composition, paper colour, head tilt and the broad light/shadow layout are right, and motion is smooth with no flicker or popping. The render is still a hard two-tone image where the reference is soft charcoal with continuous greys; the face reads as a smooth mask in a hood; the hair is a sand-like stipple cloud with straight spikes; the lower third adds a coiled "beehive" neck and a hatched shoulder slab; some turned poses break the face or the eyes. No blockers, several majors.

## Defects

1. **MAJOR — Medium is two-tone, not charcoal.** ~38 % of face pixels in one dark bin, ~30 % at paper tone, under 8 % in each mid-tone bin. Target: continuous greys with soft smudged transitions, darkest accents only in the cores, dry-brush streaks and canvas weave inside the darks, short cross-hatching in two or three directions instead of one hatch direction everywhere.
2. **MAJOR — Face likeness (mask / hooded statue).** Solid black arc outlining the forehead; right brow merged into a slab; closed eyes as thin clean arcs; nose too small and narrow; mouth ~45 px too high with thin lips; moustache as two small dabs; jaw shadow a flat block with a hard vertical edge.
3. **MAJOR — Hair is a stipple cloud, not brushed locks.** No solid dark mass over the forehead; no directional strokes; dense hair running off the top edge; hair interior does not convey head rotation; in the far-right pose a ~1100 px featureless cloud.
4. **MAJOR — Lower third.** A coiled lump of concentric bands, black blobs under it in the far-left pose, a hard-edged hatched shoulder wedge. Target: a soft dark smudge under the chin, a few dry-brush strokes at lower left, everything dissolving into paper, no shoulder line.
5. **MAJOR — Face breaks down in strongly turned poses.** Forehead becomes a separate "cap" lobe with a hard outline; in the bottom-right pose the eyes read as wedges under one straight lid line; nose bulbous; far eye lost in hatch at far right.
6. **MAJOR — Wisps are straight radial spikes**, many thick, soft and grey. Target: hair-thin, crisp, near-black, long curved sweeps and arcs, two or three long wavy near-horizontal strands reaching the left edge, fine ink speckle along them.
7. **MAJOR — Eyes go blank when looking up** (bright dot inside the pupil).
8. MINOR — Shading hatch is fixed to the page (by design; subtle).
9. MINOR — Dashed, perfectly horizontal ruler-straight strokes.
10. MINOR — Near-perfect loop scribbles at lower right and across the forehead.
11. MINOR — Background washes: upper-right too blotchy/dark; left wash too low and cloud-like.
12. MINOR — Chalk drips are hairlines instead of broad chalky drips; splatter sparse.

## Works well (do not regress)

Paper colour essentially exact and overall mean tone close; framing (nose tip within ~10 px), head tilt, three-quarter turn, closed-eye rest pose; light pattern; motion stability (no pops, flicker or shimmer, stable grain, cleanly anti-aliased strands with plausible inertia); eyes leading the head, lids tracking the gaze, natural blink; alive eyes in centre and left poses; return to rest ~3.4 s after the last input with eyes closing first; ink drop with its tail; thin white scratches.

**HIGHEST SEVERITY: MAJOR — BLOCKER 0, MAJOR 7, MINOR 5**
