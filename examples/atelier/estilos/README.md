# Anime cuts in Ara

Aster uses Windswept, Soft and automatic hair detail. Ren uses Short crop, Classic, custom face sliders and Light with a teal riding jacket, tie, gloves and tall boots. Each character uses stock wardrobe pieces. Open the `*.params.json` files in Ara to edit the characters. The GLBs contain the game rig and Idle, Walk, Run and Wave.

Generate the two GLBs with the [rebuild command](#rebuild-the-two-examples) below. Both turnarounds show frame 10 of Idle at 30 fps with orthographic cameras at 0°, 37°, 90° and 180°. The portraits use the same rotations and scale with a different camera height for each adult.

![Aster in four views](Aster-full.png)
![Aster portrait](Aster-face.png)
![Ren in four views](Ren-full.png)
![Ren portrait](Ren-face.png)

The same Aster GLB exposes 34 facial morph targets. The four samples below hold Idle at frame 10 and vary only the facial weights. From left to right they show rest, a left wink with a smile, a two-eye blink with an open smile, and the O speech shape with a brow raise.

![Aster facial controls](Aster-expressions.png)

## P36 exports

The [glTF validation report](validation.json) records zero errors for both GLBs with validator `2.0.0-dev.3.10`. It lists warning counts and the full SHA-256 digests. The stock garments use normal maps and leave tangent generation to the viewer. The heads use painted unlit atlases. Pose changes and custom outfits may require further fitting.

| Recipe | GLB SHA-256 prefix | Triangles | GLB bytes | Joints | Facial targets | Warnings |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [Aster](Aster.params.json) | `c32dbeb7d26b` | 120,992 | 8,756,832 | 69 | 34 | 11 |
| [Ren](Ren.params.json) | `8d4644712cfe` | 63,912 | 5,485,816 | 69 | 34 | 8 |

For Aster, inspect the fringe in profile, the width of the camellia from the front and the pendant from behind. The [P36 facial measurements](../diagnostico/RASGOS.md) use the [Atelier portrait](../modelo/rostro.png) and [full figure](../modelo/cuatro-vistas.png) in the **Reference** pose. The stock outfits shown here use **Idle** and a different camera framing.

The earlier portrait revision in `603c8fb` used 8,772,160 bytes for Aster. P36 uses 15,328 fewer bytes at the same triangle count. Aster’s three panels use the new crown. Ren’s geometry and both renders are unchanged.

The [checksums](SHA256SUMS) cover the two GLBs and all five PNGs. A fresh checkout includes the panels and recipes. To check just the panels on Linux, run `grep '\.png$' SHA256SUMS | sha256sum --check -` in this directory. If both GLBs are alongside the PNGs, run `sha256sum --check SHA256SUMS` here to check all seven files.

## Rebuild the two examples

Start at the repository root. With Node.js 26, install the root dependencies and character assets as described in the [Atelier guide](../README.md#run-it). The first command below installs the local validator. Skip it if you already installed the viewer dependencies. Both recipes use the built-in wardrobe and work without the Camelia clothing pack.

```sh
npm ci --prefix examples/atelier/visor --ignore-scripts --no-audit --no-fund
node --import tsx examples/atelier/estilos/rebuild.mjs
cmp examples/atelier/estilos/validation.json out/estilos/validation.json
```

The [export script](rebuild.mjs) writes both GLBs and a validator report to `out/estilos`. The final command compares the report, including both GLB hashes, with P36. To render the same poses with Blender 5 and Cycles, run the following in Bash from the same location. The subshell keeps the render settings local to this batch.

```bash
(
  set -e
  export OUTPUT_DIR="$PWD/out/estilos"
  export CLIPS=Idle@10,Idle@10,Idle@10,Idle@10
  for actor in Aster Ren
  do
    centre=1.545
    if [ "$actor" = Ren ]; then centre=1.59; fi
    SAMPLES=9 PANEL_WIDTH=1 blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t 2 \
      --python-exit-code 1 --python examples/atelier/src/camaras.py -- \
      "$OUTPUT_DIR/$actor.glb" face .356 "$centre" 562 0 37 90 180
    SAMPLES=16 PANEL_WIDTH=.54 blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t 2 \
      --python-exit-code 1 --python examples/atelier/src/camaras.py -- \
      "$OUTPUT_DIR/$actor.glb" full 1.88 .872 950 0 37 90 180
  done
  SAMPLES=9 blender -b -noaudio --factory-startup --offline-mode --disable-autoexec -t 2 \
    --python-exit-code 1 --python examples/atelier/estilos/expressions.py -- \
    "$OUTPUT_DIR/Aster.glb"
)
```

To compare the seven rebuilt files with P36 from the repository root, run `(cd out/estilos && sha256sum --check ../../examples/atelier/estilos/SHA256SUMS)`. Cycles output can vary by platform. If only PNG hashes differ, compare the panels at the same scale and check the Blender version and sample counts.

The [expression renderer](expressions.py) gives four temporary copies of the Idle clip independent facial weights. It leaves the source GLB unchanged. To reproduce the expression poses in a GLB player, pause Idle at 1/3 second and zero the morphs on the mesh before applying each row. Left and right follow the character.

| Sample | Morph weights |
| --- | --- |
| Rest | All zero |
| Wink | eyeBlinkLeft 1, mouthSmile 0.62, browOuterUpRight 0.32 |
| Smile | eyeBlinkLeft 1, eyeBlinkRight 1, mouthSmile 0.84, jawOpen 0.56 |
| O | viseme_O 0.86, browInnerUp 0.7 |

## Controlled comparison

**Historical benchmark.** The [three original passes](results.json) used the hair generator in `2621553` and were recorded in `9274d59`. Build time, parse time and frame rate have not been remeasured for P36.

To isolate the hair settings, the six benchmark exports all use the original Aster recipe, including her Classic face and jewellery. Only the cut and hair detail change. Each export has medium body detail, a 69-joint game rig and the same four clips.

The table reports medians from three passes on a shared AMD BC-250 Linux host, restricted to two logical CPUs. The order rotates by one cut per pass. Each cut uses automatic detail followed by Light. Node.js v26.15.0 measured generation. Chromium 161 ran Three.js r186 with ANGLE SwiftShader. The last column gives the lowest and highest measured frame rates for each file.

| Cut | Hair and jewellery triangles | Total triangles | GLB bytes | Build ms | Parse ms | Idle FPS | FPS range |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Layered bob | 55,552 | 115,418 | 8,476,576 | 2813.45 | 252.50 | 3.18 | 3.11–3.37 |
| Layered bob · Light | 28,096 | 87,962 | 6,754,124 | 2773.17 | 177.60 | 3.65 | 3.56–4.10 |
| Short crop | 35,082 | 95,992 | 7,003,428 | 2559.73 | 227.00 | 3.34 | 2.84–3.60 |
| Short crop · Light | 20,186 | 81,096 | 6,447,680 | 2875.11 | 266.30 | 4.32 | 3.75–4.40 |
| Windswept | 60,082 | 120,992 | 8,740,896 | 2756.22 | 302.30 | 2.86 | 2.60–2.88 |
| Windswept · Light | 31,130 | 92,040 | 6,923,268 | 3223.83 | 255.60 | 3.83 | 3.24–3.87 |

Light removed 42.5–49.4% of the triangles in the hair and jewellery group and reduced the complete GLBs by 7.9–20.8%. **Timing varies under load.** SwiftShader shares CPU time with other work and each draw waits for readback. Use the triangle counts and file sizes to plan asset budgets. Measure playback on the target GPU before choosing a frame budget.

The frame test plays Idle at 480 × 640, warms up with four draws, then reads back a pixel after each draw for at least 1.8 seconds. Parse time starts after the GLB is in memory. Run `CHROME=/path/to/chromium node --import tsx scripts/anime-benchmark.ts` from the repository root with local assets installed.
