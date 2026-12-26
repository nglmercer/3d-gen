# Aster v1 · Garment playback across Ara, Three.js and Blender

[Open the offline comparison](gallery.html) after downloading this folder. Switch the body, garment or instant of the run. Each view is an actual capture. The gallery also links to the complete editor windows for [Camelia](shots/dressA-editor.png), [the procedural mini](shots/skirtA-editor.png) and [uniform trousers](shots/trousersA-editor.png).

This is the original **v1 control with four clips** for [issue #2](https://github.com/nglmercer/3d-gen/issues/2), using Ara and the pack at [a7d6edf](https://github.com/nglmercer/3d-gen/tree/a7d6edf/examples/atelier). The dress A export and its sidecar matched the v1 example byte for byte. The figures describe that revision. See the [separate v2 study](v2/README.md) for the revised pack and its load comparison. The two studies use separate output folders. They leave the example model and the builder unchanged.

| Run at 0.40 s | Editor | Three.js, GLB alone | Blender | Three.js with Ara |
| --- | --- | --- | --- | --- |
| Camelia A | ![Editor](shots/dressA-builder-12.png) | ![GLTFLoader](shots/dressA-three-12.png) | ![Blender](shots/dressA-blender-12.png) | ![Corrected](shots/dressA-adjusted-12.png) |
| Mini A | ![Editor](shots/skirtA-builder-12.png) | ![GLTFLoader](shots/skirtA-three-12.png) | ![Blender](shots/skirtA-blender-12.png) | ![Corrected](shots/skirtA-adjusted-12.png) |

## Which differences matter?

The plain GLB agreed with Blender to **0.00087 mm** or better at every sampled panel vertex. Raw skinning in the live editor agreed with GLTFLoader within **0.00019 mm**. The editor then moves some vertices up to **41.55 mm** on Camelia A and **114.59 mm** on the procedural mini A. The separate [adapter](correction.js) reproduced the editor's corrected coordinates within **0.00019 mm**. Trousers had **zero** correction.

The table shows the worst edge stretch and minimum radial clearance over the 22 Run frames. The two extrema may occur in different poses. A 2× edge doubles its rest length. Negative distances mean the cloth lies inside a conservative leg envelope. Ara derives that envelope from skin percentiles. Tight clothing can already lie inside it when standing. These numbers do not count visible skin intersections.

| Case | Hem edges | Stretch, GLB → editor | Clearance at rest | Clearance, GLB → editor | Max correction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Camelia A | 28,363 | 2.293× → 1.902× | +6.42 mm | −8.36 → +4.91 mm | 41.55 mm |
| Camelia B | 32,639 | 2.277× → 1.893× | +6.30 mm | −12.44 → +4.27 mm | 47.79 mm |
| Mini A | 3,046 | 5.373× → 4.790× | −37.63 mm | −83.20 → −46.38 mm | 114.59 mm |
| Mini B | 3,527 | 6.352× → 5.638× | −46.99 mm | −82.22 → −52.55 mm | 141.84 mm |
| Trousers A | 406 | 1.601× → 1.601× | −39.40 mm | −55.20 → −55.20 mm | 0 mm |
| Trousers B | 384 | 1.543× → 1.543× | −51.89 mm | −60.72 → −60.72 mm | 0 mm |

**Keep the GLB usable on its own.** Joint weights, the game skeleton, 34 facial targets and Idle, Walk, Run and Wave travel in each file. A player can add [SkirtLegs](../../../src/three/skirt-legs.ts) when leg clearance matters. It moves Camelia's outer panel outside the measured envelope on Run. The fitted mini still stretches substantially. Its pattern and skinning need attention before enabling secondary motion. Trousers need neither the shader nor a sidecar.

## What was measured

- The [six fixtures](cases.mts) start with the same anime recipe. A uses the original proportions. B changes height to 0.70, weight to 0.62, muscle to 0.50 and proportions to 0.85. Resulting heights are 1.66–1.68 m and 1.96–1.98 m. The procedural pieces wear sneakers and a silk blouse. Camelia retains its heeled boots. Its fitted OBJ dress uses the public pack’s dress slot. No private sewn catalogue assets are required.
- The [browser test](web.mjs) opens `/app/#demo`, loads the pack, updates the actual store, waits for its worker and uses the live [viewer](../../../src/app/viewer.ts). The probe advances the editor clock per sample, bypasses crossfades and renders the existing materials. A fresh page loads only the GLB with Three.js GLTFLoader. A third page adds the optional adapter for the two skirts. Assets stay on loopback. Vite runs without an accounts server, so the optional local `/api/auth/me` request may return 404.
- [Blender](blender.py) imports the same bytes and selects the armature and shape-key action slots at 30 Hz. All players use a 400 × 560 orthographic view, 2.17 m vertical span, 1.05 m target height, −48° yaw, no root motion. The screenshots are at Run frames 12 and 21. The editor window shows the independent default FBX download button. The selected benchmark GLB comes from Ara’s export pipeline. The additional samples are Idle 10, Wave 15, Walk 0–31 and all Run frames 0–21. Lighting, material interpretation and tone mapping vary. Shadows are off for browser timing.
- The CPU counterpart of the editor shader (`Viewer.vertexPosition`) provides the measured positions. The captures exercise the WebGL shader. The test reads a pixel to synchronize timing, without reconstructing positions from framebuffer pixels. All 56 poses per case check the same panel and six leg joints in metres. Blender vertices match rest positions in the same material to within 0.001 mm. The parity assertion is 0.01 mm. It applies to equivalent paths, including adjusted GLTFLoader versus the live editor.
- [Analysis](report.py) uses unique triangle edges longer than 1 mm in the lowest 92.08 mm of each panel, scaled by stature. This retains Camelia A's existing Y < 0.760 m measurement. Trousers use the cuffs. Clearance uses cloth vertices whose rest height is between hip and knee. Project onto each thigh segment, interpolate its [four radii](../../../src/core/legs.ts), subtract the radius from the point-to-axis distance, then take the smaller result. Trousers borrow radii from the matching mini after checking the same joint positions. The signed distance excludes shader margins. Hem, lining and trim can differ. The Camelia sample covers the outer panel only.

[Per-frame CSV](samples.csv) includes stretch maxima and p99, additional vertical edge separation, minimum and p05 clearance, percentage inside the envelope and peak difference from plain GLB. [Machine-readable results](report.json) include file and screenshot SHA-256, target names, leg profiles, individual timings and worst values by clip.

## Cost on this host

| Case | GLB bytes | Sidecar bytes | Editor build / fps | Three load / fps | Extra adapter setup / adjusted fps | Blender load / s per still |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Camelia A | 17,361,028 | 41,144 | 15,125 ms / 0.25 | 587 ms / 0.56 | 134 ms / 0.38 | 3,419 ms / 13.7 s |
| Camelia B | 17,364,156 | 36,993 | 12,778 ms / 0.23 | 621 ms / 0.55 | 135 ms / 0.32 | 5,330 ms / 16.4 s |
| Mini A | 8,111,748 | 7,106 | 10,069 ms / 0.62 | 11,713 ms / 1.18 | 121 ms / 0.82 | 1,057 ms / 11.2 s |
| Mini B | 8,165,816 | 7,095 | 4,207 ms / 0.69 | 593 ms / 1.25 | 40 ms / 0.55 | 1,104 ms / 11.6 s |
| Trousers A | 7,103,616 | 0 | 3,073 ms / 0.75 | 408 ms / 1.54 | — | 1,254 ms / 11.4 s |
| Trousers B | 7,108,188 | 0 | 2,826 ms / 0.81 | 371 ms / 1.41 | — | 936 ms / 12.7 s |

The first plain GLTFLoader load (Mini A) was an outlier at 11.71 s, including 0.27 s for transfer. The five subsequent loads took 0.37–0.62 s. This single pass cannot isolate the delay. Pack registration took an additional 1.47 s once in the editor.

The optional adapter adds **14,434 bytes** of minified JavaScript (**5,895 bytes** gzip) when bundled separately with Three external. Each sidecar adds the per-vertex hang field, leg measurements and bone metadata. The test binds the sidecar to its GLB using SHA-256. The standalone GLB adds zero bytes for this feature. Ordinary playback never loads the adapter.

The benchmark ran on a shared AMD BC-250 under Linux. The entire Chromium job was pinned to one CPU with SwiftShader and low scheduling priority. Browser measurements cover one load and 22 warm frames, including pose, rendering and a synchronized pixel read at the fixed resolution. The first frame and one more warm-up are excluded. The editor load includes worker generation, display setup and texture readiness after pack registration. Three load includes loopback transfer and GLTFLoader parsing. Adapter setup covers the extra import, fetch, decompression and attachment. Blender load measures the importer with a warm filesystem cache. Blender render time covers two offline CPU stills including PNG writing. Its separate `runFps` field measures dependency graph updates only. Throughput is the reciprocal of mean frame time. These numbers do not predict interactive GPU performance.

## Does a little inertia help?

[The experimental proxy](proxy.js) binds four rings of 24 points. The top 24 track explicit garment vertices. The others follow damped springs with two substeps per 30 Hz tick. Four tapered leg envelopes limit secondary displacement. Tight cloth keeps the clearance of its incoming pose where a full radius would inflate the garment. Bilinear transfer spreads offsets across the panel. This experiment replays the adjusted coordinates in Node. None of the gallery shots include the proxy. Disabling it leaves the complete original GLB available.

[Motion checks](motion.mjs) replay nine Run loops, skip three warm-ups, then hold frames 12 and 21 for one second each. The seam is the largest point displacement from frame 21 to 0. Compare it with p95 of the largest within-loop steps. The last two loops repeated frame 0 within 0.0001 mm. All holds settled by one second. With only pose correction a held frame remains still.

| Case | First step after stop at 0.40 / 0.70 s | Seam / interior p95 | CPU median / p95 | Peak stretch with proxy |
| --- | ---: | ---: | ---: | ---: |
| Camelia A | 7.76 / 9.85 mm | 50.59 / 63.71 mm | 1.09 / 7.34 ms | 1.968× |
| Camelia B | 9.44 / 9.43 mm | 57.29 / 72.67 mm | 1.05 / 3.13 ms | 1.970× |
| Mini A | 11.46 / 11.91 mm | 48.34 / 67.30 mm | 0.17 / 0.23 ms | 4.958× |
| Mini B | 12.96 / 10.53 mm | 57.21 / 75.96 mm | 0.14 / 0.30 ms | 5.918× |

Timings cover 132 solver and transfer steps per garment, excluding rendering and initial binding. The proxy adds 2,442 minified bytes (1,141 gzip). Its binding arrays use 518,704 bytes for Camelia. It creates motion after a stop, but peak stretch increases in all four cases. On B the mini's minimum clearance also falls from −52.55 to −55.04 mm. Keep this experiment opt-in. Corrective joints would carry precomputed motion in ordinary players. Sparse morphs would require a panel-specific delta stream plus target tracks alongside the facial animation. Neither alternative was included in this four-clip control.

## Reproduce

Follow [the parent setup](../README.md) for Ara assets and dependencies. This run used Node 26.15, Three r186, Chromium 161 with SwiftShader, Blender 5.3.1 and Python 3.14 with NumPy. Use the visor's locked development dependencies for Playwright and esbuild. From the repository root run the commands below.

```sh
npm ci --prefix examples/atelier/visor --ignore-scripts --no-audit --no-fund
(cd examples/atelier/visor && npx playwright install chromium)
node examples/atelier/players/verify.mjs
```

The last command verifies the saved evidence offline, including all 12 gallery states at phone and desktop widths. To replay v1 with the current Ara source, use the commands below. The control script reads the two original inputs with `git show`. It needs commit `a7d6edf` available locally and checks the original four-clip GLB hash. This replaces the study's captures, CSV and JSON. Intermediate GLBs and traces stayed under 300 MiB in the ignored `work/` directory here.

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 GOMAXPROCS=1
bash examples/atelier/players/control.sh
node --import tsx examples/atelier/players/cases.mts --v1
blender -b --factory-startup --offline-mode --disable-autoexec -t 1 --python-exit-code 1 --python examples/atelier/players/blender.py
node examples/atelier/players/web.mjs
node examples/atelier/players/motion.mjs
python3 examples/atelier/players/report.py
node examples/atelier/players/verify.mjs
```

For a targeted browser rerun append case keys, e.g. `dressA dressB`. Blender accepts the same list after `--`. To select browser players, set `PLAYERS=adjusted,builder,three` or a subset. The recorded Linux run used `taskset -c 1 nice -n 8 env PLAYERS=adjusted,builder,three node examples/atelier/players/web.mjs` with the above thread limits and `LP_NUM_THREADS=1`. The complete report needs every case with matching hashes. Re-exporting fewer or more actions can change the GLB hash. The matrix intentionally selects the four common clips.
