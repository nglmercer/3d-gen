# Scene generator measurements

See the [editor, CLI and reproduction commands](scene-generator.md). The measurements below came from a shared four-vCPU Linux VM, Node 24.22.3 and a local Chromium with software WebGL. No paid generation service participated.

## Reference geometry

These screenshots show the original Three.js objects from main `656147921526f170cd895f3c270262c551601916`. The camera and shadow coverage were fitted separately in a matching Three.js lighting setup. The mansion view centers on its main house. Its totals include the rest of the estate and its 480 m ground plane. The newer villa and coupé screenshots show the decoded GLB in the editor.

| Original | Generated from a recipe |
| --- | --- |
| ![Original mansion](media/scene-generator/reference-mansion.webp) | ![Coastal villa](media/scene-generator/villa.webp) |
| ![Original sports car](media/scene-generator/reference-sports_car.webp) | ![Touring coupé](media/scene-generator/coupe.webp) |

| Scene | Vertices | Triangles | Mesh draws | Materials | GLB bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original mansion | 1,150,614 | 386,828 | 435 | 186 | — |
| Villa, fine | 151,859 | 119,779 | 194 | 40 | 5,835,064 |
| Interior cutaway, fine | 114,331 | 91,705 | 132 | 39 | 4,411,836 |
| Villa, draft | 72,789 | 50,923 | 182 | 40 | 2,802,096 |
| Original sports_car | 143,011 | 69,302 | 51 | 16 | — |
| Coupé, fine | 104,547 | 114,340 | 78 | 20 | 4,133,536 |
| Coupé, draft | 56,029 | 46,000 | 73 | 19 | 2,139,304 |

The two originals were measured in memory. Draws are estimates for a single colour pass before shadow passes. The new villa is a smaller property with an interior cutaway. The fine coupé spends 45,038 more triangles than the original sports car on a different body, assembled lights, wheels and cockpit. Its 27 additional draws matter on a mobile GPU. The draft profile reduces triangle count more than draw count.

## Timings

Run the following after the Rust build and character data setup.

```sh
npm run bench:baseline
npm run bench:scene
node --import tsx scripts/scene-kernel-check.ts --bench
```

Each row is a median over five warm runs. The scene benchmark alternates which backend runs first, checking that the complete GLB hash remains unchanged. It excludes worker startup, WASM instantiation, disk I/O and rendering. Total time includes GLB export. Each median is computed independently.

| Scene | TS generation, ms | WASM generation, ms | TS total, ms | WASM total, ms |
| --- | ---: | ---: | ---: | ---: |
| Villa, fine | 994.57 | 887.55 | 1,062.70 | 951.36 |
| Cutaway, fine | 577.13 | 566.66 | 599.92 | 578.57 |
| Villa, draft | 328.67 | 278.14 | 362.01 | 297.72 |
| Coupé, fine | 327.79 | 242.91 | 345.05 | 268.76 |
| Coupé, draft | 139.48 | 161.37 | 151.66 | 174.74 |

Load on the shared VM varied considerably. Before refactoring, the original sports car took 426.06 ms and the mansion 929.64 ms to construct. A later run of the same reference builders during other tests gave 1,847.93 ms and 3,963.54 ms. Scene content differs and scheduling noise dominates some samples. These numbers do not establish a general speedup.

For the same 768 subdivided boxes, the separate batch test checked matching geometry, then timed 11 warm merges. One run gave 110.48 ms with Ara's existing vehicle assembler, 19.84 ms with the scene TS batcher, and 24.31 ms with the WASM batcher including copies. Across three earlier runs, the medians of the three timings were 48.73, 9.47 and 7.86 ms respectively. Workload size and copy overhead affect the backend choice.

## What was verified

- The eight configurations in `test:scene` passed Khronos GLB validation with zero errors and zero warnings. Some primitives carry UVs for later editing, including ones without a texture. The TS and WASM builds produced byte-identical outputs on the same VM. The worker also reproduced the downloaded villa in Chromium after loading a saved recipe and after falling back to TS.
- Raycasts against each imported villa verified all eleven seat heights within 2 mm and the central passage at three lateral positions. Ara loaded the vehicle as a sports car. A driver and passenger of two tested statures aligned to their seats. Wheels stayed on the ground, rolled and steered, the appropriate door opened and the lights responded.
- A separate Studio test caught a 172 mm seat error when both actors selected the imported vehicle. The guest now uses the host's seat markers. The test requires less than 2 mm error with the default guest, a matching car and a passenger marker offset on all three axes. The vehicle export keeps a single steering wheel. Its hub follows the driver's hands within 0.01 mm vertically at three samples each in `drive_car` and `drive_sports_car`. Studio's 84 passenger contact cases also passed.
- The default actor has 20,397 vertices, 34,728 triangles, 69 bones, 34 facial morphs, Idle and Walk. The 5,805,072-byte GLB matched the original SHA-256 `222f95e3c86a01298dbd5fb662f2eea1840431395b3c4a1405684d64a2cfc025`. Ara's Chromium glTF check passed 261 clips on each of eight configurations. The largest sampled rotation error was 0.0331° with zero reported root and facial weight errors.
- The dedicated [Atelier and Lirio copies](../examples/atelier/CHARACTER-MIGRATION.md) retain 89 joints and 34 facial morphs. They use two clips, reduced texture sizes and normalized 16-bit weights. Each reported two Khronos warnings about generated tangent space.
- The [24-second Stage tour](../examples/scene-generator/tour.md) preserved the two embedded GLBs, camera keys and lights after exporting and reopening. Two exports matched the 13,302,344-byte project byte for byte.

## Stage import and reopen

The Stage editor test used `c34c5c1` and its Spanish UI. For each model the preview was sampled at 256 × 144. A pixel counts as changed when its absolute RGB channel differences sum to more than 30. The first percentage compares the empty and loaded scene. The second compares the loaded and reopened scene. These percentages confirm visibility and stability on this test machine. They do not rate visual quality or verify animation playback.

| GLB | Bytes preserved | Changed from empty | Changed on reopen |
| --- | ---: | ---: | ---: |
| Villa | 5,835,064 | 42.9% | 0.00% |
| Interior | 4,411,836 | 43.6% | 0.00% |
| Coupé | 4,133,536 | 23.3% | 0.00% |
| Touring recipe | 4,160,200 | 26.4% | 0.00% |
| Arched doorway | 1,120,364 | 44.0% | 0.00% |
| Alloy wheel | 535,732 | 26.8% | 0.00% |
| Default actor | 5,805,072 | 9.7% | 0.00% |
| Atelier | 8,345,524 | 6.6% | 0.00% |
| Lirio | 7,890,204 | 6.3% | 0.00% |
