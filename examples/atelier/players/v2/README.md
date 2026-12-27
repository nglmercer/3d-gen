# Atelier and Lirio · Camelia v2

This study compares Ara's live editor, an independent Three.js GLTFLoader and Blender. The [v1 control and gallery](../README.md) remain separate. This directory is for the newer pack, including the five named clips and the portable hem joints.

[Pack, GLB and import cost comparison](comparison.md) · [Run across the four GLBs](run.csv) · [All three players](samples.csv) · [WebGL2 and surface checks](feedback.json)

## Measured versions

The checks used the generator at [ffc3a4b](https://github.com/nglmercer/3d-gen/commit/ffc3a4b017725e0ca5d3ce485cdfd69a574165fb) and the two recipes, pack and Reference pose from [6e21467](https://github.com/nglmercer/3d-gen/commit/6e21467). Regenerating both releases reproduced their GLBs byte for byte. The [machine-readable report](report.json) records the full SHA-256 digests. Each file contains 34 named facial targets, 89 joints and five clips.

| Name | SHA-256 prefix | Panel vertices | Ara vs Three | Blender vs Three |
| --- | --- | ---: | ---: | ---: |
| Atelier | `791094dedbf8` | 25,978 | 0.000239 mm | 0.000481 mm |
| Lirio | `2966bf128659` | 25,978 | 0.000128 mm | 0.000498 mm |

The distances are the maximum panel position differences over 57 poses using ordinary skinning. Across all checked joint positions the largest difference was 0.000804 mm. The live cloth correction is measured separately below. Load times come from a shared Linux VM during a batch render. The job ran on two logical CPUs, with one Blender thread and software graphics. The Control includes a 4.85 s outlier in Three.js. These timings do not predict interactive GPU performance on a desktop. The timing ranges for Control and Matched overlap in both players, so these trials cannot establish a speed improvement.

Across 28 shader readbacks per body, none of the 2,376 lining vertices came within 0.2 mm of the exterior. The closest measured gaps after correction were 6.085 mm on Atelier and 5.747 mm on Lirio. The surface tests found zero intersecting lining/exterior pairs. The maximum CPU versus shader displacement error was 0.002143 mm. [Distances and contacts by clip](comparison.md#lining-and-exterior-pleats).

## Same poses, three players

| Pose | Ara builder | Three.js GLTFLoader | Blender |
| --- | --- | --- | --- |
| Atelier · Reference | ![Atelier in Ara](shots/Atelier-builder-reference.png) | ![Atelier in Three](shots/Atelier-three-reference.png) | ![Atelier in Blender](shots/Atelier-blender-reference.png) |
| Atelier · Run 0.40 s | ![Ara at 0.40 s](shots/Atelier-builder-12.png) | ![Three at 0.40 s](shots/Atelier-three-12.png) | ![Blender at 0.40 s](shots/Atelier-blender-12.png) |
| Atelier · Run 0.70 s | ![Ara at 0.70 s](shots/Atelier-builder-21.png) | ![Three at 0.70 s](shots/Atelier-three-21.png) | ![Blender at 0.70 s](shots/Atelier-blender-21.png) |
| Lirio · Reference | ![Lirio in Ara](shots/Lirio-builder-reference.png) | ![Lirio in Three](shots/Lirio-three-reference.png) | ![Lirio in Blender](shots/Lirio-blender-reference.png) |
| Lirio · Run 0.40 s | ![Ara at 0.40 s](shots/Lirio-builder-12.png) | ![Three at 0.40 s](shots/Lirio-three-12.png) | ![Blender at 0.40 s](shots/Lirio-blender-12.png) |
| Lirio · Run 0.70 s | ![Ara at 0.70 s](shots/Lirio-builder-21.png) | ![Three at 0.70 s](shots/Lirio-three-21.png) | ![Blender at 0.70 s](shots/Lirio-blender-21.png) |

## What the comparison holds constant

The [fixture generator](../v2.mts) exports four complete characters using the same Ara checkout. It checks the 34 facial targets and the names and order of the clips. Each dress uses a white base-colour factor, `KHR_materials_unlit` and the exact PNG stored in the corresponding pack. The code verifies those texture bytes in each GLB. The comparison uses the file alone in both external players.

| Fixture | Garment pack | Body, hair and face | Clips | Purpose |
| --- | --- | --- | --- | --- |
| Control | v1 | Original Atelier | 4 | Check the original four-clip character, including the rotation comparison below |
| Matched | v2 | Original Atelier | 4 | Change only the pack, including its geometry, atlas and rig options |
| Atelier | v2 | Current Atelier | 5 | Measure the current full example |
| Lirio | v2 | Current Lirio | 5 | Test another body, face and haircut |

The historical control exported on the Linux runner differed from the first v1 file in one float32 component of an Idle rotation on `HeadTop_End`, of order 10⁻¹⁸. Both raw SHA-256 digests are recorded in the control entry. [The secondary fingerprint](../fingerprint.mjs) copies the file, writes positive zero for rotation components smaller than 10⁻¹² in absolute value and hashes the entire copy. It does not change the player input or the exact hash checks for the two releases.

Only **Control → Matched** isolates the pack change. The difference includes all garment changes. The PNG and total file sizes are measured separately. The garment point limit applies before UV seam splitting. The GLB stores split vertices, and its total also includes the rest of the character.

Here **Control** means the original v1 character from `a7d6edf`. The separate `comprobaciones/Control*.glb` exports in [the clothing study](../../src/cuerpo.mts) isolate the effect of the dress weights while retaining the v2 bodies, mesh, skeleton and clips. Those files are outside the four-file timing study.

The independent Three.js player also loads both four-clip controls after its release captures. This extra pass records all 22 Run poses from each GLB without rendering them. The [comparison](comparison.md) applies the same 117 mm band to all four cases. To rerun just these two traces, use `node examples/atelier/players/web.mjs --v2 --controls` after generating the fixtures.

Both release recipes use the same 400 × 560 orthographic camera and frame indices in all three players. The 57 poses comprise Idle 10, Wave 15, Walk 0–31, Run 0–21 and Reference 0 at 30 Hz. The browser renders the editor shader and records its CPU equivalent. Plain editor skinning is also measured on the same joints, so the report can attribute displacements to the shader. A maximum disagreement of 0.01 mm is allowed between equivalent paths. The 117 mm band above the bottom of the outer panel matches the [v2 hem measurement](../../src/orilla.mjs). The v1 gallery used a different band. Clearance is signed against Ara's tapered thigh envelopes. A negative result alone cannot establish a visible intersection.

Loop closure is checked separately. The generator reads the first and last local rotation of every bone directly from each GLB. It normalises quaternion lengths and treats opposite signs as the same orientation. A looping mixer could return the initial pose at the end and conceal a missing key. Walk retains frame 32 at 1.066667 s and adds a fractional key at 1.075 s on the new hem rigs. Run already ends at 0.7333 s. The v2 limit is 0.001° per joint at the seam. The test covers endpoint orientations only.

## Timing protocol

Three.js and Blender each warm all four assets once. Four timed passes follow in balanced order. Each input takes each position once. Within the four passes every ordered pair of distinct neighbours occurs once. Browser imports use a new loader, uncached loopback fetch, embedded images and `parseAsync`. Timing stops before hashing and rendering. Blender resets the scene before each local import and verifies the file hash outside the timer. The warm-up and individual results remain in the report. The medians of transfer time, parsing time and total time are calculated independently. Comparisons are meaningful within each player under these conditions.

## Reading back the shader and checking occluded surfaces

The separate [WebGL2 probe](../feedback.js) runs outside the timing study. It instruments the builder's material after Three and Ara have prepared the shader. Two extra outputs record the skinned position and the final position after `SkirtLegs`. Indexed drawing cannot be used during transform feedback, so the probe replays the same vertex IDs as points with rasterisation disabled, then allows the original indexed draw to proceed. Both draws use Three's program, attributes, bone textures and uniforms. The probe reads the resulting float32 buffer. Chromium uses ANGLE with **SwiftShader**, a software implementation of the graphics pipeline. Hardware-specific GPU performance and driver differences remain untested.

For every sampled Run frame, Walk frames 0, 8 and 24, Idle 10, Wave 15 and Reference 0, the [geometry check](../feedback.py) compares the exterior panel against three independent traces. These are the builder's plain skinning, the CPU cloth calculation and the external GLB player. `threeTraceMaxMm` compares the GLB against the uncorrected shader output. `threeFinalTraceMaxMm` includes Ara's correction. The latter displacement is expected, including when the baked loop is seamless.

The Blender BVH checks all exterior panel triangles plus every other Dress triangle with a vertex above the shader's `hang > 0.001` threshold. It tests against all actual Skin, Shoes, Briefs and Gloves triangles, before and after correction. `contacts` contains intersecting triangle-pair counts by material, with separate tallies for the exterior panel. An empty object means zero detected pairs. Changes in face direction above 90° are also counted for triangles larger than 0.01 mm², with a separate count for triangles shrinking past that cutoff.

The second check extracts the lining (tile 105) and exterior pleats (panel 82) via the GLB UVs. For each layer it uses the actual feedback vertices before and after correction. `layers` records triangle-pair intersections, distance from each lining point to the outer surface and signed radial separation. The latter follows the [layer study](../../src/capas.py). Select the top 44 mm of lining once at rest. In each pose cast rays from the current ring's centroid through its vertices. Subtract the radius of the lining from the distance to the first shell hit. A positive result puts the outer surface beyond that lining vertex.

For both versions of the shader output the verifier requires both gaps to exceed 0.2 mm, zero intersecting shell/lining pairs and zero strict triangle crossings within either panel. Walk frame 0 specifically covers the returning pleat on Lirio. These checks include triangles hidden from the camera. They cover the sampled instants and named pairs only. Coplanar contact, complete containment, other trims and intermediate times remain outside this test.

## Reproduce

Use the [same dependencies as v1](../README.md#reproduce), with Git history through `a7d6edf`. From the repository root, run `bash examples/atelier/players/run-v2.sh`. The [script](../run-v2.sh) runs each stage in sequence. Add `--draft` for a shorter local check. To run the stages individually, use the commands below.

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 GOMAXPROCS=1 LP_NUM_THREADS=1
bash examples/atelier/players/control.sh
node --import tsx examples/atelier/players/v2.mts
PLAYERS=builder node examples/atelier/players/web.mjs --v2
PLAYERS=three,cost node examples/atelier/players/web.mjs --v2
node examples/atelier/players/web.mjs --v2 --feedback Atelier
node examples/atelier/players/web.mjs --v2 --feedback Lirio
blender -b --factory-startup --offline-mode --disable-autoexec -t 1 --python-exit-code 1 --python examples/atelier/players/blender.py -- --v2
blender -b --factory-startup --offline-mode --disable-autoexec -t 1 --python-exit-code 1 --python examples/atelier/players/feedback.py --
python3 -B examples/atelier/players/report.py --v2
node examples/atelier/players/verify.mjs --v2
```

The [control script](../control.sh) uses `git show` for the old recipe and pack. It needs no archived GLB. Each release export must match its corresponding example file when that file exists. Rebuild outdated local exports using the parent example instructions. The four GLBs and raw traces stay under the ignored `players/work/v2/` directory.

The script uses a separate Chromium process for each of the browser stages. The offline verifier checks the release hashes and evidence files without launching a browser. Add `--with-models` to check the locally rebuilt historical control as well.

For a development check, append `--draft` to the generator and the verifier. This mode allows an outdated local example GLB, keeps the same three-player pose traces, reduces the Run shader samples to frames 12 and 21, shortens browser frame timing and reduces Blender render quality. The report then stays under `work/v2/`. The full run writes only the v2 evidence here.
