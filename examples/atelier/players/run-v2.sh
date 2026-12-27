#!/usr/bin/env bash
# Run from any directory in a checkout with the complete Atelier example and local assets.
set -euo pipefail
cd "$(dirname "$0")"/../../..
dir=examples/atelier/players
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 GOMAXPROCS=1 LP_NUM_THREADS=1
unset PLAYERS
draft=()
if [[ $# -eq 1 && $1 == --draft ]]; then
    draft=(--draft)
elif [[ $# -ne 0 ]]; then
    echo 'Usage: bash examples/atelier/players/run-v2.sh [--draft]' >&2
    exit 2
fi
blenderArgs=(-b --factory-startup --offline-mode --disable-autoexec -t 1 --python-exit-code 1 --python)
bash "$dir/control.sh"
node --import tsx "$dir/v2.mts" "${draft[@]}"
# Separate Chromium lifetimes bound memory during the float32 readbacks.
PLAYERS=builder node "$dir/web.mjs" --v2
PLAYERS=three,cost node "$dir/web.mjs" --v2
node "$dir/web.mjs" --v2 --feedback Atelier
node "$dir/web.mjs" --v2 --feedback Lirio
blender "${blenderArgs[@]}" "$dir/blender.py" -- --v2
blender "${blenderArgs[@]}" "$dir/feedback.py" --
python3 -B "$dir/report.py" --v2
node "$dir/verify.mjs" --v2 --with-models "${draft[@]}"
