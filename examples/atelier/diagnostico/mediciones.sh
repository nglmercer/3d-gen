#!/usr/bin/env bash
# Medir los artefactos existentes sin llamar a los exportadores de la entrega.
set -euo pipefail

ayuda() {
  cat <<'FIN'
Uso desde la raíz de 3d-gen
  bash examples/atelier/diagnostico/mediciones.sh --todo [--plan]
  bash examples/atelier/diagnostico/mediciones.sh --capas --superficies --mangas [--rapido]
  bash examples/atelier/diagnostico/mediciones.sh --patron --pintura --rostro --informe

Combina los módulos que necesites. Se ejecutan una vez y en este orden.
  --patron        Cortes, costuras del OBJ, paquete, materiales y controles
  --capas         Esclavina, guantes y trayectoria de la corrección del visor
  --superficies   Cordón, autocruces, forro y faldones en 204 poses e inercia
  --mangas        Manga y adornos de Atelier, ambos cuerpos con Cheer y control
  --pintura       Ida y vuelta del PNG y marcas en Three.js y Blender
  --rostro        Siluetas y rasgos de las cuatro láminas, sin renderizar
  --informe       Validación Khronos de los cuatro GLB, Informe.html y prueba web
  --todo          Todos los módulos completos
  --plan          Muestra las órdenes sin crear archivos ni ejecutar pruebas
  --rapido        Solo con --capas, --superficies o --mangas. Sondea la capa,
                  el cordón y los faldones en pocas poses o las axilas con Cheer.
                  Guarda los JSON en out/sondeo.XXXXXXXX. La capa imprime en consola.

Las mediciones completas sustituyen los informes derivados en diagnostico y
comprobaciones. Los modelos, las recetas, el paquete y las láminas se leen.
Requiere el checkout con las dependencias de Node, public/assets y los artefactos
del ejemplo. Según el módulo se usan Python 3 con NumPy, Blender sin conexión
(BLENDER, HILOS=1) y Chromium de Playwright instalado para el visor.
Los informes de movimiento y las vistas se preparan por separado con src/check.sh
y src/renderizar.sh. Si cambió la lámina, ejecuta src/angulos.sh tras --rostro.
Para cotejar la entrega ejecuta node examples/atelier/src/resumen.mjs --check.
Si estás preparando una entrega nueva, genera antes su resumen sin --check.
FIN
}

error() { printf '%s\n' "$*" >&2; exit 2; }
if (( ! $# )); then ayuda; exit 0; fi
patron=0 capas=0 superficies=0 mangas=0 pintura=0 rostro=0 informe=0 rapido=0 plan=0
for arg in "$@"; do
  case "$arg" in
    --todo) patron=1 capas=1 superficies=1 mangas=1 pintura=1 rostro=1 informe=1 ;;
    --patron) patron=1 ;;
    --capas) capas=1 ;;
    --superficies) superficies=1 ;;
    --mangas) mangas=1 ;;
    --pintura) pintura=1 ;;
    --rostro) rostro=1 ;;
    --informe) informe=1 ;;
    --rapido) rapido=1 ;;
    --plan) plan=1 ;;
    -h|--help|--ayuda) ayuda; exit 0 ;;
    *) error "Opción desconocida $arg. Consulta --ayuda." ;;
  esac
done
(( patron || capas || superficies || mangas || pintura || rostro || informe )) || error 'Selecciona un módulo o --todo.'
if (( rapido && (patron || pintura || rostro || informe) )); then
  error '--rapido solo admite --capas, --superficies y --mangas.'
fi

unset CDPATH ASTER_SHOTS
cd -- "$(dirname -- "$0")/../../.."
D="$PWD/examples/atelier"
G="$D/diagnostico"
M="$D/modelo"
C="$D/comprobaciones"
export BLENDER="${BLENDER:-blender}" HILOS="${HILOS:-1}" ATELIER="$D"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1 ALSOFT_DRIVERS=null
blender=("$BLENDER" -b -noaudio --factory-startup --offline-mode --disable-autoexec -t "$HILOS" --python-exit-code 1 --python)
bodies=(Atelier Lirio)
controls=("$C/Control.glb" "$C/Control-Lirio.glb")

inputs() {
  local path
  for path in "$@"; do
    [[ -f $path && -r $path ]] || error "Falta el archivo de entrada $path."
  done
}
if (( ! plan )); then
  if (( patron || capas || superficies || mangas || pintura || informe )); then inputs "$M/Atelier.glb"; fi
  if (( capas || superficies || mangas || informe )); then inputs "$M/Lirio.glb"; fi
  if (( superficies || informe )); then inputs "${controls[@]}"; fi
  if (( patron || mangas || pintura )); then inputs "$D/pack/Aster.ara-pack.json" "$M/Atelier.params.json"; fi
  if (( patron || mangas )); then inputs "$D/pack/origen/uniforme.obj"; fi
  if (( patron )); then inputs "$D/pack/molde/mujer.obj" "$D/src/costuras.json"; fi
  if (( mangas || pintura )); then inputs "$M/Lirio.params.json"; fi
  if (( capas && ! rapido )); then inputs "$M/Atelier.ara-cloth.json"; fi
  if (( rostro )); then inputs "$D/referencias/Aster.png" "$D/referencias/Rostro.png" "$M/cuatro-vistas.png" "$M/rostro.png"; fi
  if (( capas || patron || pintura )); then
    [[ $HILOS =~ ^[1-9][0-9]*$ ]] || error 'HILOS debe ser un entero positivo.'
    command -v "$BLENDER" >/dev/null || error "No se encuentra Blender en $BLENDER."
  fi
fi

run() {
  printf ' %q' "$@" >&2
  printf '\n' >&2
  if (( ! plan )); then "$@"; fi
}

# Los ensayos con Cheer escriben out/mangas-*.glb en el directorio de trabajo.
# Aislarlos bajo la raíz mantiene la resolución de tsx sin tocar archivos previos.
work="$PWD/out/mediciones.XXXXXXXX"
dest="$G"
if (( superficies || mangas || pintura )); then
  if (( ! plan )); then
    mkdir -p out
    work=$(mktemp -d "$work")
    trap 'rm -rf -- "$work"' EXIT
  fi
  if (( rapido )); then
    dest="$PWD/out/sondeo.XXXXXXXX"
    if (( ! plan )); then dest=$(mktemp -d "$dest"); fi
    printf 'Sondeo parcial en %s\n' "$dest" >&2
  fi
fi

# Algunos programas imprimen el resultado antes de validar los umbrales.
json() {
  local name="$1"
  shift
  if (( rapido )); then name="parcial-${name/-completo/}"; fi
  printf 'Informe %s/%s\n' "$dest" "$name" >&2
  if (( plan )); then run "$@"; return; fi
  run "$@" > "$work/$name"
  node -e 'JSON.parse(require("node:fs").readFileSync(0, "utf8"))' < "$work/$name"
  mv -- "$work/$name" "$dest/$name"
}

if (( patron )); then
  run python3 -B "$G/patron.py"
  run "${blender[@]}" "$G/costuras.py"
  for script in paquete.mjs materiales.mjs controles.mts; do run node --import tsx "$G/$script"; done
fi

if (( capas )); then
  if (( rapido )); then
    run "${blender[@]}" "$G/capa.py" -- --rapido
  else
    run "${blender[@]}" "$G/capa.py"
    run "${blender[@]}" "$G/guantes.py"
    run node --import tsx "$G/trayectoria.mjs"
  fi
fi

if (( superficies )); then
  frames=(--todo)
  if (( rapido )); then frames=(); fi
  for i in 0 1; do
    body="${bodies[i]}"
    file="$M/$body.glb"
    json "cordon-$body.json" python3 -B "$G/cordon.py" "$file" --base "${controls[i]}" --auto "${frames[@]}" --validar --json
    json "faldones-$body.json" python3 -B "$G/faldones.py" "$file" "${frames[@]}" --validar --json
    if (( ! rapido )); then json "inercia-$body.json" python3 -B "$G/inercia.py" "$file"; fi
  done
  if (( ! rapido )); then run node --import tsx "$G/comprobar-inercia.mjs"; fi
fi

if (( mangas )); then
  if (( ! rapido )); then
    run python3 -B "$G/manga.py"
    json "adornos.json" python3 -B "$G/adornos.py" "$M/Atelier.glb" --todo --json
  fi
  (
    run cd "$work"
    for body in "${bodies[@]}"; do
      run node --import tsx "$G/probar-mangas.mts" "$M/$body.params.json" "$D" --control
      run mv "out/mangas-$body.glb" "out/$body.glb"
      run mv "out/mangas-$body-control.glb" "out/$body-control.glb"
      check=(--validar)
      bare=()
      if (( rapido )); then check=(--rapido); bare=(--rapido); fi
      json "manga-$body-completo.json" python3 -B "$G/axilas.py" "out/$body.glb" --entrega "$M/$body.glb" "${check[@]}"
      json "manga-$body-control.json" python3 -B "$G/axilas.py" "out/$body-control.glb" "${bare[@]}"
      if (( ! rapido )); then run node "$G/hombros.mjs" "out/$body.glb" "$G/hombros-${body,,}.png"; fi
    done
  )
fi

if (( pintura )); then
  json pintura.json node --import tsx "$G/pintura.mjs"
  run node --import tsx "$G/marcas.mjs" "$M/Atelier.glb"
fi
if (( rostro )); then
  run node "$G/medir.mjs"
  run node "$G/rasgos.mjs"
fi
if (( informe )); then
  run node "$D/visor/validar.mjs" "$M/Atelier.glb" "$M/Lirio.glb" "${controls[@]}"
  run node "$G/informe.mjs"
  run node "$G/probar.mjs"
fi
