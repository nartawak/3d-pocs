# Visual critic rounds

Each round `rN/` holds exactly what the independent critic was given: `reference.png`, the six fixed poses
(2560×1440, GPU-accelerated Chrome), the sweep recording (`sweep.mp4` + full-resolution frames) — nothing else.
`rN-review.md` is the critic's report for that round.

Status: rounds 1 and 2 both ended with MAJOR findings (see the reviews). Round 3 was stopped before it reported, and the
build changed after rounds 1–2, so **the final `index.html` has no critic review** — the visual gate is not passed.
Sweep frames of rounds 1–2 were deleted to save disk space (poses and `sweep.mp4` are kept).
`../renders/` and `../poses-overview.jpg` are the six poses of the final build.

> The images and videos (`rN/`, `../renders/`, `../poses-overview.jpg`) are not versioned in Git (see `.gitignore`).
> Regenerate the final poses and the sweep with `npm run capture -- --sweep` (output in `../renders/`).
> Lighter 1600 px copies of the six final poses are kept in [`../../screenshots/`](../../screenshots).
