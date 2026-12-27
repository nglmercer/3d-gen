# Cloth self-contact

The cloth pass works in metres, after animation and spring joints. Its inputs are the animated positions of a surface, its triangles or edges, the inverse mass of each point and a minimum separation. It has no built-in character names or body proportions. Preserve the original asset and choose fresh output paths.

![The same folded swatch before and after separation](fold.png)

## Reproduce a fold without character data

Run these commands from the repository root on Node 20 or later.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run test:physics
npm run physics -- fold out/fold
npm run physics -- cloth out/fold/input.glb out/fold/cloth.json out/fold/result.glb
```

Open `out/fold/Ver.html` locally. Drag the camera or move the time cursor. **Relieve** shows geometry with neutral shading. Both views share a camera and clock. The counter shows pairs of nonlocal features inside the thickness threshold. Several pairs can describe a single crease. The correction readout gives the largest world-space displacement of a control point in that frame.

- `input.glb` and `cloth.json` are a [procedural folded swatch](fold.mjs) and a data-only binding.
- `natural.glb` and `result.glb` are equivalent exports of its source animation with contact applied. `natural.json` reports each sampled pose.
- `model.glb` and `report.json` are a separate pressure test. The example freezes a pose, replaces its takes and expression targets in a diagnostic copy, and writes two synchronized clips named **Input** and **Contact**. Only this copy receives the synthetic fold.

With the optional Chromium dependencies from the [lab instructions](README.md#reproduce-the-checks), run `node examples/secondary-motion/contact-check.mjs out/fold`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an installed browser.

## Supply a different garment

This minimal profile describes a triangular panel and a fourth, free vertex. Each value in `indices` is a vertex in the named render mesh. Triangle, edge and exclusion indices address the list of points formed by concatenating the panels in a patch.

```json
{
  "version": 1,
  "patches": [{
    "name": "Two layers",
    "thickness": 0.006,
    "panels": [
      { "mesh": "Front", "indices": [12, 18, 23], "inverseMass": [0, 0, 0] },
      { "mesh": "Flap", "indices": [37], "inverseMass": [1] }
    ],
    "triangles": [0, 1, 2]
  }]
}
```

Use distinct Three.js mesh names. Replace the example indices with those of the garment and list its collision triangles. Provide `edges` as an optional flat list of index pairs for open strands. A mass input of zero pins a point. Larger inverse masses give a point more of the separation correction. Include pieces that should touch in the same patch. Different patches solve independently.

The [JSON adapter](../../packages/secondary-motion/cloth-profile.mjs) moves the listed vertices one to one. For dense art, use a coarse surface and map every affected render vertex onto it. The [Atelier adapter](aster-cloth.mjs) samples pleats, closes the UV seam and projects the lining onto the same control surface. The mapping depends on this garment's topology and stays in the example. Each binding has a mesh, an index list and one list of `[controlIndex, weight]` pairs per render index. Any weight short of one remains attached to the original pose. Do not bind a vertex twice.

## Run after the pose

```js
import { clothProfile } from './packages/secondary-motion/cloth-profile.mjs';
import { createClothMotion } from './packages/secondary-motion/cloth-skin.mjs';

root.updateMatrixWorld(true);
const motion = createClothMotion(clothProfile(profile)(root));
function renderPose() {
  // The animation mixer and, if used, vrm.update(dt) have already run.
  root.updateMatrixWorld(true);
  const { states } = motion.update();
  renderer.render(scene, camera);
  return states;
}
```

The next update restores the original vertex buffers before sampling the next pose. Call `motion.reset()` on seeks, teleports, loop discontinuities or removal. Call `motion.restore()` to remove only the current displacement. The pass touches float position buffers. Use a separate geometry for each independently moving instance. Retain appropriate bounds and refresh normals in your renderer when a lit material needs them. This pass does not alter the original mesh topology.

The [solver](../../packages/secondary-motion/cloth.mjs) also accepts plain arrays via `createClothSolver(patch).solve(positions)`. It sweeps bounds from the previous corrected pose, checks vertex–triangle and segment–segment features, and projects separation with inverse-mass and barycentric weights. The first pass uses bounded conservative advancement to reduce tunnelling. Later passes relax edge lengths and resolve residual contacts. Shared vertices and one ring of connected neighbours are excluded by default. Adjust `rings` or add specific pairs to `exclude` for sewn seams. An overlap with no movable points remains visible in `after.blocked`. Reports count instantaneous gaps with tolerance `min(0.01 mm, 0.002 × thickness)`. The swept count includes contacts intercepted between frames.

## Portable output and limits

[VRM 1.0 spring bones](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_springBone-1.0/README.md) describe joint chains and colliders. The contact surface runs in the host. Opening an unchanged VRM in another app retains its springs, with no guarantee of the additional cloth pass.

For an animated GLB, [bakeClothGLB](../../packages/secondary-motion/cloth-glb.mjs) samples clips at 30 Hz by default. It converts corrections through each blended skin transform and adds sparse morph targets with linear weights. The existing binary payload and unrelated tracks stay intact. Linear expression keys sharing the affected node are merged at the union of timestamps. If there is no correction the input bytes are returned unchanged. You can select clips or specify `fps`, `iterations`, `strain`, `error` (default 0.000005 m per local component) and `maxTargets` (default 64 per mesh).

Use uncompressed, embedded GLBs, one binding per affected mesh and a separate mesh per instance. The writer expects dense float linear tracks for existing morphs on a corrected node. The examples use ordinary triangle geometry and relative morphs. The solver corrects separation and leaves fabric dynamics to the host. Bounded sweeps, sampled playback, very fast folds, degenerate triangles, initially interlocked pieces and unmodelled details can leave contacts. Check the surface on the actual garment and measure the exported playback.

## Atelier check

Use the optional GLB produced by the [Atelier example](../atelier/README.md). The input stays local.

```sh
node examples/secondary-motion/contact-example.mjs examples/atelier/modelo/Aster-fisica.glb out/skirt
node examples/secondary-motion/aster-surface-check.mjs examples/atelier/modelo/Aster-fisica.glb
node examples/secondary-motion/aster-surface-check.mjs out/skirt/model.glb
```

On the tested export the six unmodified clips needed no correction. The pressure test pinches a pleat over the starting pose of **Run**. The independent checker tests 50,996 skirt triangles and 4,356 lining triangles over 73 frames, both live and after export. At peak pressure, the input had 74 crossing pairs in the skirt, 172 in the lining and 48 between the layers. No proper crossing remained in the corrected samples. This check excludes shared vertices, coplanar faces, endpoint-only touches, the body and the trim. Its triangle counts differ from the viewer's control-surface proximity counts.
