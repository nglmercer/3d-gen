# Live contact for a pleated skirt

The [live adapter](../packages/secondary-motion/live-skirt.mjs) recognizes the Camelia skirt by its indexed Dress primitive and 62 UV rows of 419 samples. It uses the geometry and rig, so renaming the avatar or switching its hair palette has no effect. Do not apply these weights to a different pattern without fitting the atlas, bind-space dimensions and joint order first.

## Preview pipeline

1. In [Avatar Lab](avatar-contact.md), choose **Physics → Run → Skirt**. Pause at a raised knee. Toggle cloth self-contact to compare the very same spring state. Switch to the rear camera for the controlled fold.
2. The adapter samples the thighs relative to the hip bind frame. For rigs with 16 matching hem ribs, the preview couples neighbouring rotations so a raised leg carries the fabric on its side. Lining, trim and pleats share a continuous blend across the UV seam. Original transforms and skin attributes are restored before the next VRM step.
3. Two anchors per pleat at six heights create 264 simulation points. The first ring is fixed at the lower seam of the belt. A 17 mm contact envelope reserves space for the pleats and lining between samples. The controller resolves non-neighbouring contacts and transfers offsets through a cylindrical binding in rest space.
4. **Force fold** pinches one rear pleat to a 2 mm target gap. This is an optional load in addition to the body motion. The solver and its thickness remain the same. Choose **Release fold** or **Rest pose** to remove the load. The [offline comparison](../examples/secondary-motion/CLOTH.md) retains its denser 11-row proxy, 13.5 mm clearance and original animation tracks.

This is a fitted preview. Downloaded VRMs keep their authored skin, expressions and spring extension. A standalone player needs a corresponding live controller for these corrections.

## Reproducible surface check

After the [Atelier build](atelier-avatar.md), run the following in the fork root.

```sh
node scripts/live-skirt-check.mjs out/avatars/Aster.vrm out/avatars/skirt-geometry.json
```

The check runs 600 simulation steps at 60 Hz. Add `--every-frame` to inspect the triangles at each step. By default it compares the two display states on every sixth frame, plus the peak poses of the challenge. The test refits a bounding-volume tree to the actual skinned triangles, welds matching UV seam positions, verifies seam closure, and checks the skirt and lining against themselves and each other. A separate check counts cloth faces that cut through the stockings at thigh height. The test fails if corrected samples retain crossings, if the forced input fails to cross both layers, or if resetting leaves modified positions or skin attributes.

Each pair of trial rows shares the same animation state. `samples` counts mesh inspections, while `frames` counts simulation steps. `foldedFrames` and `legFrames` are counts of sampled frames with a cloth crossing and a stocking crossing, respectively. `maxPairs` is the peak number of non-adjacent triangle pairs in one sample. `maxLayers` gives independent maxima for outer fabric, fabric against lining, and lining. These peaks need not occur together.

The checks exclude adjacent cloth faces, coplanar contact and endpoint touches. They do not certify every intervening instant, other garments, hands, arbitrary poses or other VRM players.
