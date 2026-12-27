#!/usr/bin/env bash
# Ambos GLB salen de la misma receta. Verifica sus diferencias con node src/control.mjs.
set -euo pipefail
cd "$(dirname "$0")/.."
export ALSOFT_DRIVERS=null OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=2
export SAMPLES=${SAMPLES:-20} OUTPUT_DIR=comprobaciones
function renderizar_falda() {
  blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t "${HILOS:-2}" \
    --python-exit-code 1 --python src/camaras.py -- "$@"
}
mkdir -p vistas
for i in antes despues; do
  archivo=modelo/Atelier.glb
  if [[ "$i" = antes ]];then archivo=comprobaciones/Control.glb;fi
  RENDER_NAME="carrera-$i" PANEL_WIDTH=1.05 CLIPS='Run@12,Run@21,Run@12,Run@21,Run@12,Run@21' \
    renderizar_falda "$archivo" body .68 .982 480 0 0 90 -90 180 180
  cp "comprobaciones/carrera-$i.png" "vistas/falda-$i.png"
done
RENDER_NAME=mangas PANEL_WIDTH=1.20 CLIPS='Idle@10,Walk@9,Run@12,Run@21,Wave@32,Wave@32' \
  renderizar_falda modelo/Atelier.glb body .63 1.29 420 0 30 142 -142 0 180
