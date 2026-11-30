#!/bin/sh
# Dev helper: stack the reference above a render (downscaled), plus matching 1:1 face crops side by side.
#   tools/cmp.sh render.png out-prefix
cd "$(dirname "$0")/.." || exit 1
ffmpeg -loglevel error -y -i reference.png -i "$1" -filter_complex "[0]scale=1280:-1[a];[1]scale=1280:-1[b];[a][b]vstack" -q:v 3 "$2-full.jpg"
ffmpeg -loglevel error -y -i reference.png -i "$1" -filter_complex "[0]crop=1012:1012:1196:330,scale=800:-1[a];[1]crop=880:880:1040:287,scale=800:-1[b];[a][b]hstack" -q:v 3 "$2-face.jpg"
