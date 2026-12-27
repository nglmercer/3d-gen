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
for actor in Atelier Lirio; do
  flags=()
  dest="$here/comprobaciones"
  control="$dest/Control.glb"
  if [[ $actor = Lirio ]]; then
    flags=(--lirio)
    control="$dest/Control-Lirio.glb"
    dest="$dest/lirio"
  fi
  mkdir -p "$dest"
  node --import tsx "$here/src/ara.mts" --control "${flags[@]}"
  node --import tsx "$here/src/ara.mts" "${flags[@]}"
  check_blender caida "$control" "$dest/falda-antes.json"
  check_blender caida "$here/modelo/$actor.glb" "$dest/falda-despues.json"
  node --import tsx "$here/src/motores.mts" --control "${flags[@]}"
  node --import tsx "$here/src/motores.mts" --capas "${flags[@]}"
  check_blender capas "${flags[@]}"
  node "$here/src/control.mjs" "--${actor,,}"
done
# Aislar la respuesta del motor con la caché de posiciones de ambos cuerpos.
python3 -B "$here/diagnostico/empuje.py" > "$here/diagnostico/empuje.json.tmp"
mv "$here/diagnostico/empuje.json.tmp" "$here/diagnostico/empuje.json"
