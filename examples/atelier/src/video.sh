#!/usr/bin/env bash
# Tomas reales de Atelier.glb con cámaras y acciones de Blender. Película muda de 14 s.
set -euo pipefail
cd "$(dirname "$0")/.."
export ALSOFT_DRIVERS=null OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS="${OMP_NUM_THREADS:-2}"
export LIMPIAR="${LIMPIAR:-0}" MUESTRAS="${MUESTRAS:-40}" ANCHO="${ANCHO:-864}"
# Se puede dividir la tarea en 14 lotes de un segundo con --lote 1..14.
# Usar --unir al terminar o ejecutar sin argumentos para completar lo que falte.
inicio=0
fin=336
case "${1:-}" in
  --lote)
    [[ $# == 2 && $2 =~ ^([1-9]|1[0-4])$ ]] || { echo 'Elige un lote del 1 al 14' >&2; exit 2; }
    inicio=$(( ($2-1) * 24 ))
    fin=$((inicio+24))
    ;;
  --unir) inicio=$fin ;;
  '') ;;
  *) echo 'Uso: video.sh [--lote N | --unir]' >&2; exit 2 ;;
esac
# Cada conjunto de parámetros tiene su propio caché de fotogramas.
key=$( { sha256sum modelo/Atelier.glb src/escena.py; printf '%s %s %s' "$ANCHO" "$MUESTRAS" "$LIMPIAR"; } | sha256sum | cut -c 1-16)
folder="${CACHE_VIDEO:-./renders}/$key"
mkdir -p "$folder"
for ((i=inicio; i<fin; i+=24)); do
  printf '\nFotogramas %d a %d de 336\n' "$((i+1))" "$((i+24))"
  blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t "${HILOS:-3}" \
    --python-exit-code 1 --python src/escena.py -- --fotogramas "$folder" "$i" "$((i+24))"
done
if [[ ${1:-} = --lote ]]; then exit 0; fi
ffmpeg -hide_banner -loglevel error -y -xerror -framerate 24 -start_number 0 -i "$folder/%04d.png" \
  -frames:v 336 -an -c:v libx264 -crf 16 -threads "${HILOS:-3}" -pix_fmt yuv420p -preset medium -movflags +faststart "$folder/Aster.mp4"
count=$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of default=nw=1:nk=1 "$folder/Aster.mp4")
[[ "$count" = 336 ]]
ffmpeg -hide_banner -v error -xerror -i "$folder/Aster.mp4" -f null -
cp "$folder/Aster.mp4" modelo/Aster.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,duration,nb_frames modelo/Aster.mp4
