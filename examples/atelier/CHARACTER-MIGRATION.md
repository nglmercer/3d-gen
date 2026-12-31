# Camelia stocking rebuild in JavaScript

This command regenerates the stocking panel of the [Camelia pack](pack/Aster.ara-pack.json), refits the combined footwear and writes an installable Ara pack. It reuses the existing boots, dress, attribution and atlas outside the stocking tile. It runs with Node and the repository's TypeScript loader. No Python, Blender, account, external compute, additional packages or viewer installation is required.

## Run from the repository root

Install the root lockfile once with `npm ci`. This example was checked on Linux with Node 24.22.3. The first run needs network access for about 81 MB of pinned CC0 data.

```sh
node --import tsx examples/atelier/src/stocking-pack.mjs
```

The command checks the untinted result against the tracked pack byte for byte before writing `out/atelier/Aster.ara-pack.json`. An identical existing output is accepted. A different existing file is left alone. Supply a path inside the repository's ignored `out/` and a six-digit sRGB multiplier for a separate colour variant.

```sh
node --import tsx examples/atelier/src/stocking-pack.mjs out/atelier/Aster-rose.ara-pack.json ffa8c0
node --import tsx --test examples/atelier/src/stockings.test.mjs
```

Install one variant at a time in a clean editor origin, then open [Atelier](modelo/Atelier.params.json) or [Lirio](modelo/Lirio.params.json). Both variants deliberately retain the IDs `aster/uniforme` and `aster/botines`. The pack command leaves the original pack, viewer, recipes and `public/assets` unchanged.

## Why a source mesh is needed

The CLI release and `ara3d-data@1.4.0` ship a playable `base.pack` with SHA-256 `5601a457a91e76c20ae11e02623724bcbf4d81dce58a3e039ae50decd67f296e`. It omits the `tights` index array that [fitGarment](../../src/core/packs/fit-garment.ts) needs for a new fit. This helper is a smooth fitting surface on the body. The actual stocking geometry is generated separately.

[stocking-data.mjs](src/stocking-data.mjs) verifies each file by size and SHA-256, including cached files. The ZIP is read in memory. The OBJ contains two `helper-tights` sections, whose 2,650 quads supply 10,600 zero-based indices in file order. The loader adds only those indices to the decoded base in memory. Re-encoding the entire result must match the independently source-built reference `8c2dbe9e0bc8f619ad625df8ce298fe73a864dfeda49855f17b2ac5cda65ead2`.

| File in `out/atelier/cache/` | Pinned source | SHA-256 |
| --- | --- | --- |
| `ara3d-data-eb83ce99dc8f.zip` | [Ara CLI release](https://github.com/olatunde85/3d-gen/releases/download/cli-data/ara3d-data-eb83ce99dc8f.zip) from [data-version.json](../../packages/cli/src/data-version.json) | `eb83ce99dc8f047c1eeb746a1f032b01be6523aaf1a1b4790c9e70816197e213` |
| `base-a8bc2d54.obj` | [MakeHuman CC0 mesh at a8bc2d54](https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj) | `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c` |

For offline use, populate that cache with the two files before running the command. On machines with a required HTTP proxy, Node 24 users can set `NODE_USE_ENV_PROXY=1`. To use an installed character library, set `ARA3D_DATA` to its asset directory. This bypasses the ZIP. A matching full base bypasses both downloads. An incompatible base is rejected. Other files supplied through this override come from the selected directory, so use the pinned archive for reproducible results.

## What is generated

1. [stocking-pack.mjs](src/stocking-pack.mjs) applies the female reference morphs and arches the feet for 55 mm heels. It recovers the boot positions from the stored triangle references, weights and offsets.
2. [stockings.mjs](src/stockings.mjs) selects leg and pelvic quads, subdivides each into nine shared-edge quads, smooths within a 0.94 mm displacement cap and offsets the surface. Cuts at 160 and 824 mm share new edge vertices. The result has 9,909 vertices, 9,850 faces and 39,232 corners.
3. [stocking-colour.mjs](src/stocking-colour.mjs) shades the silk, ankle and hem. [stocking-palette.mjs](src/stocking-palette.mjs) uses the original polygon corners for two principal colour axes, producing 678 UV pairs and a 64 × 64 RGB tile. The optional tint applies only to this tile at (384, 320) in the 512 × 512 footwear atlas.
4. The adapter joins the regenerated panel 46 to Camelia boot parts 0–45. The core fitter computes fresh three-point garment bindings and the skin coverage mask. Character assembly later assigns four bone influences per exported vertex.

## Regression evidence and limits

The test removes the stored stocking bindings, topology, UVs, coverage mask and tile before rebuilding. The rebuilt pack must match the original SHA-256. The test also checks every tile channel, tint isolation, the full base fingerprint, malformed inputs and both character recipes.

| Pack | Bytes | SHA-256 |
| --- | ---: | --- |
| Untinted | 8,125,795 | `33f4be71d22e7a1665ec02d6c15253ec9d0339fec73c97b36ccadb06d9fe4b43` |
| Rose `ffa8c0` | 8,124,711 | `a8f8fc0ab26b9f8e52ba6c31bed5c6b5df30b73705e5f4d1e0c73a2d057093e8` |

The tests generate GLBs in memory and check joint indices, weight sums, 89 joints, 34 facial morphs and five clips (Idle, Walk, Run, Wave and the example's Reference). Each reference has zero Khronos validator errors and two generated tangent-space warnings. The GLBs exceed Stage's 8 MiB model limit.

| Reference | Triangles | GLB bytes |
| --- | ---: | ---: |
| [Atelier](comprobaciones/Atelier.glb.validation.json) | 355,030 | 19,240,812 |
| [Lirio](comprobaciones/Lirio.glb.validation.json) | 304,942 | 16,903,720 |

## Separate previews for Stage

Run [stage-preview.mjs](src/stage-preview.mjs) from the repository root after `npm ci`. It reads the original pack and recipes and uses the pinned library and cache described above. It works independently of the stocking rebuild and refuses to overwrite a different file. Import either generated file with **Importar GLB** in Stage's scene editor.

```sh
node --import tsx examples/atelier/src/stage-preview.mjs
```

| File | Triangles | GLB bytes | Bytes below 8 MiB |
| --- | ---: | ---: | ---: |
| `out/atelier.glb` | 303,740 | 8,345,524 | 43,084 |
| `out/lirio.glb` | 287,116 | 7,890,204 | 498,404 |

These previews use Ara's low detail setting and keep all triangles it generates. Each GLB includes 89 joints, 34 facial morphs and the Idle and Walk clips. Use the full versions for Run, Wave and Reference. Importing a scene model does not enable character playback controls.

The packer splits the dress across two primitives for 16-bit indices. Positions stay at full precision. Joint IDs fit in one byte. Each positive skin influence survives conversion to normalized 16-bit weights that sum to 65,535 per vertex. Only unlit materials omit normals and use normalized 16-bit UVs. The dress atlas shrinks from 2,048 to 1,024 pixels per side and the two normal maps from 512 to 256. The output needs no geometry decoder.

The command checks the byte limit, triangle count, morph names, clips and Khronos validator results. Each preview had zero errors and two generated tangent-space warnings. Comparing every triangle corner against the low-detail export found identical positions and joint IDs, maximum weight error below 0.000035 and maximum UV error below 0.000008. Three.js loaded eight skinned primitives and animated 40 joints in Walk. The packing layout is specific to these two recipes. Changes to their materials, textures or geometry can exceed the size limit.

## Scope of the migration

The boot boundary and palette layout are specific to the checked-in Camelia design. Editing or replacing the boot geometry requires a new part map. This workflow leaves the pattern authoring for boots, dress, cape and ornaments, the paint-ready Blender scenes, secondary-motion baking, independent collision diagnostics and render comparisons to their existing tools. Matching the pack and GLBs does not establish collision-free motion for new clips or parity with native Blender authoring.

At [main 65614792](https://github.com/nglmercer/3d-gen/tree/656147921526f170cd895f3c270262c551601916), the 47 tracked Python files comprised 19 Atelier authoring scripts, 17 Atelier diagnostics, player checks and expression tools, three Blender export checks, two Studio prop scripts and six Studio set scripts. Those optional workflows are outside this command. The JavaScript port follows the [repository MIT license](../../LICENSE). Keep the [MakeHuman and CMU notices](licenses/MakeHuman-CMU.txt) and pack attribution with redistributed materials.
