# Anime avatar backlog

[All issues on the fork](https://github.com/nglmercer/3d-gen/issues) · [Reproduction instructions](README.md) · [Generator branch](https://github.com/nglmercer/3d-gen/tree/feat/anime-style) · [Source project](https://github.com/olatunde85/3d-gen)

Items stay open for verification. P1 covers visible defects on the reference character. P2 covers compatibility and upstream review. P3 extends the range of characters.

| Priority | Issue | Evidence on this branch | Next check |
| --- | --- | --- | --- |
| P1 | [#1 Short hem](https://github.com/nglmercer/3d-gen/issues/1) | [Control](comprobaciones/carrera-antes.png) and [revised](comprobaciones/carrera-despues.png) with identical animation and topology. Worst sampled GLB stretch at 0.40 s fell from 35.716× to 2.293×. | Inspect the waist seam on the rising thigh and evaluate a second body with the same pack. |
| P1 | [#6 Lining and trim](https://github.com/nglmercer/3d-gen/issues/6) | [Runtime measurements](comprobaciones/capas.json) with the revised weights. A half-strength correction reduces contact while keeping the stockings clear in Run. | Separate stitched contacts from unwanted crossings and inspect the opposite knee during Walk. |
| P1 | [#3 Sleeves and pack install](https://github.com/nglmercer/3d-gen/issues/3) | [Pattern](src/patron.py), [pack](pack/Aster.ara-pack.json), [front and rear views](comprobaciones/mangas.png) and [pack import](vistas/ara-pack.png). | The sleeve still pinches under the lifted arm in Wave. Check both armholes at maximum reach before adjusting the mask further. |
| P2 | [#2 Player differences](https://github.com/nglmercer/3d-gen/issues/2) | [Standard GLB](vistas/visor-carrera-040.png) and [Ara shader](vistas/visor-ara-040.png). The [CPU comparison](comprobaciones/motores-despues.json) covers Walk and Run. | Repeat on a procedural skirt, trousers and other bodies. Compare frame time and loading cost. Assess whether independent motion is worth an optional simulation. |
| P2 | [#4 Upstream discussion](https://github.com/nglmercer/3d-gen/issues/4) | [Human](vistas/humano.png) and [anime](vistas/anime.png) with the same settings. [Head regression](../../scripts/anime-check.ts) and [pack checks](../../scripts/packs-check.ts). | Discuss the extension point with maintainers. Submit changes independently if agreed. Keep the wardrobe and heavy renders in this example branch. |
| P3 | [#5 Range and cost](https://github.com/nglmercer/3d-gen/issues/5) | 59,030 triangles for the stock control, 115,418 with the anime head and 348,094 for the full Camelia example. | Add a distinct haircut, a second adult character and a lower geometry budget. Report size, frame time and visual trade-offs on one device. |

## Rechecking a change

1. Keep the control recipe, clip time, camera and costume fixed. State whether `flared`, `unlit` or the runtime solver changed.
2. Record the GLB pair and run `bash examples/atelier/src/check.sh`. This test checks the known Camelia UV groups and reference animation lengths. Adjust the test selections for other garments.
3. Reopen the GLB in a separate player. Include the viewer name, the clip and time, an unedited render of the model and the relevant data rows. Keep account details and unrelated desktop content out of screenshots.
4. Report remaining contact, distortion or changes in cost. The number of close vertices is a useful diagnostic for this pattern. It cannot certify physical cloth behaviour.
