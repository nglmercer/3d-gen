# Camelia in the four exports

Control and Matched share the body, face, hair and four-clip recipe. Only the garment pack changes. Atelier and Lirio are complete five-clip examples. Their total deltas also include the other design changes.

## Pack and garment

| Measurement | v1 | v2 | Change |
| --- | ---: | ---: | ---: |
| Garment points | 100,393 | 101,042 | +649 |
| Room below 120,000 | 19,607 | 18,958 | -649 |
| UV pairs | 36,513 | 63,671 | +27,158 |
| Source faces | 97,422 | 98,106 | +684 |
| Packed garment mesh bytes | 3,072,094 | 3,153,808 | +81,714 |
| Garment PNG bytes | 450,325 | 1,852,795 | +1,402,470 |
| Complete pack bytes | 6,173,991 | 8,169,655 | +1,995,664 |
| Atlas pixels | 1024 × 1024 | 2048 × 2048 | 4× |

## GLB bytes

| File | Total | Δ vs Control | Headers + JSON | Dress PNG | Other images | Tracks | Other binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 17,361,028 | — | 99,960 | 450,325 | 1,226,808 | 253,712 | 15,330,223 |
| Matched | 18,888,948 | +1,527,920 (+8.80%) | 121,328 | 1,852,795 | 1,232,589 | 319,928 | 15,362,308 |
| Atelier | 19,253,484 | +1,892,456 (+10.90%) | 141,664 | 1,852,795 | 1,253,711 | 368,784 | 15,636,530 |
| Lirio | 16,900,988 | -460,040 (-2.65%) | 141,292 | 1,852,795 | 1,205,236 | 368,784 | 13,332,881 |

Tracks include key times and values. Other binary includes mesh attributes, indices, morph targets, inverse bind matrices and padding. The columns sum to the file on disk.

| File | Joints | Total vertices | Total triangles | Dress vertices | Dress triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control | 69 | 186,597 | 348,094 | 101,035 | 193,492 |
| Matched | 89 | 186,869 | 349,392 | 101,318 | 194,860 |
| Atelier | 89 | 190,366 | 354,966 | 101,318 | 194,860 |
| Lirio | 89 | 160,086 | 304,878 | 101,318 | 194,860 |

## Timed GLB imports in milliseconds

| File | Three total | Δ | Transfer | Parse | Blender | Δ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 716.70 (673.90–1,239.10) | — | 541.55 | 186.60 | 4,112.58 (3,463.71–4,337.92) | — |
| Matched | 982.90 (675.30–1,212.70) | +266.20 | 711.95 | 260.00 | 4,247.03 (3,492.82–4,982.27) | +134.45 |
| Atelier | 777.30 (691.60–1,278.50) | +60.60 | 517.00 | 291.40 | 4,051.92 (3,962.01–4,562.06) | -60.66 |
| Lirio | 773.60 (641.00–1,119.50) | +56.90 | 523.35 | 250.25 | 3,554.56 (3,269.76–4,234.33) | -558.02 |

Totals show the median and observed range of four balanced loads after one warm-up. Each delta compares medians against Control on the same host. Transfer and parse medians are independent. See [all timed imports](report.json) for individual trials and [the protocol](README.md#timing-protocol) for limits.

## Frame cost for the two releases

| Body | Builder setup | Ara FPS | Three FPS | Blender pose ms | Blender still s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Atelier | 19.80 s | 0.19 | 0.28 | 17.44 | 15.28 |
| Lirio | 18.40 s | 0.28 | 0.33 | 14.78 | 12.66 |

Builder setup covers the recipe change, rebuild and texture readiness. Browser FPS include the pose update, the 400 × 560 draw and a blocking read of one pixel on a single CPU with SwiftShader. The Blender columns show median pose evaluation time during Run and mean CPU time per rendered still. Both browser and Blender results depend on host load. The separate shader diagnostic is excluded.

## Run at the two reference times

| File | Time | Maximum stretch | p99 stretch | Minimum thigh gap | Inside proxy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control | 0.40 s | 2.2931× | 1.9435× | -8.36 mm | 1.22% |
| Control | 0.70 s | 1.9299× | 1.6532× | 5.23 mm | 0.00% |
| Matched | 0.40 s | 1.6054× | 1.4612× | -24.31 mm | 1.99% |
| Matched | 0.70 s | 1.5492× | 1.4541× | -16.85 mm | 0.62% |
| Atelier | 0.40 s | 1.6559× | 1.4603× | -19.35 mm | 1.39% |
| Atelier | 0.70 s | 1.5788× | 1.4593× | -17.46 mm | 1.05% |
| Lirio | 0.40 s | 1.6464× | 1.4635× | -13.74 mm | 0.46% |
| Lirio | 0.70 s | 1.5877× | 1.4627× | -14.44 mm | 0.47% |

## Over all 22 Run samples

| File | Maximum stretch | Minimum thigh gap | Samples below zero |
| --- | ---: | ---: | ---: |
| Control | 2.2931× | -8.36 mm | 4 |
| Matched | 1.6054× | -25.39 mm | 16 |
| Atelier | 1.6559× | -19.46 mm | 22 |
| Lirio | 1.6464× | -15.10 mm | 22 |

[All 88 samples](run.csv) use plain GLTFLoader skinning at 30 Hz. Stretch is relative to each mesh's own rest edges over 1 mm long, with both ends in the lowest 117 mm of the panel. The thigh measurement uses a tapered envelope and only points between hip and knee at rest. See [triangle intersections](feedback.json) for direct surface tests on the two v2 releases.

## WebGL2 readback and surface checks

The builder ran in Chromium with ANGLE and SwiftShader. The table covers every sampled Run pose, two opposing Walk steps and one pose each from Idle, Wave and Reference. CPU error measures the distance from the final shader result to the builder CPU calculation on the outer panel. The next two columns give the maximum displacement caused by the shader, first on the panel, then across the complete set of tested cloth triangles.

| Body | Frames | Cloth triangles | CPU error | Panel movement | All movement | Contacts before / after | Turned over 90° |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Atelier | 27 | 67,096 | 0.003690 mm | 14.635 mm | 24.046 mm | 0 / 0 | 0 |
| Lirio | 27 | 67,264 | 0.003001 mm | 11.919 mm | 21.436 mm | 0 / 0 | 0 |

Contacts count triangle pairs summed over time against Skin, Briefs, Shoes and Gloves. This test uses the rendered surfaces. A negative thigh proxy gap above can occur even with no detected surface contact. [Readback method and limits](README.md#reading-back-the-shader-and-checking-occluded-surfaces).

## Lining and exterior pleats

Each pair of figures gives the skinned surface first, followed by the same surface after the cloth shader. The two gap columns show the minimum over all frames. Counts are summed over those frames.

| Body | Clip | Samples | Point gap mm | Signed radial gap mm | Below 0.2 mm | Intersecting pairs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Atelier | Idle | 1 | 3.551 / 3.551 | 9.164 / 9.164 | 0 / 0 | 0 / 0 |
| Atelier | Walk | 2 | 3.531 / 3.531 | 9.613 / 9.613 | 0 / 0 | 0 / 0 |
| Atelier | Run | 22 | 3.457 / 2.837 | 8.696 / 8.699 | 0 / 0 | 0 / 0 |
| Atelier | Wave | 1 | 3.549 / 3.549 | 9.204 / 9.204 | 0 / 0 | 0 / 0 |
| Atelier | Reference | 1 | 3.549 / 3.549 | 9.202 / 9.200 | 0 / 0 | 0 / 0 |
| Lirio | Idle | 1 | 3.159 / 3.159 | 8.992 / 8.992 | 0 / 0 | 0 / 0 |
| Lirio | Walk | 2 | 3.159 / 3.159 | 9.834 / 9.834 | 0 / 0 | 0 / 0 |
| Lirio | Run | 22 | 3.158 / 2.753 | 8.914 / 8.918 | 0 / 0 | 0 / 0 |
| Lirio | Wave | 1 | 3.159 / 3.159 | 9.021 / 9.021 | 0 / 0 | 0 / 0 |
| Lirio | Reference | 1 | 3.159 / 3.159 | 9.020 / 9.018 | 0 / 0 | 0 / 0 |

Point gaps measure the distance from each lining vertex to the nearest exterior triangle. Signed radial gaps check that the shell lies farther out at the upper lining. The [per-frame data](feedback.json) include the median separation and all individual counts.
