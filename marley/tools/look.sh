#!/bin/sh
# Dev helper: build the dev page, capture the rest pose in the requested debug views, downscale for review.
#   tools/look.sh "0 1 2" [poses]
cd "$(dirname "$0")/.." || exit 1
node tools/build.mjs --dev dev.html || exit 1
for v in ${1:-0}; do
  node tools/capture.mjs --file=dev.html --out=verification/dev/v$v --poses=${2:-rest} --hash=v=$v 2>&1 | grep -v renderer
  for f in verification/dev/v$v/*.png; do case "$f" in *-s.png) ;; *) sips -Z 1600 "$f" --out "${f%.png}-s.png" >/dev/null;; esac; done
done
