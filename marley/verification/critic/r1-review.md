# Critic review — round 1

Independent subagent, given only `critic/r1/` (reference + 6 poses + sweep). Coordinates are in the 2560×1440 render space.

**Verdict.** The piece runs and has no rendering failure, but it does not yet reproduce the reference at rest. The interaction works (head and eye tracking, saccade on the flick, blink, return to rest). The reference is a continuous-tone charcoal drawing; the render is a hard two-tone stencil with a stippled fringe. The face reads as a different, narrower, mask-like head with a black void where the nose should be. The hair reads as lumpy stippled boulders, and the head floats in a round halo with no bust. The open eyes are smooth-shaded CG eyeballs in a different style from the rest of the drawing and look startled.

## Defects

1. **MAJOR — Bitonal stencil instead of charcoal tone.** Flat cream / flat near-black with a 1 px stipple fringe, no hatching, large flat black fills (neck, strip left of the face, hair cores). Target: continuous greys, shadows built from directional cross-hatch, darks always broken by texture, no flat fill larger than ~60 px.
2. **MAJOR — Face structure and likeness.** Nose not drawn (black patch); forehead a narrow pointed arch (~220 px instead of ~360 px); right brow / eye / cheek swallowed by hair; brows are flat bars fused with the socket; moustache and beard missing as texture; net effect a long, narrow, gaunt mask instead of a broad, serene face.
3. **MAJOR — Hair mass.** Big rounded lobes of uniform mid-grey stipple separated by black cracks; when the head turns right the left lobe becomes a detached boulder. Target: a dark dry-brushed mass of long directional strokes swept up-left, dissolving into scribble, staying one mass attached to the head.
4. **MAJOR — Composition.** Floating head, no bust (drawing ends at y≈1300); disc-shaped stipple halo instead of an irregular smoky wash rising to the top-right corner; left smudge too faint.
5. **MAJOR — Open eyes.** Smooth 3D eyeballs (wrong medium), lids too wide open (staring), iris jammed into the corner at far-left, comb-like stripes and a pale lens-shaped patch over the viewer's-right eye.
6. **MAJOR — Closed eyes at rest.** A single hard uniform line on a pale bulging lid; during closing the right bar extends onto the nose bridge. Target: deep dark hatched sockets, small light lid patch, soft tapered drooping seam.
7. **MAJOR — Popping shapes on the face in motion.** White blob at the nose tip appearing/disappearing, a black comma-shaped hole in the lit nose during left turns, shadow shapes snapping.
8. MINOR — Stipple sizzle in the hair during motion (3–8 % of pixels flip per frame; stable at rest); hair has no internal strokes travelling with the head.
9. MINOR — Long strands on the left: thin, low-contrast, ruler-straight spokes, some regularly dashed. Target: 8–12 bold, tapered, gently curved strokes sweeping left / down-left.
10. MINOR — White scratches: evenly scattered same-width needles; drips are short capsules with a zig-zag pattern.
11. MINOR — Soft airbrushed grey blot under the right eye (reads as a bruise).
12. MINOR — Splatter: four neat round dots almost in a line.
13. MINOR — Paper: uniform pepper dots over the whole page including corners; paper slightly paler/yellower than the reference.

## Works well (do not regress)

Framing and head scale/position; dense curved scribble at the upper-left hair edge, cleanly anti-aliased thin lines; paper colour and warm sepia-black ink; stippled dissolving outer edge; the mouth; head and eye direction in all poses; eye re-targeting in ~2 frames on the flick with the head following smoothly; well-timed blink (~160 ms); static image when idle (no boiling); smooth return to rest; smooth strand motion; no banding, no glitches at the page edges.

**HIGHEST SEVERITY: MAJOR — BLOCKER 0, MAJOR 7, MINOR 6**
