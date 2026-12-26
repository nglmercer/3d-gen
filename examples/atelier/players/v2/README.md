# Atelier and Lirio · Camelia v2

This study compares Ara's live editor, an independent Three.js GLTFLoader and Blender. The [v1 control and gallery](../README.md) remain separate. This directory is for the newer pack, including the five named clips and the portable hem joints.

[Pack, GLB and import cost comparison](comparison.md) · [Run across the four GLBs](run.csv) · [All three players](samples.csv) · [WebGL2 and surface checks](feedback.json)

## What the comparison holds constant

The [fixture generator](../v2.mts) exports four complete characters using the same Ara checkout. It checks the 34 facial targets and the names and order of the clips. Each dress uses a white base-colour factor, `KHR_materials_unlit` and the exact PNG stored in the corresponding pack. The code verifies those texture bytes in each GLB. The comparison uses the file alone in both external players.

| Fixture | Garment pack | Body, hair and face | Clips | Purpose |
| --- | --- | --- | --- | --- |
| Control | v1 | Original Atelier | 4 | Reproduce the entire original GLB, verified by SHA-256 |
| Matched | v2 | Original Atelier | 4 | Change only the pack, including its geometry, atlas and rig options |
| Atelier | v2 | Current Atelier | 5 | Measure the current full example |
| Lirio | v2 | Current Lirio | 5 | Test another body, face and haircut |

Only **Control → Matched** isolates the pack change. The difference includes all garment changes. The PNG and total file sizes are measured separately. The garment point limit applies before UV seam splitting. The GLB stores split vertices, and its total also includes the rest of the character.

The independent Three.js player also loads both four-clip controls after its release captures. This extra pass records all 22 Run poses from each GLB without rendering them. The [comparison](comparison.md) applies the same 117 mm band to all four cases. To rerun just these two traces, use `node examples/atelier/players/web.mjs --v2 --controls` after generating the fixtures.

Both release recipes use the same 400 × 560 orthographic camera and frame indices in all three players. The 57 poses comprise Idle 10, Wave 15, Walk 0–31, Run 0–21 and Reference 0 at 30 Hz. The browser renders the editor shader and records its CPU equivalent. Plain editor skinning is also measured on the same joints, so the report can attribute displacements to the shader. A maximum disagreement of 0.01 mm is allowed between equivalent paths. The 117 mm band above the bottom of the outer panel matches the [v2 hem measurement](../../src/motores.mts). The v1 gallery used a different band. Clearance is signed against Ara's tapered thigh envelopes. A negative result alone cannot establish a visible intersection.

Loop closure is checked separately. The generator reads the first and last local rotation of every bone directly from each GLB. It normalises quaternion lengths and treats opposite signs as the same orientation. A looping mixer could return the initial pose at the end and conceal a missing key. Walk retains frame 32 at 1.066667 s and adds a fractional key at 1.075 s on the new hem rigs. Run already ends at 0.7333 s. The v2 limit is 0.001° per joint at the seam. The test covers endpoint orientations only.

## Timing protocol

Each player warms all four assets once. Four timed passes follow in balanced order. Each input takes each position once. Within the four passes every ordered pair of distinct neighbours occurs once. Browser imports use a new loader, uncached loopback fetch, embedded images and `parseAsync`. Timing stops before hashing and rendering. Blender resets the scene before each local import and verifies the file hash outside the timer. The warm-up and individual results remain in the report. The medians of transfer time, parsing time and total time are calculated independently. Comparisons are meaningful within each player under these conditions.

## Reading back the shader and checking occluded surfaces

The separate [WebGL2 probe](../feedback.js) runs outside the timing study. It instruments the builder's material after Three and Ara have prepared the shader. Two extra outputs record the skinned position and the final position after `SkirtLegs`. Indexed drawing cannot be used during transform feedback, so the probe replays the same vertex IDs as points with rasterisation disabled, then allows the original indexed draw to proceed. Both draws use Three's program, attributes, bone textures and uniforms. The probe reads the resulting float32 buffer. Chromium uses ANGLE with **SwiftShader**, a software implementation of the graphics pipeline. Hardware-specific GPU performance and driver differences remain untested.

For every sampled Run frame the [geometry check](../feedback.py) compares the exterior panel against three independent traces. These are the builder's plain skinning, the CPU cloth calculation and the external GLB player. `threeTraceMaxMm` compares the GLB against the uncorrected shader output. `threeFinalTraceMaxMm` includes Ara's correction. The latter displacement is expected, including when the baked loop is seamless.

The Blender BVH checks all exterior panel triangles plus every other Dress triangle with a vertex above the shader's `hang > 0.001` threshold. It tests against all actual Skin, Shoes, Briefs and Gloves triangles, before and after correction. `contacts` contains intersecting triangle-pair counts by material, with separate tallies for the exterior panel. An empty object means zero detected pairs. Changes in face direction above 90° are also counted for triangles larger than 0.01 mm², with a separate count for triangles shrinking past that cutoff. The test can detect intersections hidden from the camera. It covers the sampled instants and named pairs only. It does not check self-contact between fabric layers, subframes or complete containment.

## Reproduce

Use the [same dependencies as v1](../README.md#reproduce), with Git history through `a7d6edf`. From the repository root run the commands below.

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 GOMAXPROCS=1 LP_NUM_THREADS=1
bash examples/atelier/players/control.sh
node --import tsx examples/atelier/players/v2.mts
node examples/atelier/players/web.mjs --v2
node examples/atelier/players/web.mjs --v2 --feedback
blender -b --factory-startup --offline-mode --disable-autoexec -t 1 --python-exit-code 1 --python examples/atelier/players/blender.py -- --v2
blender -b --factory-startup --offline-mode --disable-autoexec -t 1 --python-exit-code 1 --python examples/atelier/players/feedback.py --
python3 examples/atelier/players/report.py --v2
node examples/atelier/players/verify.mjs --v2
```

The [control script](../control.sh) uses `git show` for the old recipe and pack. It needs no archived GLB. Each release export must match its corresponding example file when that file exists. Rebuild outdated local exports using the parent example instructions. The four GLBs and raw traces stay under the ignored `players/work/v2/` directory.

For a development check, append `--draft` to the generator and the verifier. This mode allows an outdated local example GLB, keeps the same geometric samples, shortens browser frame timing and reduces Blender render quality. The report then stays under `work/v2/`. The full run writes only the v2 evidence here.
