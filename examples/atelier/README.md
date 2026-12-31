# Aster in Ara 3D Gen

Build an adult anime character in Ara, inspect it in a standalone glTF player and reopen it in Blender. This example includes the Camelia pack, garment patterns, two fitted bodies and a comparison with the [four-view design sheet](referencias/Aster.png). The mesh comes from parameters and authored patterns. The illustration guides the fit and supplies the visual target.

![Atelier GLB seen from the front, three-quarter, side and back](modelo/cuatro-vistas.png)

[Measurements and limits in Spanish](diagnostico/LIMITES.md) · [Portrait evidence](diagnostico/RASGOS.md) · [Run remotely](diagnostico/REPRODUCIR.md) · [Nine issues and evidence](BACKLOG.md) · [Aster and Ren in stock outfits](estilos/README.md) · [Generator controls](../anime/README.md)

## Rebuild the stockings in JavaScript

On this revision, run `npm ci` once at the repository root, then `node --import tsx examples/atelier/src/stocking-pack.mjs`. This separate command generates the stocking geometry, UVs and colour tile, reuses Camelia's boots and dress, and writes `out/atelier/Aster.ara-pack.json`. It fetches its own pinned CC0 data. See [the migration guide](CHARACTER-MIGRATION.md) for tinting, offline use, byte checks and remaining Blender workflows.

## Run it

Use the `demo/aster` branch for this example. The smaller [feat/anime-style branch](https://github.com/nglmercer/3d-gen/tree/feat/anime-style) contains the reusable generator, rig, UI and tests. The first setup needs network access for the packages and character data. We used Node.js 26.15.0 on Linux. Run commands at the checkout root.

```sh
git clone --branch demo/aster https://github.com/nglmercer/3d-gen.git ara-aster
cd ara-aster
npm ci --ignore-scripts --no-audit --no-fund
node --import tsx scripts/setup-assets.ts
npm ci --prefix examples/atelier/visor --ignore-scripts --no-audit --no-fund
```

### Open the character in the editor

```sh
node examples/atelier/visor/editar.mjs
```

The local launcher opens the builder on `127.0.0.1:5197` with Camelia and the Atelier settings. Choose `--lirio` for the second adult body or `--sin-abrir` to print the links without opening a browser. Set `PUERTO` to use another local port. The launcher checks for an existing pack with the same ID and different content before loading the outfit. Use a separate port to keep a different version installed. Ara saves edits and packs per browser origin. Stop the server with Ctrl+C.

### Build the offline viewer and both models

```sh
bash examples/atelier/src/rebuild.sh --check
```

Open `examples/atelier/Ver.html` directly in a WebGL 2 browser. The viewer includes the animated model and the controls for inspecting it offline. Keep the adjacent files for the design sheet, renders and guides. The GLBs also open in a standard glTF 2.0 viewer with [unlit materials](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_unlit).

| Generated file in `examples/atelier` | What to inspect |
| --- | --- |
| `modelo/Aster-fisica.glb` | Viewer download with 107 joints, 34 facial targets, six actions and 355,030 triangles |
| `modelo/Aster-fisica.blend` | Editable motion, seven packed textures and Breeze selected, built with `--blend` |
| `modelo/Atelier.glb` | Base model with soft face, windswept hair, Camelia, 355,030 triangles, 19,240,812 bytes |
| `modelo/Lirio.glb` | Classic face, short crop, lighter hair, same pack on a different body, 304,942 triangles, 16,903,720 bytes |
| `comprobaciones/Control.glb` and `Control-Lirio.glb` | Matched models with automatic dress weights for comparison |
| `modelo/*.ara-cloth.json` | Optional data used by the example viewer to reproduce Ara's leg correction |
| `modelo/Aster.blend` | Assembled character with seven packed textures, available with `--blend` |
| `pack/Patrones.blend` and `pack/Pintura.blend` | Original garment construction and paint-ready UVs, available with `--from-source` |

The base Atelier and Lirio GLBs each have 89 joints, 34 facial targets, Idle, Walk, Run, Wave and a static **Reference** action. The example registers this last action in its own export process. Regular exports retain Ara's clip selection. Khronos validation found zero errors and two tangent-generation warnings per fitted model, on Briefs and Gloves. See the [Atelier](comprobaciones/Atelier.glb.validation.json) and [Lirio](comprobaciones/Lirio.glb.validation.json) reports.

The pack and recipes are versioned here. Large generated binary exports stay local. The optional `--check` compares the rebuilt files against [the published measurements](comprobaciones/resumen.json). Use the same dependencies and character assets for byte-level comparisons. Omit this flag when changing the design.

## Try the hair, jewellery and cloth

![Aster during Breeze from the front, three quarters and behind](vistas/brisa.png)

In **Ver.html**, select **Rostro → Brisa**. Pause at 0.98 s, then switch **Pelo** and **Joyas** off and on. Rotate towards the pin to see the bead chains swing together as the head turns. Choose **Cuerpo → Espalda** and switch **Ropa** off and on to see the cape. The two bow tails are easiest to see from the front. The hem has separate controls under **Medir el bajo**. Use **Ráfaga** to apply a short wind impulse even while paused.

The [pin comparison](diagnostico/broche.png) shows the previous attachment above and the seated flower below. The spring pass targets this full-detail Aster mesh and runs when building the viewer. It adds nine hair groups, two bead chains, two earrings, three cape panels and two bow tails. The [motion report](modelo/Aster-fisica.json) lists the pivot, angular limits and peak displacement for each group. In the original actions, attachment acceleration and gravity drive damped rotations. The new 4.8-second **Breeze** action also drives the head, torso and supported hem.

**Guardar GLB** saves the complete animated model with all groups enabled. Standard glTF players replay the baked rotations. The live **Ráfaga** control, group switches and extra leg correction run in this viewer. For a different motion, bake a new response or drive the joints in the target engine. The [clearance test](comprobaciones/roces.json) checks 493 keyed poses of the moving cape and bow against surrounding surfaces. It excludes internal contacts within each piece and does not guarantee clearance between samples or for live impulses.

After the build, run the following from the checkout root. The ornament sweep uses Python 3 with NumPy and SciPy. The clearance test uses Blender 5.3.1. The last two commands use Playwright Chromium and FFmpeg to record three camera angles.

```sh
D=examples/atelier
node "$D/src/comprobar_fisica.mjs"
python3 "$D/src/broche.py"
blender -b --factory-startup --offline-mode --disable-autoexec -t 2 --python-exit-code 1 \
  --python "$D/src/roces.py" -- "$D/modelo/Aster-fisica.glb" "$D/comprobaciones/roces.json"
node "$D/diagnostico/coronilla.mjs" "$D/modelo/Atelier.glb" "$D/modelo/Aster-fisica.glb" \
  "$D/diagnostico/broche.png" --broche > "$D/diagnostico/broche.json"
node "$D/visor/brisa.mjs" "$D/renders/brisa"
ffmpeg -framerate 24 -i "$D/renders/brisa/%04d.png" -frames:v 216 -pix_fmt yuv420p \
  -c:v libx264 -preset fast -crf 15 -movflags +faststart "$D/modelo/Brisa.mp4"
```

## Import by hand

1. Run `npm run dev -- --host 127.0.0.1` and open `/app/` at the address printed by Vite.
2. Use **Open character** with [the stock Aster recipe](../anime/aster.params.json). Under **Quick build → Hair & face → Head style**, compare [Human](vistas/humano.png) with [Anime](vistas/anime.png). The [human control](modelo/Humano.params.json) differs only in `headStyle`. In **Detailed → Anime face** adjust the eyes, jaw and mouth. **Detailed → Body → Illustrated proportions** fits the trunk, legs and garments together.
3. In [Detailed → Clothing → Add clothing pack…](vistas/ara-ropa.png), choose **Choose files…** and select [Aster.ara-pack.json](pack/Aster.ara-pack.json). The same dialog also opens under **All animations → Add animations…**. Confirm that the dress and footwear appear.
4. Choose **Open character** with [Atelier.params.json](modelo/Atelier.params.json) or [Lirio.params.json](modelo/Lirio.params.json). Play Idle, Walk, Run and Wave. Inspect [the sleeves](comprobaciones/mangas.png) and the hem. Save the character, reopen it and reload the page. Share the pack alongside the recipe.
5. Export a rigged GLB with animations. The game rig carries the helper joints. Test any new cut, extreme body edit or retargeted motion in the destination player.

## Inspect the run at 0.40 and 0.70 seconds

In `Ver.html` choose **Comparación → Ver en 3D** or **Medir el bajo**. Keep the time, camera and pose fixed while changing the two switches. **Pesos** selects the vertex weights. **Visor** changes the extra leg correction. The download button always saves the revised GLB.

| Pesos | Solo GLB | Ajuste de Ara |
| --- | --- | --- |
| Sin vuelo | [Automatic weights](vistas/visor-inicial-040.png) | [Automatic weights plus leg correction](vistas/visor-inicial-ara-040.png) |
| Con vuelo | [Baked hem motion](vistas/visor-carrera-040.png) | [Baked motion plus the shared-hem correction](vistas/visor-ara-040.png) |

**Automatic weights** on the fitted pleats, without the extra joints carrying the hem.

![Control at 0.40 and 0.70 seconds, front, side and rear](comprobaciones/carrera-antes.png)

**Revised weights** on the same mesh, joints and keyframes.

![Coupled hem at the same six camera and time combinations](comprobaciones/carrera-despues.png)

At 0.40 s the longest relative stretch in the lower band falls from 4.063× to 1.707× on Atelier. At 0.70 s it falls from 2.557× to 1.699×. The skirt clears the thigh at both peaks. Maximum added vertical separation between neighbouring vertices increases from 7.64 to 10.46 mm and 8.22 to 10.26 mm respectively. The controls already benefit from the [same pleat fitting](diagnostico/PLIEGUES.md). The [control builder](src/cuerpo.mts) copies the automatic dress influences onto the same rig. A [binary comparison](src/pareja.mjs) requires that only `JOINTS_0` and `WEIGHTS_0` differ.

In **Medir el bajo**, switch between **Con inercia**, [**Inmediato**](vistas/visor-apoyo-instant.png) and [**Fijo**](vistas/visor-apoyo-fixed.png) during Run or Walk. This isolates the return of the pleats, the lift from the thighs and the fixed pelvis. During playback **Ahorro al reproducir** caps the drawing buffer at 524,288 pixels and playback at 24 fps by default. Pause to inspect a full-resolution frame.

- The opt-in `flared` setting distributes influence around a closed short hem. `swingHem` adds a ring of 16 joints on compatible game rigs. An additional four joints preserve shoulder and elbow volume. Response to earlier poses is sampled on the clip timeline. Standard glTF skinning plays those rotations.
- The editor also pushes cloth away from leg capsules. A full second correction can flatten the trim and lining. In groups bound to the moving hem, the CPU and shader preserve 75% of the skinned position and take 25% of the full leg correction. The simpler shared hem keeps its 50% blend. See the [fixed-pose test](diagnostico/empuje.json). The viewer uses the same shader source. A normal GLB player needs no extra code for the baked motion.
- The test measures 203 Blender poses, 57 matching walk/run samples in Three.js and 219 samples for each layer mode, including half frames and the fractional end of Walk, on each body. The [layer test](src/capas.py) includes the forced full correction at both run peaks as a negative control. A new animation that lacks keys for the extra bones needs its own motion pass. These checks cover the sampled poses and surface pairs.

See the [current player study](players/v2/README.md) and [per-body results](comprobaciones/resumen.json) for the scope of each comparison.

## Fit the illustration and paint the outfit

From a checkout, [Comparar.html](diagnostico/Comparar.html), [Cortes.html](diagnostico/Cortes.html) and [Informe.html](diagnostico/Informe.html) open locally. **Superponer dibujo** in the 3D viewer also aligns the reference against the model. The camera uses a fixed orthographic scale at 0°, 37°, 90° and 180°. The comparison aligns crown and soles and the horizontal centre of the entire silhouette. It never scales parts independently.

| Mask overlap with the drawing | Front | Three-quarter | Profile | Back |
| --- | ---: | ---: | ---: | ---: |
| [First demo](https://github.com/nglmercer/3d-gen/blob/a7d6edf2c7ecfa340683d06983bd8c280ac10718/examples/atelier/modelo/cuatro-vistas.png) | 68.64% | 66.63% | 71.50% | 70.40% |
| [Atelier base GLB](modelo/cuatro-vistas.png) | 88.00% | 85.03% | 85.52% | 86.71% |

[Check the crown from above, diagonally behind, behind and in front](diagnostico/coronilla.png). The first row is the previous cut. The lower row distributes the roots along the part and brings the tips nearer the nape. Only the hair group changed. The back mask overlap decreased by 0.418 percentage points after this adjustment. The three-quarter head width error fell from 6.604% to 5.049%.

These are measured intersection-over-union scores. The gain includes the change of pose and camera. Facial resemblance, internal seams and painting require their own review. The largest relative width discrepancy in [the measured fields](diagnostico/medidas.json) is 5.05% for the head at three quarters. The largest measured vertical difference is 0.504 percentage points of height at the back hem. See the [angle sweep](diagnostico/registro.json), [profile and face](modelo/rostro.png), [second body](modelo/lirio.png) and [motion poses](modelo/movimiento.png).

[![Where the drawing and the rendered figure differ](diagnostico/mapa.png)](diagnostico/LIMITES.md)

### Edit in Blender

With Blender 5.3.1 on the path, the following replaces generated outputs including the local pattern and pack. Back up any manual edits first.

```sh
D=examples/atelier
bash "$D/src/rebuild.sh" --from-source --blend --check
```

- [moldes.mts](src/moldes.mts) exports the reference bodies. [patron.py](src/patron.py) creates the panels, texture ramps and spatial UV charts. [pack.json](pack/origen/pack.json) declares the dress, stockings and 55 mm heels in two Ara slots.
- [ara.mts](src/ara.mts) encodes the textures and calls Ara's pack builder, `buildHuman` and `runExport`. [mangas.mts](src/mangas.mts) labels the sleeve regions and adds coverage only along the upper arm and adjacent seam. Inspect [both armholes and the elbow measurement](diagnostico/MANGAS.md).
- [pintura.py](src/pintura.py) checks each face corner against the source OBJ and packs two atlases into `Pintura.blend`. Use the spatial skirt, sleeve and cape panels for local detail. Small palette-sampled decorations can share a colour sample. See [a two-mark test in two players](diagnostico/marcas.md).
- [escena.py](src/escena.py) imports the actual GLB for the assembled scene. A fresh Blender process checks its animation, texture data, facial controls and mesh. Choose the same action on the armature and shape keys when switching motions in Blender.

Save a painted uniform as an opaque 2048 × 2048 sRGB PNG. To generate a new installable pack and two recipes under a fresh ID, use the [painting guide](diagnostico/PINTURA.md). Add `--glb` to export both fitted characters as well.

```sh
node --import tsx examples/atelier/src/pintar.mts out/pintura/uniforme.png out/menta/Menta.ara-pack.json --glb
```

## Regenerate the evidence

- `node examples/atelier/src/resumen.mjs --check` verifies file identities, measured tolerances, rig and control pairs. It runs with Node.js alone once you have the four matched GLBs and sidecars.
- `bash examples/atelier/src/check.sh` regenerates the skinned GLBs and runs the motion and layer checks for both bodies. The final sweep requires Python 3 with NumPy. `bash examples/atelier/src/falda.sh` renders matched before/after boards. See [the diagnostic guide](diagnostico/LIMITES.md#8-reproducir-las-mediciones) for the pattern, paint, camera and cross-section commands. These checks use the current Camelia layout, NumPy and Blender. A changed pattern can require new panel selections.
- Use Chromium from the viewer's Playwright installation for the browser checks. `visor/comprobar.mjs` exercises the offline viewer, `visor/editor.mjs` imports and reopens the pack from the wardrobe, and `visor/probar-inicio.mjs` exercises the optional development launcher. These tests use fresh browser contexts.
- For a silent 14-second film from the animated mesh, run `HILOS=3 ANCHO=960 MUESTRAS=24 LIMPIAR=1 bash examples/atelier/src/video.sh` with FFmpeg and ffprobe. Resume with the same options. Separate runs can use `--lote 1` through `--lote 14` and then `--unir`.

```sh
D=examples/atelier
"$D/visor/node_modules/.bin/playwright" install chromium
node "$D/visor/compilar.mjs"
node "$D/visor/comprobar.mjs"
node "$D/visor/editor.mjs"
node "$D/visor/probar-inicio.mjs"
node --import tsx "$D/diagnostico/pintura.mjs"
```

## Provenance

The code follows Ara's [MIT licence](../../LICENSE). The original concept art was generated with OpenAI ImageGen for this example. The patterns, recipes and rendered views were made for this project. Ara supplies the base body, motion library and existing accessories. See [MakeHuman and CMU notices](licenses/MakeHuman-CMU.txt). Do not redistribute the motion capture files as a standalone library. The viewer includes the Three.js and Ara notices.
