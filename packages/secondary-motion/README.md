# Secondary motion API

Use [the local lab and CLI](../../examples/secondary-motion/README.md) to try a complete rig. This package separates the character's weights and dimensions from the spring behavior, so a procedural generator, a Three.js scene and a VRM exporter can share one profile. It follows [VRMC_springBone 1.0](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_springBone-1.0/README.md). The runtime and baker use [three-vrm](https://github.com/pixiv/three-vrm) from the checkout's development dependencies.

## Profile

```json
{
  "colliders": [
    { "name": "chest", "bone": "Chest", "offset": [-0.1, 0, 0], "tail": [0.1, 0, 0], "radius": 0.09 }
  ],
  "chains": [
    {
      "name": "Drawstring", "preset": "cord", "center": "Hips",
      "joints": ["StringRoot", {"bone": "StringMid", "dragForce": 0.37}, "StringEnd"],
      "colliders": ["chest"]
    }
  ]
}
```

- A chain lists the root, optional intermediate joints and a final end node. Each driven node must have one child, the next node. Branches, shared joints, ambiguous names, moving collider anchors and VRM humanoid bones inside chains are rejected. Use unique, non-empty node names, local TRS transforms and nonzero segment lengths.
- Set `center` to an independent reference bone such as the pelvis to suppress whole-character travel. Omit it for world-space motion. The parent above the root drives its attachment. Using that parent as center can cancel the very motion you want to see.
- `offset` and optional `tail` are in the collider bone's local space, in metres. Omit `tail` for a sphere. Set `colliders` on each chain to the names it should use. Each contact is exported as an individually addressable VRM group.
- [Presets](profile.mjs) are `hair`, `fringe`, `hood`, `cloth` (default), `cord` and `pendant`. Override `stiffness`, `dragForce` (0–1), `gravityPower`, `gravityDir` or `hitRadius` on a whole chain or on one named joint. The most specific value wins. The end node supplies a direction and has no segment of its own.
- When resizing the same design, a positive top-level `scale` multiplies collider coordinates, radii, stiffness and gravity strength together. Scale the geometry and the bind translations in the authoring tool too. For different proportions, place contacts and anchors again.

## Author and bind

[authoring.mjs](authoring.mjs) helps a generator create missing joints before binding the skin. The callback receives the name, parent name and three coordinates in your authoring space. Convert the absolute coordinates to parent-local translations in the callback. The [fixture](../../examples/secondary-motion/fixture.mjs) shows how to do it.

```js
const strip = addStrip({
  parent: 'Chest', joints: ['StringRoot', 'StringMid', 'StringEnd'],
  points: [[0, 1.1, 0.15], [0, 1, 0.15], [0, 0.9, 0.15]],
}, addJoint);
const influences = strip.weights(distanceAlongStrip, freeFraction);
```

The second argument to `weights` is a mask from 0 (sewn to support) to 1 (free). The result is an array of joint-name and weight pairs. Optional `stations` replace cumulative distance with a strictly increasing coordinate per point. For a panel between two strips, call `blendWeights([[1-u, left], [u, right]])` with the two influence arrays. It combines repeated supports and rejects more than four influences or weights that fail to sum to one. Apply the same mask on both sides of a seam, including the outline.

## Export and play

- [profile.mjs](profile.mjs) exposes `compileProfile(gltfJSON, profile)`. This is renderer-independent. The result is the native extension with joint indices resolved for that document.
- [binary.mjs](binary.mjs) exposes `withSprings(vrmBytes, profile, { replace: false })`. Return the resulting bytes as a VRM 1.0 file. A VRM player that already simulates the extension needs no second solver.
- [runtime.mjs](runtime.mjs) exposes `createMotion(objects, extension)` for a plain Three.js rig in its bind pose. Pass the array of Object3D instances in glTF node order, e.g. `await gltf.parser.getDependencies('node')`. Use `const advance = fixedClock(motion, poseAt, 60)` followed by `advance(elapsedSeconds)` at render time. Set the body's transforms inside `poseAt(t)`. Pauses longer than 250 ms and backward seeks reset the simulation. For precise scrubbing, reset and replay from a known pose. Call `motion.dispose()` before rebinding.
- [bake.mjs](bake.mjs) exposes `await bakeGLB(glbBytes, profile, { clips: ['Walk'], loop: true, hz: 60 })`. Omit `clips` for all takes. The baker reads only transform tracks, adds a settling interval or two loop passes, then writes linear quaternion tracks. A take needs positive duration and must leave the spring joints free. The driver transforms should cover the full intended duration. The baker ignores morphs while sampling the skeleton and leaves their channels intact.

The binary tools expect standard glTF 2.0 binary files with one embedded buffer and ordinary uncompressed rig and animation data. The runtime expects a conventional rig with uniform scale. Springs approximate free ends and loose panels. For an interactive viewer, [live-contact.mjs](live-contact.mjs) fits supported skirt and hoodie surfaces, keeps contact history across simulation steps and provides a reversible display switch. See the [Avatar Lab integration and checks](../../docs/avatar-contact.md) and [external VRM player guide](../../docs/vrm-cloth.md). The optional [cloth pass](../../examples/secondary-motion/CLOTH.md) resolves contacts on a separate surface after the joints move. Check motion on the destination player, especially at sharp bends and when retargeting.
