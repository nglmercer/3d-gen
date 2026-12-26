#!/usr/bin/env bash
# Run from 3d-gen after preparing the character assets. Writes the example GLBs and reports.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
export ALSOFT_DRIVERS=null OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2
function check_blender() {
  local module="$1"
  shift
  blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t 2 \
    --python-exit-code 1 --python "$here/src/$module.py" -- "$@"
}
if [[ ! -f src/core/looks/anime/index.ts || ! -f node_modules/tsx/package.json ]]; then
  printf '%s\n' "Run this script from the Ara checkout with the anime option and dependencies installed." >&2
  exit 1
fi
mkdir -p "$here"/{modelo,comprobaciones}
node --import tsx "$here/src/ara.mts" --control
node --import tsx "$here/src/ara.mts"
check_blender caida "$here/comprobaciones/Control.glb" "$here/comprobaciones/falda-antes.json"
check_blender caida "$here/modelo/Atelier.glb" "$here/comprobaciones/falda-despues.json"
node --import tsx "$here/src/motores.mts" --control
node --import tsx "$here/src/motores.mts" --capas
check_blender capas
node "$here/src/control.mjs"
