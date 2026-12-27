# Reproducir Aster en Linux remoto

Para dejar libre tu PC, ejecuta las pruebas por SSH en una máquina Linux x86-64. Como punto de partida, usa 4 vCPU y 8 GB de RAM, una tarea a la vez. Los servidores de prueba usan la interfaz local.

## Preparar una copia de trabajo

Instala Git, Bash, tmux, **Node.js 26.15.0** con npm, **Blender 5.3.1** del paquete oficial y Python 3 con NumPy. Para el vídeo añade FFmpeg con `libx264` y `ffprobe`. Incluye `node` y `blender` en el `PATH`. Usa una copia nueva porque los scripts sustituyen patrones, modelos, capturas e informes.

Inicia `tmux new -s aster` en el servidor y usa la misma sesión de Bash para todos los pasos. Puedes desconectarte con Ctrl+B y luego D, y volver con `tmux attach -t aster`. La [instalación de Ara](../README.md#run-it) necesita red. Conserva el historial de `demo/aster` para que las cámaras y los reproductores puedan leer la primera versión.

```bash
git clone --single-branch --branch demo/aster https://github.com/nglmercer/3d-gen.git ara-aster
cd ara-aster
D=examples/atelier
git cat-file -e a7d6edf2c7ecfa340683d06983bd8c280ac10718:examples/atelier/modelo/cuatro-vistas.png
export HILOS=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 LP_NUM_THREADS=1
npm ci --ignore-scripts --no-audit --no-fund
node --import tsx scripts/setup-assets.ts
npm ci --prefix "$D/visor" --ignore-scripts --no-audit --no-fund
"$D/visor/node_modules/.bin/playwright" install --with-deps --only-shell chromium
git rev-parse HEAD
git -C vendor/mh rev-parse HEAD
node --version
blender --version
python3 -c 'import numpy; print(numpy.__version__)'
bash "$D/diagnostico/mediciones.sh" --todo --plan
```

Si ya tienes un clon superficial, ejecuta `git fetch --unshallow origin` antes de comprobar el historial. Playwright puede pedir permisos para las bibliotecas del sistema. Omite `--with-deps` si ya están instaladas. Guarda las revisiones de Ara y MakeHuman y las versiones junto a los resultados. El plan solo enumera las órdenes.

## Revisar las láminas de P36 sin renderizar

Si solo necesitas comprobar las imágenes publicadas, basta con el clon y las dependencias de Node de la raíz. Ejecuta este bloque antes de reconstruir. Lee los PNG, contrasta las mediciones y el panel de rasgos, y comprueba las cinco láminas de estilos sin escribir archivos.

```bash
(
  set -e
  D=examples/atelier
  node "$D/diagnostico/medir.mjs" --check
  node "$D/diagnostico/rasgos.mjs" --check
  node "$D/diagnostico/rasgos.mjs" --resumen
  cd "$D/estilos"
  grep '\.png$' SHA256SUMS | sha256sum --check -
)
```

En P36, las huellas SHA-256 de `modelo/rostro.png` y `modelo/cuatro-vistas.png` empiezan por `5a850de0fda0` y `098ce680f74a`, respectivamente. Son las láminas de **Atelier** en la pose Reference. Los [estilos de Aster y Ren](../estilos/README.md) usan la animación Idle, prendas de catálogo y otro encuadre.

## Reconstruir y medir

Desde la raíz, sigue el [orden de las mediciones](LIMITES.md#8-reproducir-las-mediciones). El bloque se detiene en el primer error. `--from-source` genera los OBJ que necesitan las pruebas de patrón y mangas. `check.sh` usa dos hilos de Blender aunque se haya definido `HILOS=1`.

```bash
(
  set -e
  npm run test:anime
  npm run test:packs
  bash "$D/src/rebuild.sh" --from-source --blend
  test -s "$D/pack/molde/mujer.obj"
  test -s "$D/pack/origen/uniforme.obj"
  bash "$D/src/check.sh"
  bash "$D/src/falda.sh"
  bash "$D/src/renderizar.sh"
  bash "$D/diagnostico/mediciones.sh" --todo
  bash "$D/src/angulos.sh"
  node "$D/diagnostico/medir.mjs" --check
  node "$D/diagnostico/rasgos.mjs" --check
  node "$D/src/resumen.mjs" --check
  node "$D/visor/compilar.mjs"
  node "$D/visor/comprobar.mjs"
  node "$D/visor/editor.mjs"
  node "$D/visor/probar-inicio.mjs"
)
```

El módulo `--rostro` ya forma parte de `--todo`. Regenera las medidas de silueta, `rasgos.json` y `Rasgos.html`. Los dos primeros `--check` comprueban la coherencia de estos resultados con las imágenes recién generadas. El de `resumen.mjs` contrasta los modelos y las mediciones con el resumen publicado.

Si aparece `vendor/mocap not downloaded`, `test:packs` ha omitido las pruebas con el BVH de CMU. Si falla una comprobación, conserva el resumen publicado y revisa las diferencias con `git diff --stat -- "$D"`. Para un diseño nuevo, sigue las [indicaciones sobre el resumen](LIMITES.md#8-reproducir-las-mediciones).

## Trabajos opcionales

- Para **repetir solo la medición del rostro y la silueta** tras cambiar los PNG, ejecuta `bash "$D/diagnostico/mediciones.sh" --rostro`. Si cambió `modelo/cuatro-vistas.png`, repite después `bash "$D/src/angulos.sh"`. Comprueba las marcas de cada ángulo en [Rasgos.html](Rasgos.html) y consulta los [límites de la medición](RASGOS.md).
- Para **reconstruir Aster y Ren con ropa de catálogo**, ejecuta `node --import tsx "$D/estilos/rebuild.mjs"` y después `cmp "$D/estilos/validation.json" out/estilos/validation.json`. El informe incluye las huellas de ambos GLB. La [guía de estilos](../estilos/README.md#rebuild-the-two-examples) permite generar también las cinco láminas y cotejar los siete archivos. Los tiempos y FPS de esa guía proceden de una prueba anterior con el rostro Classic.
- Para **sondear un cambio** después de reconstruir, usa `bash "$D/diagnostico/mediciones.sh" --superficies --mangas --rapido`. Los resultados parciales quedan en `out/sondeo.*`.
- Para **comparar Ara, Three.js y Blender**, ejecuta `bash "$D/players/run-v2.sh"`. La variante `--draft` reduce el muestreo y deja el informe en `players/work/v2/`. Consulta el [estudio de reproducción](../players/v2/README.md).
- Para **generar el vídeo**, ejecuta `HILOS=3 ANCHO=960 MUESTRAS=24 LIMPIAR=1 bash "$D/src/video.sh"`. Repite la misma orden para reanudar. También puedes añadir `--lote N` para cada lote del 1 al 14 y terminar con `--unir`, manteniendo los mismos parámetros. El resultado queda en `modelo/Aster.mp4`.

## Revisar los resultados

Descarga `comprobaciones/resumen.json`, `diagnostico/rasgos.json` y las capturas de `vistas/` que necesites. Para abrir el panel sin conexión, conserva estas rutas relativas a `examples/atelier/` en la misma copia.

- `diagnostico/Rasgos.html`
- `referencias/Rostro.png` y `referencias/Aster.png`
- `modelo/rostro.png` y `modelo/cuatro-vistas.png`

Contrasta los [ocho casos](../BACKLOG.md) con sus controles. Para valorar el parecido, compara las cuatro vistas a la misma escala y revisa ojos, flequillo y costuras. La coincidencia de siluetas por sí sola no demuestra una reproducción 1:1. Guarda las evidencias antes de apagar la máquina.
