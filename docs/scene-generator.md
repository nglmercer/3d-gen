# Scene generator

Build a furnished villa or a two-seat coupé locally, inspect the exported geometry, and save a portable GLB plus a small JSON recipe. The browser runs the generator in a worker. It previews the GLB after decoding it with Three.js. The CLI also exports a rigged Ara actor and two examples of tiled PBR surfaces.

| Villa | Coupé |
| --- | --- |
| ![Villa overview](media/scene-generator/villa.webp) | ![Sports coupé](media/scene-generator/coupe.webp) |
| ![Ground floor cutaway](media/scene-generator/interior.webp) | ![Open doors](media/scene-generator/doors.webp) |
| ![Lounge](media/scene-generator/lounge.webp) | ![Dashboard and seats](media/scene-generator/dashboard.webp) |
| ![Kitchen](media/scene-generator/kitchen.webp) | ![Bedroom](media/scene-generator/bedroom.webp) |

## Run it

Use Node 22.12+ or 24 and the root lockfile. The new scene workflow needs no Python, Blender, credentials, remote inference or character data. The TypeScript backend works straight after installation.

```sh
npm ci
npm run build:scene
node out/scene-generator/start.mjs
```

Open the local address printed by Node. The generated folder is portable, including its licence notices. It runs offline on another computer with Node and a WebGL 2 browser. Launch the server there with `node start.mjs`. Alternatively run `npm run dev` from the repository and open `/tools/scene-generator/` on the printed host.

Use the camera menu for individual rooms or the dashboard. Drag to orbit, scroll to zoom and right-drag to pan. Opening the doors in the preview leaves them closed in the file. In Ara the door nodes move with boarding and alighting. **Interior cutaway** changes the file itself. It removes the upper suite and pool-facing glass.

For the Rust backend, install stable Rust, then run the following before building the editor or package CLI. The build uses Cargo's locked dependency-free crate. The resulting `public/scene-kernel.wasm` is ignored by Git. A new editor build picks it up automatically.

```sh
rustup target add wasm32-unknown-unknown
npm run build:scene-kernel
npm run build:scene
```

## Generate files

```sh
npm run generate:scene -- villa --stage
npm run generate:scene -- coupe --stage
npm run generate:scene -- examples/scene-generator/interior.json --out out/interior.glb --stage
npm run generate:scene -- examples/scene-generator/touring.json --out out/touring.glb --stage
npm run generate:scene -- villa --bays 5 --seed 21 --detail draft --backend ts --out out/study.glb
npm run generate:scene -- wheel --stage
npm run generate:scene -- entrance --stage
```

The default destination is `out/<kind>.glb`. Add `--force` to replace an existing output. The command reports sizes and geometry counts. `--stage` rejects files over 8 MiB before writing. The default backend uses the local WASM build when present. `--backend wasm` requires it. A damaged or incompatible module reports an error. The actor and the two surface examples use the TypeScript exporters.

The same command is available in the locally built Ara CLI. This branch does not change the published npm release.

```sh
npx vite build --config packages/cli/vite.config.ts
node packages/cli/dist/cli.js scene coupe --stage --out out/package-coupe.glb
node packages/cli/dist/cli.js set check out/villa.glb
```

### Character data

The package CLI can use Ara's existing verified cache or `ARA3D_DATA`. For a checkout without `public/assets`, install the same pinned data used for the baseline. Run these extraction commands only in a fresh checkout. Keep the data licence with redistributed assets.

```sh
mkdir -p out public/assets
npm pack ara3d-data@1.4.0 --pack-destination out
tar -xzf out/ara3d-data-1.4.0.tgz --strip-components=2 -C public/assets package/assets
npm run generate:scene -- actor --clips idle,walk --stage
```

The actor exports through the existing `buildHuman`, `planExport` and `runExport` pipeline. Keep using the full character exporter for FBX, OBJ and multi-file packages. [Camelia](../examples/atelier/CHARACTER-MIGRATION.md) has a separate JavaScript fitting example with checksummed input data and an in-memory repair for missing helper indices.

## Extend the generator

```ts
import { createKernel, exportScene, generateScene, metrics, parseRecipe } from './src/generator';

const kernel = await createKernel(); // Or pass the WASM file as a Uint8Array.
const recipe = parseRecipe({ kind: 'coupe', seed: 13, paint: '#176467', wheelbase: 2.72 });
const scene = generateScene(recipe, kernel);
const glb = exportScene(scene);
console.log(metrics(scene), glb.byteLength);
```

Recipes use version 1, metres, right-handed coordinates, +Y up and +Z forward. The parser rejects unknown options. It normalizes omitted values and embeds the result in `extras.ara_recipe`.

| Parameter | Range and default | What changes |
| --- | --- | --- |
| `seed` | Integer 0–4294967295, default 17 | Villa palette, plants and water, or upholstery, calipers and spoke design |
| `detail` | `fine` or `draft`, default `fine` | Surface textures, tessellation and small features |
| `bays` | Villa only, integer 2–5, default 3 | Glazing divisions and the study screen |
| `cutaway` | Villa only, boolean, default false | Open ground floor for staging |
| `paint` | Coupé only, default `#a73122` | Body colour in sRGB |
| `wheelbase` | Coupé only, 2.45–2.85 m, default 2.65 | Axles, wheel arches and middle section |

- [Scene data](../src/generator/scene.ts) holds rigid parts, transforms, packed geometry, linear PBR values and an Ara manifest. Build each movable branch and each marker as a top-level group. [Compilation](../src/generator/compile.ts) batches the static descendants by part and material. Hinge origins, steering, axles and seat markers survive.
- [The Rust kernel](../rust/scene-kernel/README.md) transforms positions, inverse-transpose normals and winding, removes degenerate triangles and compacts vertices. Its TS counterpart uses the same layout. The worker loads one instance and transfers the output buffer. Geometry design and GLB serialization remain in TypeScript.
- [Profile lofts](profile-loft.md) provide fluting, creases, bevels and subdivision for the ceramics. The fine scenes reuse Ara's tile painter for embedded surface grain. [SurfaceBuilder](../src/three/surface-builder.ts) demonstrates explicit tangents and colour, normal and packed occlusion/roughness/metallic PNGs on the arched doorway and alloy wheel. [attachDetail](../src/three/surface-detail.ts) checks cost before loading and disposes its own GPU resources on replacement.
- [The actor adapter](../src/generator/actor.ts) returns the character with its rig, baked clips and GLB. A skinned or morphing mesh cannot enter the static batcher. The imported-car adapter measures seated hip height per rig, ride and passenger role. This fixes the previous upright lift applied to the lower sports seat.

## Import in Ara and Stage

The villa includes an `ara_set` manifest, a ground-floor staging area and eleven seat markers. Its `lighting` is `dynamic` and its lightmap table is empty. Existing baked sets retain their lighting. Studio generates its walkable map from the model. The upper suite is a visual set. Upstairs navigation and automated stair traversal are outside this example. The coupé's `ara_prop` manifest targets `sports_car`.

To make an editable walkthrough, follow the [six-shot Stage tour](../examples/scene-generator/tour.md). It combines the villa, the car and a local empty project exported by Stage. The optional `npm run render:tour` command records this project as a silent 720p MP4.

In Stage 3D use **Añadir objeto → Importar GLB**. Raise the villa or cutaway to Y = 1.5 m to expose the lower pool shell above Stage's ground. The actor imports as a model at its bind pose. The animation and morph checks use Ara and Three.js. This workflow does not turn an imported Stage object into an editable Stage actor.

| Stage 3D | |
| --- | --- |
| ![Villa in Stage](media/scene-generator/stage-villa.webp) | ![Car in Stage](media/scene-generator/stage-coupe.webp) |

## Verification

[Measurements and reference renders](scene-measurements.md) record what changed and which comparisons are meaningful.

```sh
npm run typecheck
npm run test:scene-kernel
npm run test:loft
npm run test:pbr
npm run test:scene
npm run test:scene:actor
npm run test:studio:vehicles
npm run test:vehicles
npm run test:props
npx vite build --config packages/cli/vite.config.ts
npm run test:sets
npm run test:scene:cli
SHOTS=out/screens npm run test:scene:browser
```

Install Chromium or set `CHROME` to a local executable. For Stage verification, generate the seven files above and use a separate Stage Engine checkout with the `extensions/stage-characters` scene editor. The test used commit `c34c5c1`. Start its local Vite server on port 4195 or set `STAGE_URL` to the editor's `/?view=scene` route. The check imports each model into a fresh empty scene through the Spanish UI, samples the preview, exports the document, clears the editor, reopens the saved JSON, checks the preview again and compares the embedded GLB bytes on both exports.

```sh
STAGE_EXAMPLES=1 SHOTS=out/stage npm run test:scene:stage
node --import tsx examples/atelier/src/stage-preview.mjs
STAGE_EXAMPLES=atelier SHOTS=out/stage npm run test:scene:stage
```

### Migration scope and licences

The original core, CLI, editor and build on `65614792` were already TypeScript/JavaScript. Its 47 Python files were optional authoring tools, examples and Blender checks. The new generator replaces the need for those tools for the scenes above. It keeps the original authoring files available for prior workflows. The Camelia port rebuilds a specific garment panel. Full dress and boot pattern authoring, Blender scene processing and independent Blender checks remain separate.

[MIT](../LICENSE) covers the code. The villa and coupé carry their author and MIT metadata. The original doorway and wheel geometry and painted tiles carry CC0-1.0 metadata. Keep the [asset and motion-capture notices](../scripts/ASSETS_LICENSE.txt) and any selected pack's attribution when redistributing character data.
