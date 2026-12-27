# Aster engineering log

The [fork's issue list](https://github.com/nglmercer/3d-gen/issues?q=is%3Aissue) tracks the work. This page maps the reproductions to their controls and evidence. [Run the demo](README.md) or [inspect the numerical summary](comprobaciones/resumen.json). The [generator branch](https://github.com/nglmercer/3d-gen/tree/feat/anime-style) contains the opt-in features. The [demo branch](https://github.com/nglmercer/3d-gen/tree/demo/aster) adds the artwork, examples and studies.

## [1 · Continuous short hem](https://github.com/nglmercer/3d-gen/issues/1)

**Reproduce.** In `Ver.html` open Run at 0.40 and 0.70 seconds, pause, and compare **Sin vuelo** with **Con vuelo**. Turn off the viewer correction to inspect the portable result.

The [before](comprobaciones/carrera-antes.png) and [after](comprobaciones/carrera-despues.png) GLBs share all bytes except the joint indices and weights. The new 16-joint hem follows both thighs with a damped response. In the Blender sweep, 57 of 203 control poses had at least one contact on each body. The revised pair had zero. The worst edge stretch on Atelier goes from 4.063× to 1.732× over the full sweep, and on Lirio from 3.625× to 1.738×. These controls already share the [new hip anchors](diagnostico/PLIEGUES.md). The added local vertical separation at the two Run peaks increases by 2–3.4 mm as the hem lifts clear of the thigh. See [the binary check](src/pareja.mjs), [motion tests](src/control.mjs) and [opt-in and fallback tests](../../scripts/packs-check.ts).

## [2 · Delivery across players](https://github.com/nglmercer/3d-gen/issues/2)

The [original six-case study](players/README.md) uses matching times and cameras on stock skirts, the Camelia outfit and trousers. It records clearance, edge distortion, import costs and the difference between ordinary skinning and the editor correction. The [fitted-body study](players/v2/README.md) covers the current GLBs, joint tracks, file sizes, playback and WebGL 2 readback. [Seeking, reversing and holding the same pose](diagnostico/trayectoria.json) produced identical skirt positions at both Run peaks for each playback path.

The extra joints are standard animation targets. The optional viewer correction reads the leg envelope separately. New motions exported from a different tool must drive the extra bones or bake their own motion.

## [3 · Sleeves and coverage](https://github.com/nglmercer/3d-gen/issues/3)

Install [the two-piece pack](pack/Aster.ara-pack.json) via [Detailed → Clothing](vistas/ara-ropa.png). The [editor test](visor/editor.mjs) exercises import, saving, reopening, reloading and the four motions. Compare [the close-up](vistas/ara-detalle.png) and [Lirio in the editor](vistas/ara-lirio.png). The additional mask is limited to the upper arm and adjoining closed seam. Four auxiliary joints control the shoulder and elbow bends.

The [bilateral probe](diagnostico/MANGAS.md) includes raised arms. Among 252,784 rays per body, the visible-skin count falls from 5,606 to 0 for Atelier and 7,496 to 0 for Lirio. The minimum retained elbow volumes are 90.74% and 91.50%. The [cape audit](diagnostico/capa.json) also checks 21 surface pairs over 205 poses on each body.

## [4 · Upstream design review](https://github.com/nglmercer/3d-gen/issues/4)

The [control recipe](modelo/Humano.params.json) and [anime recipe](../anime/aster.params.json) differ only in `headStyle`. The stock human export matches the original Ara build byte for byte. The control pair retains 69 joints, 34 facial targets and 261 clips. The [generator guide](../anime/README.md) lists the trade-offs, rig and expression checks. See the [Human](comprobaciones/Humano.glb.validation.json) and [Anime](comprobaciones/Aster.glb.validation.json) validation reports.

[The upstream discussion](https://github.com/olatunde85/3d-gen/issues/296) asks which extension point the maintainers prefer and what geometry budget they would accept. The [asset setup](https://github.com/nglmercer/3d-gen/commit/b6e03a0), [ZIP epoch](https://github.com/nglmercer/3d-gen/commit/d92ef32) and [painted material](https://github.com/nglmercer/3d-gen/commit/78b4e98) changes remain separate commits. Any upstream feature PR depends on that discussion.

### Final head review

[Overhead, high rear, back and front](diagnostico/coronilla.png) show the previous export on the top row and the revised one below. The Soft + Windswept combination now spreads the roots along the part. The outer locks curl closer to the nape. This addresses the spoke pattern at the crown and reduces the gaps visible behind the hair. The bright and dark layers still have separate tips.

The [binary comparison](diagnostico/coronilla.json) finds attribute changes at 18,858 vertices exclusive to the hair group. The face, facial targets, outfit, joint weights and motion tracks are unchanged. The [petal test](../../scripts/anime-portrait-check.ts) checks regular and light sampling. To reproduce the comparison, rebuild Atelier at `748fd1e`, keep that GLB as `previous.glb`, then rebuild the current recipe in the new checkout. From the repository root run

```sh
node examples/atelier/diagnostico/coronilla.mjs previous.glb examples/atelier/modelo/Atelier.glb crown.png
```

## [5 · Cuts, faces and cost](https://github.com/nglmercer/3d-gen/issues/5)

[Aster and Ren](estilos/README.md) use stock outfits and matched views. Choose Layered bob, Windswept or Short crop separately from the face. Light preserves the selected body detail, removing 42.5–49.4% of the triangles in the hair and jewellery group in the [three-pass Classic benchmark](estilos/results.json). The measured GLBs shrink 7.9–20.8%. SwiftShader numbers on a shared host are useful for comparison within this run. Test frame rates again on the deployment hardware.

[Generation checks](../../scripts/anime-check.ts) exercise the targets, settings and rig options. [Browser checks](../../scripts/ui-check.ts) also switch cuts, undo edits and preserve the human catalogue hair dye and beard colour while an anime swatch is applied.

## [6 · Separation of lining and trim](https://github.com/nglmercer/3d-gen/issues/6)

The gold bands and return are rows of the shell. The lining follows the inner envelope of the pleats. The [source check](diagnostico/costuras.json) covers all four triangulation combinations of those surfaces without excluding attachment rows. The [pattern sections](diagnostico/Cortes.html) compare the source and two fitted states.

After fitting, [Atelier](comprobaciones/capas.json) and [Lirio](comprobaciones/lirio/capas.json) have 219 samples per mode. Minimum measured lining clearances in GLB and with the viewer correction are respectively 6.085 and 6.085 mm on Atelier, 6.059 and 5.731 mm on Lirio. The layer tests cover strict self-crossings in the pleats and lining, the free belt cord and trim as well as legs and gloves. [Free flaps and the attached part of the knot](diagnostico/PLIEGUES.md) are counted separately in 204 poses per body.

Forcing a full second correction reproduces 530 and 84 pairs of crossing shell and lining triangles on Atelier at the two peaks. Even the earlier half correction produced four self-crossings in the Lirio Walk fold. The [sensitivity check](diagnostico/empuje.json) isolates the amount of push. In groups actually bound to the animated hem, both CPU and shader keep 75% of the posed position. Other shared hems keep their previous blend. The [shoulder trim check](diagnostico/adornos.json) still finds contacts at decorative joins with the satin.

## [7 · Reference fit](https://github.com/nglmercer/3d-gen/issues/7)

Use [Compare](diagnostico/Comparar.html) for overlays and mask differences, [cross-sections](diagnostico/Cortes.html) for depth, and [the report](diagnostico/LIMITES.md) for the limits of the drawing. The fixed pose clears the embroidery. All tested relative width errors are below 10%, and front and back waist and hem levels are within 0.504 percentage points of body height. [The four-view comparison](diagnostico/registro.json) records 85.03–88.00% intersection over union, up from 66.63–71.50%. The [height and fit controls](diagnostico/controles.json) isolate the effect of illustrated proportions on the same garment. Lirio repeats the motion and coverage tests on a second adult body. A [second study](diagnostico/RASGOS.md) measures internal portrait features including the flower, eye and fringe. Silhouette overlap cannot establish an exact likeness.

## [8 · Paintable folds](https://github.com/nglmercer/3d-gen/issues/8)

The [dress atlas](diagnostico/materiales.json) gives five spatial panels to the skirt, sleeves and cape. Small decorations retain palette sampling. The [two-mark test](diagnostico/marcas.md) found zero pixels beyond tolerance outside the two expected regions in four views per renderer. The lit and unlit comparison detected no double lighting on the dress. [Pack topology and size](diagnostico/paquete.json) and [player costs](players/v2/README.md) describe the trade-offs.

[Blender painting and reimport](diagnostico/PINTURA.md) produce a second pack and both updated recipes. A 221-pixel test change affected only the Dress PNG and left the other 547 binary views intact in each GLB. The packed images, material assignment and UV coordinates can be rechecked with [pintura.py](src/pintura.py).

## [9 · Camellia pin and secondary motion](https://github.com/nglmercer/3d-gen/issues/9)

Compare the [pin from four views](diagnostico/broche.png), old above and revised below. The flower now stays at its attachment. [The ornament test](src/broche.py) checks the attachment, 21 combinations of hair and jewellery, 81 relative chain angles and 4,180 shared seam locations. The [attribute comparison](diagnostico/broche.json) detects 6,422 vertices with changed positions or normals inside the hair and ornament material and zero outside it.

Use **Rostro → Brisa** and pause at 0.98 s. Compare **Pelo**, **Joyas** and **Ropa** independently. **Ráfaga** also works on a held pose. The viewer [checks the rendered pixels and the downloaded bytes](visor/comprobar.mjs). The [export test](src/comprobar_fisica.mjs) checks the five original actions, facial targets, joint weights, endpoints and limits. [Breeze in three views](vistas/brisa.png) shows the extra action. The revised GLB has 107 joints, 34 facial targets, six actions and [two tangent warnings with no validator errors](modelo/Aster-fisica.json).

The [Blender sweep](comprobaciones/roces.json) found zero crossings between the moving cape and bow and the other tested surfaces over 493 samples. The smallest sampled vertex-to-surface gap was 0.872 mm at the right bow tail. This measures selected surface pairs and key times only. The example uses constrained secondary joints and baked curves. Live wind, new animation retargets, self-collisions within one garment piece and other hairstyles require separate testing.
