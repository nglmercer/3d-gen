# Aster in Ara 3D Gen

This optional example tests an anime character in the existing builder, in a standard GLB player and in Blender. [The small head example](../anime/README.md) uses Ara's built-in clothes. The version below adds a two-piece content pack named Camelia. The [design sheet](referencias/Aster.png) guided the modelling and some fabric colours. Code constructs the character and the clothing. There is no image reconstruction step.

![Exported Camelia model, front, three-quarter, profile and back](modelo/cuatro-vistas.png)

## Run it

Use Git and a current Node.js release (tested with 26.15.0). Commands below start at the repository root after cloning. The initial asset setup needs network access and disk space for MakeHuman and motion data. It can take several minutes. If this checkout already has the character assets and dependencies, skip setup.

```sh
git clone --branch demo/aster https://github.com/nglmercer/3d-gen.git ara-aster
cd ara-aster
npm ci --ignore-scripts --no-audit --no-fund
node --import tsx scripts/setup-assets.ts
node --import tsx examples/atelier/src/ara.mts
```

Open `examples/atelier/modelo/Atelier.glb` in a glTF 2.0 viewer with [unlit material support](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_unlit). This example exports 348,094 triangles, 69 bones, 34 facial targets and four clips. See the [Khronos validation report](comprobaciones/Atelier.glb.validation.json). Its two warnings concern tangent generation for the existing Briefs and Gloves materials. Stock and Camelia recipes have different outfits and export selections.

### Use the builder

1. Run `npm run dev -- --host 127.0.0.1` and open `/app/` on the local address Vite reports.
2. **Open character** → [aster.params.json](../anime/aster.params.json). Change **Quick build → Hair & face → Head style**. Compare [Human](vistas/humano.png) and [Anime](vistas/anime.png) with the same stock outfit. The [control recipe](modelo/Humano.params.json) differs only in the head style. For the eye, jaw and mouth controls choose **Detailed → Anime face**.
3. Choose [**Detailed → Clothing → Add clothing pack…**](vistas/ara-ropa.png) and **Choose files…**. Select [Aster.ara-pack.json](pack/Aster.ara-pack.json). **All animations → Add animations…** opens the same dialog. Confirm that two pieces are listed and close it.
4. **Open character** → [Atelier.params.json](modelo/Atelier.params.json). Play Idle, Walk, Run and Wave. Check [both sleeves](comprobaciones/mangas.png) and the hem from both sides. Save and reopen. When sharing the recipe, include the pack. The browser stores packs per origin.
5. For the portable file choose a rigged **GLB** export with animations. The recipe keeps `aster/uniforme` in the dress slot and `aster/botines` in the footwear slot. Changing the proportions or pose may require another fitting.

### Try both playback paths

```sh
node --import tsx examples/atelier/src/ara.mts --control
npm ci --prefix examples/atelier/visor --ignore-scripts --no-audit --no-fund
npm run build --prefix examples/atelier/visor
```

Open `examples/atelier/Ver.html` locally with WebGL 2. The page has Spanish controls. Under **Comparación**, open the links for 0.40 s and 0.70 s. With the pose paused, try four combinations. Both switches preserve the skeleton, camera, clip time and rest geometry.

| **Pesos** (skin weights) | **Solo GLB** (standard skinning) | **Ajuste de Ara** (pose correction) |
| --- | --- | --- |
| **Originales** | [Reproduce the step in the skirt](vistas/visor-inicial-040.png) | [Check the original automatic fit with the full correction](vistas/visor-inicial-ara-040.png) |
| **Compartidos** | [Inspect the weights saved in the corrected GLB](vistas/visor-carrera-040.png) | [Inspect the revised editor result](vistas/visor-ara-040.png) |

[The compiler checks the two files](src/pareja.mjs) and includes only the two influence streams from the control. Without a control file the player offers the two revised modes. Re-export both files whenever the recipe or pattern changes. The download button always returns the corrected GLB. The compiler checks the matching hash of a small, separate `.ara-cloth.json` file before embedding the leg data. The player makes no network requests. Keep the images and documentation beside the HTML file.

To run the browser checks, install Chromium for Playwright in `examples/atelier/visor` with `npx playwright install chromium`, then run `npm test` there. To rerun the validator, use `node examples/atelier/visor/validar.mjs` from the repository root.

## Where the step in the skirt came from

An automatic fit let neighbouring pleats follow opposite thighs. The short-hem option [shares those weights](../../src/core/garments/short-hem.ts) across the centre. A standard player sees the new joint weights directly. Ara also applies [a pose correction](../../src/three/skirt-legs.ts) to help keep cloth clear of the legs. On an already shared hem it retains half of the skinned separation, which leaves more room for the lining and trim.

**Fitted weights**

![Front, profile and back of the control at 0.40 and 0.70 seconds](comprobaciones/carrera-antes.png)

**Shared weights**

![The same poses with a continuous transition between the thighs](comprobaciones/carrera-despues.png)

| Run | GLB control | GLB shared | Ara CPU control | Ara CPU shared |
| --- | ---: | ---: | ---: | ---: |
| 0.40 s | 35.716× | 2.293× | 18.352× | 1.902× |
| 0.70 s | 28.148× | 1.930× | 9.804× | 1.692× |

Each entry is the maximum deformed length divided by the rest length among 28,363 distinct outer hem edges over 1 mm, with both endpoints below 0.76 m at rest. It describes the most distorted local edge. Three.js and Blender agree on the standard path within the tolerances in [control.mjs](src/control.mjs). The Ara numbers use the CPU counterpart of its shader on matching poses. Compare [GLB](vistas/visor-carrera-040.png) and [Ara](vistas/visor-ara-040.png) in the WebGL player.

The two exported files differ only in the `JOINTS_0` and `WEIGHTS_0` streams. On the improved GLB, the sampled stocking triangles had zero intersections with the checked skirt and lining triangles across 202 poses at 30 Hz, including clip endpoints. The lining and the outer fabric can still touch or intersect. The [layer test](comprobaciones/capas.json) measures that separately. Keeping the same revised weights and changing just the runtime correction reduced lining points within 0.2 mm of the shell from 275 to 19 at 0.40 s and 113 to 13 at 0.70 s. Those counts include contacts close to attached edges.

**Limits.** The samples cover this pattern and body. A discrete intersection check does not establish continuous clearance. This is skeletal deformation with optional pose-based clearance. There is no time-dependent cloth simulation or independent hair motion. Leave `flared` off for trousers, slits and close-fitting dresses. Review the [backlog](BACKLOG.md) before adapting the pack to other bodies or rendering budgets.

## Inspect body fit, cloth motion and texture coordinates

From this checkout open [Comparar.html](diagnostico/Comparar.html), [Cortes.html](diagnostico/Cortes.html) or the illustrated [report](diagnostico/Informe.html) in a browser. These three Spanish-language pages work offline without building the character. Once you build the 3D viewer, they are also linked from **Comparación → Del dibujo al uniforme**. The [Markdown report](diagnostico/LIMITES.md) also renders on GitHub.

[![Front elevation with belt and hem guides](diagnostico/silueta.png)](diagnostico/LIMITES.md)

- **Fit.** At equal projected height the frontal belt spans 9.53% of the drawing and 17.12% of the render. The skirt is wider, yet its width relative to the belt falls from 2.62 to 1.84. The [pattern audit](diagnostico/patron.json) tracks this ratio from 1.92 in the authored OBJ to 1.89 in bind pose and 1.84 at Idle frame 10. The [six parameter samples](diagnostico/controles.json) measure what can change using the existing builder.
- **Layering.** Five horizontal cuts of the source OBJ show 6, 28, 46, 44 and 50 strict segment crossings between the outer pleats and lining, before skinning. The [cross-section viewer](diagnostico/Cortes.html) lets you zoom in and compare the source, bind pose and Idle. These counts do not describe visibility or the total number of 3D triangle intersections.
- **Deformation.** At Wave 0.60 s the [right elbow section](diagnostico/manga.json) retains 80.1% of its bind area. A numerical dual-quaternion experiment restores area but stretches the shoulder trim more. Only linear skinning ships in the GLB. [Different pose histories](diagnostico/trayectoria.json) ending on the same Run matrices give identical CPU results within each player. The Ara correction moves the skirt up to 41.55 mm from the GLB at 0.40 s.
- **Paint.** The dress uses a colour palette. [Identical UV coordinates](diagnostico/materiales.json) can be shared across distant folds. Painting local shadows needs spatial UVs on the relevant panels. The [pack audit](diagnostico/paquete.json) checks the point budget and connectivity before splitting vertices at UV seams.

Use the [diagnostic commands](diagnostico/LIMITES.md#repetir-el-diagnóstico) after the build below. The image comparison and HTML report use Ara's `sharp` and `marked`. The pattern and sleeve measurements need Python with NumPy, tested with Python 3.14 and NumPy 2.5.5. The browser check uses the same Playwright installation as the viewer. Mesh groups and measurement windows belong to this character.

## Rebuild and check the evidence

The checked-in pack already contains the fitted data. To regenerate the original garment sources, use Blender with its glTF importer and NumPy (tested with 5.3.1). These commands regenerate the patterns, atlas, pack and export, replacing the corresponding outputs in this example. Save any manual edits elsewhere first.

```sh
D=examples/atelier
node --import tsx "$D/src/moldes.mts"
blender -b --factory-startup --python-exit-code 1 --python "$D/src/patron.py"
node --import tsx "$D/src/ara.mts" --construir
```

[pack.json](pack/origen/pack.json) declares the two garments, their slots, painted finish and 55 mm heel. [patron.py](src/patron.py) builds the pleats, decorative bands, sleeves, stockings and shoes from the matching reference bodies. [ara.mts](src/ara.mts) paints the atlases, adds an upper-arm coverage mask under the closed sleeves, builds and registers the pack, and calls Ara's own `buildHuman` and `runExport`. To generate the editable scene run `blender -b --factory-startup --python-exit-code 1 --python examples/atelier/src/escena.py`. The garment source scene is `pack/Patrones.blend`. The assembled character is `modelo/Aster.blend`.

Run the following with Bash, Node and Blender. It exports the same recipe twice, disabling `flared` only in memory for the control, then regenerates the numerical evidence. The UV islands, cutoffs and frame counts belong to this reference pack. A new pattern needs its own selection rules.

```sh
bash examples/atelier/src/check.sh
bash examples/atelier/src/falda.sh
```

The [Blender control](comprobaciones/falda-antes.json) and [revised run](comprobaciones/falda-despues.json) cover all four clips. [Three.js control](comprobaciones/motores-antes.json) and [revised run](comprobaciones/motores-despues.json) cover Walk and Run, 56 frames each. `bash examples/atelier/src/renderizar.sh` renders contact sheets. `bash examples/atelier/src/video.sh` additionally requires FFmpeg and ffprobe for a silent, 14-second animation. Rendering on CPU can take a while.

## Provenance

The code follows this repository's [MIT licence](../../LICENSE). The original concept art was generated with OpenAI ImageGen for this example. The pattern, recipes and rendered views were made for this example. Ara supplies the body, motion library and existing accessories. See [MakeHuman and CMU notices](licenses/MakeHuman-CMU.txt). Do not redistribute the motion capture files as a standalone motion library. The viewer bundles the Three.js and Ara notices at build time.
