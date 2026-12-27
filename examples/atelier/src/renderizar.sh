#!/usr/bin/env bash
# Láminas de control sin modificar la geometría ni los materiales del modelo.
set -euo pipefail
cd "$(dirname "$0")/.."
export ALSOFT_DRIVERS=null OPENBLAS_NUM_THREADS=1
export SAMPLES=${SAMPLES:-24}
renderizar_aster() {
  blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t "${HILOS:-3}" \
    --python-exit-code 1 --python src/camaras.py -- "$@"
}
pose='Reference@0,Reference@0,Reference@0,Reference@0'
PANEL_WIDTH=.408 RENDER_NAME=cuatro-vistas CLIPS="$pose" renderizar_aster modelo/Atelier.glb body 1.790 .84 1160 0 37 90 180
RENDER_NAME=rostro CLIPS="$pose" renderizar_aster modelo/Atelier.glb face .377 1.52 640 0 37 90 180
RENDER_NAME=movimiento CLIPS='Idle@10,Walk@9,Run@3,Wave@32' renderizar_aster modelo/Atelier.glb body 1.91 .895 940 0 34 88 16
RENDER_NAME=retrato OUTPUT_DIR=vistas CLIPS='Reference@0' renderizar_aster modelo/Atelier.glb body 1.79 .84 1060 0
PANEL_WIDTH=.408 RENDER_NAME=lirio CLIPS="$pose" renderizar_aster modelo/Lirio.glb body 1.790 .84 1160 0 37 90 180
if [[ ${SOLO_UNIFORME:-0} = 0 && -f modelo/Aster.glb && -f modelo/Humano.glb ]]; then
  RENDER_NAME=anime OUTPUT_DIR=vistas renderizar_aster modelo/Aster.glb face .367 1.548 620
  RENDER_NAME=humano OUTPUT_DIR=vistas renderizar_aster modelo/Humano.glb face .367 1.548 620
fi
