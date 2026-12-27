# Secondary motion for rigged characters

For folds, overlapping panels or touching cords, see [Cloth self-contact](CLOTH.md). The cloth pass runs after skinning. The comparison below isolates spring motion.

[Compare the generated mannequin](comparison.png) or build the interactive lab below. Both views use the same chest and head rotations. The left mesh stays rigid relative to its supports. The right one runs the springs in the exported VRM. Each measurement is the 3D distance between corresponding end nodes at that instant. Camera rotation has no effect on it.

![Rigid and simulated versions of the same turn](comparison.png)

## Build the lab

From the repository root on Node.js 20 or later, install the development dependencies and choose an unused output folder.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run test:physics
npm run physics -- demo out/motion
```

Open `out/motion/Laboratorio.html` directly in a WebGL 2 browser. **Comparar** starts on a paused frame. Use **Marcar las puntas** to identify the moving ends. **Reposo** rewinds the simulation. The file includes the [profile](profile.json), a VRM 1.0 avatar with live springs and a plain animated GLB with the rotations baked into **Turn**. The [fixture](fixture.mjs) builds its own geometry, weights, skeleton and animation. No character packs are needed.

## Test your own file offline

Select **Abrir VRM** to compare an embedded VRM 1.0 rig with springs. To try new settings, select the VRM and a matching JSON profile together, or load just the JSON after opening the avatar. The browser rebuilds the spring extension on an in-memory copy. The original file stays unchanged. **VRM** downloads the tested copy. **Ver ejemplo** restores the built-in mannequin and its baked clip.

The lab reads local files and rejects external texture URLs. Use a model with its images packed inside. The same turn is applied relative to the avatar's initial torso and head rotations. Unusual local axes can change the direction of this test gesture.

## Apply a profile to another rig

1. Inspect the file. Identify the bones that already deform the hair, cords, cloth or accessory. Each strip needs a direct chain ending in a child that defines the final direction. The support above the root remains on the body.
2. Copy [profile.json](profile.json). Set the node names, dimensions, reference frame and contacts for this character. A preset sets physical properties only. Run `inspect` with your profile to check names and hierarchy.
3. Choose the VRM writer for a VRM 1.0 avatar or the animation bake for a plain GLB. Outputs use new filenames. Keep your originals.

```sh
npm run physics -- inspect avatar.vrm
npm run physics -- inspect avatar.vrm my-profile.json
npm run physics -- vrm avatar.vrm my-profile.json live.vrm
npm run physics -- bake animated.glb my-profile.json animated-with-motion.glb
```

The VRM command preserves the avatar metadata, licence, humanoid, expressions, mesh data and original binary chunk. If the input already has springs, provide a complete replacement profile and append `--replace`. The command does not merge partial profiles. The GLB command preserves existing animation channels and appends a rotation track for each driven joint. Use `--loop` only for cyclic source clips. Use the [API](../../packages/secondary-motion/README.md) to select individual takes.

This is an opt-in tool on top of the generator. The standard export and the [Atelier example](../atelier/README.md) keep their existing behavior. The solver needs weights and anchors. A rigid garment on a single body bone first needs extra joints and painted or procedural weights. See [the strip authoring example](fixture.mjs).

## Reproduce the checks

The [tests](../../packages/secondary-motion/test.mjs) run the VRM through three-vrm, evaluate the baked GLB with the ordinary glTF loader and compare local rotations, motion of weighted vertices and return to rest. The second fixture changes all bone names and scales the rig to 70%. Tests cover pinned seams, impulse response at two display rates, sphere and capsule contact, loop boundaries, conflicting channels and a repeated export. Khronos glTF validation covers the container. It cannot certify how a particular VTuber app implements the VRM extensions.

For browser checks, use the same optional Chromium installation as Atelier.

```sh
npm ci --prefix examples/atelier/visor --ignore-scripts --no-audit --no-fund
examples/atelier/visor/node_modules/.bin/playwright install chromium
node examples/secondary-motion/check.mjs out/motion
```

The browser check holds the camera-independent distance readings across a seek, switches views, plays and resets, checks all three downloads byte for byte and checks the phone layout offline.
