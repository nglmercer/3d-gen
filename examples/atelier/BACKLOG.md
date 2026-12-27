# Aster engineering log

The [fork's issue list](https://github.com/nglmercer/3d-gen/issues?q=is%3Aissue) tracks the work. This page maps the reproductions to their controls and evidence. [Run the demo](README.md) or [inspect the numerical summary](comprobaciones/resumen.json). The [generator branch](https://github.com/nglmercer/3d-gen/tree/feat/anime-style) contains the opt-in features. The [demo branch](https://github.com/nglmercer/3d-gen/tree/demo/aster) adds the artwork, examples and studies.

## [1 · Continuous short hem](https://github.com/nglmercer/3d-gen/issues/1)

**Reproduce.** In `Ver.html` open Run at 0.40 and 0.70 seconds, pause, and compare **Originales** with **Con vuelo**. Turn off the viewer correction to inspect the portable result.

The [before](comprobaciones/carrera-antes.png) and [after](comprobaciones/carrera-despues.png) GLBs share all bytes except the joint indices and weights. The new 16-joint hem follows both thighs with a damped response. In the Blender sweep, 57 of 203 control poses had at least one contact on each body. The revised pair had zero. The worst edge stretch on Atelier goes from 33.425× to 1.664× over the full sweep, and on Lirio from 42.119× to 1.657×. See [the binary check](src/pareja.mjs), [motion tests](src/control.mjs) and [opt-in and fallback tests](../../scripts/packs-check.ts).

## [2 · Delivery across players](https://github.com/nglmercer/3d-gen/issues/2)

The [original six-case study](players/README.md) uses matching times and cameras on stock skirts, the Camelia outfit and trousers. It records clearance, edge distortion, import costs and the difference between ordinary skinning and the editor correction. The [fitted-body study](players/v2/README.md) covers the current GLBs, joint tracks, file sizes, playback and WebGL 2 readback. [Seeking, reversing and holding the same pose](diagnostico/trayectoria.json) produced identical skirt positions at both Run peaks for each playback path.

The extra joints are standard animation targets. The optional viewer correction reads the leg envelope separately. New motions exported from a different tool must drive the extra bones or bake their own motion.

## [3 · Sleeves and coverage](https://github.com/nglmercer/3d-gen/issues/3)

Install [the two-piece pack](pack/Aster.ara-pack.json) via [Detailed → Clothing](vistas/ara-ropa.png). The [editor test](visor/editor.mjs) exercises import, saving, reopening, reloading and the four motions. Compare [the close-up](vistas/ara-detalle.png) and [Lirio in the editor](vistas/ara-lirio.png). The additional mask is limited to the upper arm and adjoining closed seam. Four auxiliary joints control the shoulder and elbow bends.

The [bilateral probe](diagnostico/MANGAS.md) includes raised arms. Among 252,784 rays per body, the visible-skin count falls from 3,721 to 0 for Atelier and 5,492 to 0 for Lirio. The minimum retained elbow volumes are 90.74% and 91.50%. The [cape audit](diagnostico/capa.json) also checks five surface pairs over 205 poses on each body.

## [4 · Upstream design review](https://github.com/nglmercer/3d-gen/issues/4)

The [control recipe](modelo/Humano.params.json) and [anime recipe](../anime/aster.params.json) differ only in `headStyle`. The stock human export matches the original Ara build byte for byte. The control pair retains 69 joints, 34 facial targets and 261 clips. The [generator guide](../anime/README.md) lists the trade-offs, rig and expression checks. See the [Human](comprobaciones/Humano.glb.validation.json) and [Anime](comprobaciones/Aster.glb.validation.json) validation reports.

[The upstream discussion](https://github.com/olatunde85/3d-gen/issues/296) asks which extension point the maintainers prefer and what geometry budget they would accept. The [asset setup](https://github.com/nglmercer/3d-gen/commit/b6e03a0), [ZIP epoch](https://github.com/nglmercer/3d-gen/commit/d92ef32) and [painted material](https://github.com/nglmercer/3d-gen/commit/78b4e98) changes remain separate commits. Any upstream feature PR depends on that discussion.

## [5 · Cuts, faces and cost](https://github.com/nglmercer/3d-gen/issues/5)

[Aster and Ren](estilos/README.md) use stock outfits and matched views. Choose Layered bob, Windswept or Short crop separately from the face. Light preserves the selected body detail, removing 42.5–49.4% of the triangles in the hair and jewellery group in the [three-pass Classic benchmark](estilos/results.json). The measured GLBs shrink 7.9–20.8%. SwiftShader numbers on a shared host are useful for comparison within this run. Test frame rates again on the deployment hardware.

[Generation checks](../../scripts/anime-check.ts) exercise the targets, settings and rig options. [Browser checks](../../scripts/ui-check.ts) also switch cuts, undo edits and preserve the human catalogue hair dye and beard colour while an anime swatch is applied.

## [6 · Separation of lining and trim](https://github.com/nglmercer/3d-gen/issues/6)

The gold bands and return are rows of the shell. The lining follows the inner envelope of the pleats. The [source check](diagnostico/costuras.json) covers all four triangulation combinations of those surfaces without excluding attachment rows. The [pattern sections](diagnostico/Cortes.html) compare the source and two fitted states.

After fitting, [Atelier](comprobaciones/capas.json) and [Lirio](comprobaciones/lirio/capas.json) have 219 samples per mode. Minimum measured lining clearances in GLB and with the viewer correction are respectively 3.456 and 2.753 mm on Atelier, 3.152 and 2.691 mm on Lirio. The five tests for intersecting surfaces all pass. The free ends of the belt knot and folds within a single panel fall outside these five tests. A separate inspection identified contact there during Run. Forcing the old full correction on the revised weights reproduces 806 and 122 pairs of crossing triangles on Atelier at the two peaks. The new CPU and shader paths blend in the already skinned positions for shared hems.

## [7 · Reference fit](https://github.com/nglmercer/3d-gen/issues/7)

Use [Compare](diagnostico/Comparar.html) for overlays and mask differences, [cross-sections](diagnostico/Cortes.html) for depth, and [the report](diagnostico/LIMITES.md) for the limits of the drawing. The fixed pose clears the embroidery. All tested relative width errors are below 10%, and front and back waist and hem levels are within 0.552 percentage points of body height. [The four-view comparison](diagnostico/registro.json) records 85.18–87.21% intersection over union, up from 66.63–71.50%. The [height and fit controls](diagnostico/controles.json) isolate the effect of illustrated proportions on the same garment. Lirio repeats the motion and coverage tests on a second adult body. Silhouette overlap cannot establish an exact likeness.

## [8 · Paintable folds](https://github.com/nglmercer/3d-gen/issues/8)

The [dress atlas](diagnostico/materiales.json) gives five spatial panels to the skirt, sleeves and cape. Small decorations retain palette sampling. The [two-mark test](diagnostico/marcas.md) found zero pixels beyond tolerance outside the two expected regions in four views per renderer. The lit and unlit comparison detected no double lighting on the dress. [Pack topology and size](diagnostico/paquete.json) and [player costs](players/v2/README.md) describe the trade-offs.

[Blender painting and reimport](diagnostico/PINTURA.md) produce a second pack and both updated recipes. A 221-pixel test change affected only the Dress PNG and left the other 547 binary views intact in each GLB. The packed images, material assignment and UV coordinates can be rechecked with [pintura.py](src/pintura.py).
