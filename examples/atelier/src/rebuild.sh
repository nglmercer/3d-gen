#!/usr/bin/env bash
# Run after npm ci, scripts/setup-assets.ts and npm ci --prefix examples/atelier/visor.
set -euo pipefail
cd "$(dirname "$0")/../../.."
D=examples/atelier
pattern=0
scene=0
verify=0
function usage_aster() {
  cat <<'HELP'
bash examples/atelier/src/rebuild.sh [--from-source] [--blend] [--check]
  By default, read the checked-in Camelia pack and rebuild both characters,
  their automatic-weight controls and the offline comparison viewer.
  --from-source   Rebuild the pack, Patrones.blend and paint-ready Pintura.blend.
  --blend         Build and reopen both Aster.blend and Aster-fisica.blend.
  --check         Match the new bytes to the published validation and fit reports.
This writes local example outputs. Back up any manual changes first.
HELP
}
for opt in "$@"; do
  case "$opt" in
    --from-source) pattern=1 ;;
    --blend) scene=1 ;;
    --check) verify=1 ;;
    -h|--help) usage_aster; exit 0 ;;
    *) usage_aster >&2; exit 2 ;;
  esac
done
if [[ ! -f public/assets/base.pack || ! -f node_modules/tsx/package.json ||
      ! -f "$D/visor/node_modules/esbuild/package.json" ]]; then
  echo 'Run the three setup commands in examples/atelier/README.md first.' >&2
  exit 1
fi
export ALSOFT_DRIVERS=null OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
blender_cmd=(blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t "${HILOS:-2}" --python-exit-code 1)
if ((pattern || scene)); then command -v blender >/dev/null || { echo 'Blender is required for this option.' >&2; exit 1; }; fi
mkdir -p "$D"/{modelo,comprobaciones}
if ((pattern)); then
  node --import tsx "$D/src/moldes.mts"
  "${blender_cmd[@]}" --python "$D/src/patron.py"
  "${blender_cmd[@]}" --python "$D/diagnostico/costuras.py"
  node --import tsx "$D/src/ara.mts" --construir
  "${blender_cmd[@]}" --python "$D/src/pintura.py"
  "${blender_cmd[@]}" --python "$D/src/pintura.py" -- --check
else
  node --import tsx "$D/src/ara.mts"
fi
node --import tsx "$D/src/ara.mts" --control
node --import tsx "$D/src/ara.mts" --lirio
node --import tsx "$D/src/ara.mts" --lirio --control
if ((verify)); then node "$D/src/resumen.mjs" --check; fi
node "$D/visor/compilar.mjs"
if ((verify)); then node "$D/src/comprobar_fisica.mjs"; fi
if ((scene)); then
  "${blender_cmd[@]}" --python "$D/src/escena.py"
  "${blender_cmd[@]}" "$D/modelo/Aster.blend" --python "$D/src/comprobar_blend.py"
  "${blender_cmd[@]}" --python "$D/src/escena.py" -- --fisica
  "${blender_cmd[@]}" "$D/modelo/Aster-fisica.blend" --python "$D/src/comprobar_blend.py" -- --fisica
fi
echo "Open $D/Ver.html to inspect the GLB and its control offline."
