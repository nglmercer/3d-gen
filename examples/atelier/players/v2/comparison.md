# Camelia in the four exports

Control and Matched share the body, face, hair and four-clip recipe. Only the garment pack changes. Atelier and Lirio are complete five-clip examples. Their total deltas also include the other design changes.

## Pack and garment

| Measurement | v1 | v2 | Change |
| --- | ---: | ---: | ---: |
| Garment points | 100,393 | 101,042 | +649 |
| Room below 120,000 | 19,607 | 18,958 | -649 |
| UV pairs | 36,513 | 63,686 | +27,173 |
| Source faces | 97,422 | 98,106 | +684 |
| Packed garment mesh bytes | 3,072,094 | 3,116,958 | +44,864 |
| Garment PNG bytes | 450,325 | 1,855,250 | +1,404,925 |
| Complete pack bytes | 6,173,991 | 8,125,795 | +1,951,804 |
| Atlas pixels | 1024 × 1024 | 2048 × 2048 | 4× |

## GLB bytes

| File | Total | Δ vs Control | Headers + JSON | Dress PNG | Other images | Tracks | Other binary |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 17,361,028 | — | 99,960 | 450,325 | 1,226,808 | 253,712 | 15,330,223 |
| Matched | 18,891,288 | +1,530,260 (+8.81%) | 117,340 | 1,855,250 | 1,233,845 | 319,928 | 15,364,925 |
| Atelier | 19,240,812 | +1,879,784 (+10.83%) | 138,004 | 1,855,250 | 1,238,564 | 368,784 | 15,640,210 |
| Lirio | 16,903,720 | -457,308 (-2.63%) | 137,696 | 1,855,250 | 1,206,492 | 368,784 | 13,335,498 |

Tracks include key times and values. Other binary includes mesh attributes, indices, morph targets, inverse bind matrices and padding. The columns sum to the file on disk.

| File | Joints | Total vertices | Total triangles | Dress vertices | Dress triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control | 69 | 186,597 | 348,094 | 101,035 | 193,492 |
| Matched | 89 | 186,902 | 349,456 | 101,318 | 194,860 |
| Atelier | 89 | 190,418 | 355,030 | 101,318 | 194,860 |
| Lirio | 89 | 160,119 | 304,942 | 101,318 | 194,860 |

## Timed GLB imports in milliseconds

| File | Three total | Δ | Transfer | Parse | Blender | Δ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 134.20 (113.40–4,850.50) | — | 63.25 | 65.85 | 1,662.28 (1,233.48–2,507.38) | — |
| Matched | 156.70 (131.80–171.70) | +22.50 | 89.45 | 68.60 | 1,392.97 (1,161.09–1,961.45) | -269.31 |
| Atelier | 164.70 (148.00–179.10) | +30.50 | 82.70 | 72.90 | 1,477.72 (1,316.64–1,693.03) | -184.56 |
| Lirio | 177.80 (139.20–194.60) | +43.60 | 89.65 | 87.90 | 1,209.87 (1,093.91–1,362.42) | -452.41 |

Totals show the median and observed range of four balanced loads after one warm-up. Each delta compares medians against Control on the same host. Transfer and parse medians are independent. See [all timed imports](report.json) for individual trials and [the protocol](README.md#timing-protocol) for limits.

## Frame cost for the two releases

| Body | Builder setup | Ara FPS | Three FPS | Blender pose ms | Blender still s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Atelier | 6.28 s | 0.65 | 0.87 | 10.30 | 4.38 |
| Lirio | 5.38 s | 0.60 | 0.94 | 7.85 | 4.24 |

Builder setup covers the recipe change, rebuild and texture readiness. Browser FPS include the pose update, the 400 × 560 draw and a blocking read of one pixel on a single CPU with SwiftShader. The Blender columns show median pose evaluation time during Run and mean CPU time per rendered still. Both browser and Blender results depend on host load. The separate shader diagnostic is excluded.

## Run at the two reference times

| File | Time | Maximum stretch | p99 stretch | Minimum thigh gap | Inside proxy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control | 0.40 s | 2.2931× | 1.9435× | -8.36 mm | 1.22% |
| Control | 0.70 s | 1.9299× | 1.6532× | 5.23 mm | 0.00% |
| Matched | 0.40 s | 1.7439× | 1.6534× | -14.65 mm | 0.97% |
| Matched | 0.70 s | 1.7183× | 1.6293× | -12.04 mm | 0.28% |
| Atelier | 0.40 s | 1.7072× | 1.6053× | -13.82 mm | 0.91% |
| Atelier | 0.70 s | 1.6991× | 1.5837× | -15.95 mm | 0.73% |
| Lirio | 0.40 s | 1.7151× | 1.6174× | -11.90 mm | 0.50% |
| Lirio | 0.70 s | 1.7040× | 1.5953× | -12.73 mm | 0.34% |

## Over all 22 Run samples

| File | Maximum stretch | Minimum thigh gap | Samples below zero |
| --- | ---: | ---: | ---: |
| Control | 2.2931× | -8.36 mm | 4 |
| Matched | 1.7802× | -19.35 mm | 13 |
| Atelier | 1.7320× | -16.91 mm | 22 |
| Lirio | 1.7377× | -14.79 mm | 22 |

[All 88 samples](run.csv) use plain GLTFLoader skinning at 30 Hz. Stretch is relative to each mesh's own rest edges over 1 mm long, with both ends in the lowest 117 mm of the panel. The thigh measurement uses a tapered envelope and only points between hip and knee at rest. See [triangle intersections](feedback.json) for direct surface tests on the two v2 releases.

## WebGL2 readback and surface checks

The builder ran in Chromium with ANGLE and SwiftShader. The table covers every sampled Run pose, two opposing Walk steps and one pose each from Idle, Wave and Reference. CPU error measures the distance from the final shader result to the builder CPU calculation on the outer panel. The next two columns give the maximum displacement caused by the shader, first on the panel, then across the complete set of tested cloth triangles.

| Body | Frames | Cloth triangles | CPU error | Panel movement | All movement | Contacts before / after | Turned over 90° |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Atelier | 28 | 67,102 | 0.001867 mm | 8.367 mm | 12.649 mm | 0 / 0 | 0 |
| Lirio | 28 | 67,273 | 0.002143 mm | 8.794 mm | 13.200 mm | 0 / 0 | 0 |

Contacts count triangle pairs summed over time against Skin, Briefs, Shoes and Gloves. This test uses the rendered surfaces. A negative thigh proxy gap above can occur even with no detected surface contact. [Readback method and limits](README.md#reading-back-the-shader-and-checking-occluded-surfaces).

## Lining and exterior pleats

Each pair of figures gives the skinned surface first, followed by the same surface after the cloth shader. The two gap columns show the minimum over all frames. Counts are summed over those frames.

| Body | Clip | Samples | Point gap mm | Signed radial gap mm | Below 0.2 mm | Intersecting pairs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Atelier | Idle | 1 | 6.703 / 6.703 | 10.023 / 10.023 | 0 / 0 | 0 / 0 |
| Atelier | Walk | 3 | 6.305 / 6.125 | 10.347 / 10.347 | 0 / 0 | 0 / 0 |
| Atelier | Run | 22 | 6.085 / 6.085 | 10.192 / 10.193 | 0 / 0 | 0 / 0 |
| Atelier | Wave | 1 | 6.709 / 6.709 | 10.024 / 10.024 | 0 / 0 | 0 / 0 |
| Atelier | Reference | 1 | 6.711 / 6.711 | 10.021 / 10.020 | 0 / 0 | 0 / 0 |
| Lirio | Idle | 1 | 6.669 / 6.669 | 10.807 / 10.807 | 0 / 0 | 0 / 0 |
| Lirio | Walk | 3 | 6.282 / 5.747 | 11.286 / 11.286 | 0 / 0 | 0 / 0 |
| Lirio | Run | 22 | 6.059 / 6.007 | 10.931 / 10.931 | 0 / 0 | 0 / 0 |
| Lirio | Wave | 1 | 6.676 / 6.676 | 10.778 / 10.778 | 0 / 0 | 0 / 0 |
| Lirio | Reference | 1 | 6.677 / 6.677 | 10.776 / 10.776 | 0 / 0 | 0 / 0 |

Point gaps measure the distance from each lining vertex to the nearest exterior triangle. Signed radial gaps check that the shell lies farther out at the upper lining. The [per-frame data](feedback.json) include the median separation and all individual counts.
