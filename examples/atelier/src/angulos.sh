#!/usr/bin/env bash
# Verificar la dirección de tres cuartos con una cámara ortográfica de escala fija.
set -euo pipefail
D=examples/atelier
mkdir -p out
git show a7d6edf2c7ecfa340683d06983bd8c280ac10718:examples/atelier/modelo/cuatro-vistas.png > out/aster-v1.png
export CLIPS=Reference@0
for k in {1..12}; do CLIPS=${CLIPS},Reference@0; done
OUTPUT_DIR=out RENDER_NAME=aster-cameras PANEL_WIDTH=.408 SAMPLES=6 \
  blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t "${HILOS:-2}" \
    --python-exit-code 1 --python "$D/src/camaras.py" -- "$D/modelo/Atelier.glb" body 1.79 .84 812 \
    22 24 26 28 30 32 34 36 37 38 40 42 44
node "$D/diagnostico/registro.mjs" out/aster-cameras.png
