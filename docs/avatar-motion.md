# Fitting secondary motion to Ara avatars

[The binder](../packages/secondary-motion/avatar.mjs) fits a fresh spring rig in the final bind pose, so changing the character's height, haircut or outfit changes the attachments too. The same function works in a worker and in Node. Use the unmodified Ara GLB or a VRM 1.0 made from it each time. Keep the new bytes returned by the function.

```js
import { bindAvatarMotion } from './packages/secondary-motion/avatar.mjs';

const animated = bindAvatarMotion(rigidVrm, {
  hair: .8, accessories: .8, cloth: .35,
  stiffness: .5, drag: .5, gravity: .4,
});
```

The three strengths scale the portion of a vertex's weight assigned to a spring. Zero omits that group. Setting all three to zero returns the original bytes. The other controls tune the [preset](../packages/secondary-motion/profile.mjs) for each role. All six accept numbers from 0 to 1. Gravity at zero disables the downward force. Existing springs are protected against accidental rebinding.

The output contains native `VRMC_springBone` joints, colliders and skin weights. A compatible VRM player must advance the simulation. A standard GLB viewer ignores this extension and shows the bind pose or any existing animation tracks. For a custom Three.js host see [the live runtime](../packages/secondary-motion/README.md).

## Authoring a profile

The default binder recognizes common hair, jewellery and garment material names. It uses the illustrated atlas convention for the jewellery on the built-in anime hair and Lantern. An unfamiliar pack can describe its own materials and UVs in a separate data file. Pass the parsed object as `settings.profile` to override automatic selection. The editor starts in automatic mode. Under **Physics → Open region profile**, load a JSON file or return to **Automatic**. The saved style includes the custom regions. The [Lantern example](../examples/head-packs/lantern.motion.json) reproduces the automatic selection for Dawn on the default outfit.

| Role | Parent | Controls |
| --- | --- | --- |
| `hair` | Head | Six overlapping radial sections with a pinned crown |
| `accessory` | Head | One pivot per side, with a fixed attachment near the top |
| `hood` | Chest | Four overlapping sections |
| `cord` | Chest | Left and right pendulums |
| `hem` | Hips | Six overlapping sections, optionally restricted to a soft waist band |

Each entry in `regions` selects a `material` by its exact glTF name and supplies a `role`. Up to 32 entries are allowed. The first match claims the vertex, even with strength zero. A missing material has no effect. Use these optional fields to refine the selection.

- `uv` selects an inclusive rectangle `[uMin, vMin, uMax, vMax]` in glTF coordinates after Ara flips V.
- `bounds` selects `[xMin, yMin, zMin, xMax, yMax, zMax]` relative to the parent joint in the upright model axes. One unit is the vertical distance from hips to head.
- `waist: true` supplies built-in bounds for a composite outfit's hem. The upper edge stays pinned. Weight fades toward the legs and sides. This option replaces `bounds`.
- `strength` multiplies the corresponding motion control within this region.

## Limitations and validation

Use a single skinned Ara mesh, packed shared vertex attributes, indexed triangles and metre-scale rigid bind transforms. The binder depends on Ara's joint naming or a VRM humanoid mapping. Edit a T-pose before binding. A recut, merged or renamed mesh may require new selectors. The automatic waist band affects the fabric near the hips only. Dedicated hoods, long skirts and cords need their own regions when they share a material. A contact sphere attached to each support approximates body clearance. Sparse springs cannot prevent every overlap or perform cloth self-collision. For surface contacts and GLB baking, see [the separate cloth solver](../packages/secondary-motion/README.md).

The [movement test](../scripts/avatar-motion-check.mjs) uses real Dawn exports. It checks bind-pose positions, unaffected face and feet, normalized weights, toggles and movement relative to the original pose. It then lets the springs settle for three seconds. To run it with previously generated T-pose exports, use the following command from the repository root.

```sh
node scripts/avatar-motion-check.mjs path/to/Dawn-female.glb path/to/Dawn-male.glb
```

## Measuring a finished VRM in Avatar Lab

Use the [VRM response check](../scripts/avatar-response.mjs) with one or more self-contained VRM 1.0 avatars. Each spring needs a unique name, a terminal joint and a weighted skinned mesh. The test uses the native three-vrm solver without a renderer. Run the fixture test independently of any exported avatars.

```sh
node --test scripts/avatar-response-check.mjs
node scripts/avatar-response.mjs --out motion.json path/to/avatar.vrm
```

By default each spring is measured separately. To group chains, require a named mesh or verify that fixed attachments stay pinned, add `--profile zones.json`. This measurement profile is separate from the binder profile. Key each entry by the input filename, including its extension.

```json
{
  "avatar.vrm": {
    "zones": {
      "front": { "mesh": "Hood", "chains": ["Left panel", "Right panel"] },
      "cord": { "chains": ["Left cord"] }
    },
    "anchors": ["Eyelet"],
    "maxOverlapMm": 0.5
  }
}
```

The check runs at 60 Hz. After two seconds of settling, it drives the preview's hips, spine, neck and head for two seconds and then returns to rest for three seconds. At each sample, it compares the live mesh with the identical humanoid pose using the settled spring rotations. Every third frame is sampled, along with every frame of the final quarter second. Only vertices with positive weights on the selected joints contribute to a moving zone. A vertex can contribute to more than one zone.

- `gesturePeakMm` is the largest vertex displacement during playback. `peakMm` includes the sudden stop and recovery. `peakRmsMm` captures the largest root mean square displacement across the zone.
- `chainTipsMm` measures each terminal joint separately. A static tip or a zone moving less than 0.05 mm fails the check. The test also rejects peaks above 300 mm, fixed anchor drift above 0.01 mm and any spring weights on fixed anchors.
- `residualMm` is the largest remaining displacement over the last 15 frames. It must be within 0.1 mm or 5% of the peak, whichever is larger.
- `overlapMm` measures residual penetration of joint tips against assigned VRM colliders on every simulation frame. Setting `maxOverlapMm` requires collider checks for each moving zone and fails on excess penetration. These measurements cannot certify triangle clearance or cloth self-collision.

The report includes each input's SHA-256 and failures. The command exits with a nonzero status on a failed measurement or invalid input.
