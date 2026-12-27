# Live garment contact in Avatar Lab

Run [the Atelier build](atelier-avatar.md) or use **Open VRM** in [Avatar Lab](avatar-lab.md). The live solver runs in the preview. For external playback, [export a VRM with the optional profile and add the player module](vrm-cloth.md). No upload, camera or running server is required for the offline build.

## Compare the same pose

1. Choose **Physics → Walk**, **Run** or **Extreme**. The walk cycle takes one second, running takes two thirds of a second, and the four-second challenge includes a squat, alternating high knees and a lateral reach.
2. Pause the motion. Drag the camera or move ahead one frame at a time. Select **Skirt**, **Hood** or **Drawstrings** if offered. Hide the back hair in the hood view to inspect the fold.
3. Toggle **Cloth self-contact**. Off displays the uncorrected skin at the same time, including any deliberately forced fold. On reapplies the cached result. Neither choice integrates the pose again. The comparison still computes both sides when playing.
4. **Force fold** adds an artificial load to reveal the difference on otherwise clear frames. Use **Release fold** to remove it. **Rest pose** also clears the load. These controls are independent of spring strengths and do not change export bytes.

**Input** and **Shown** count non-neighbouring pairs within the minimum thickness on a simplified cloth surface. These measures include contact with fixed cloth panels. A pair can be close without cutting through a triangle. **Offset** is the largest displacement of a simulation point including fitted body clearance. The solver time in milliseconds excludes pose evaluation, native spring simulation and drawing. The display uses a 60 Hz simulation step and limits catch-up to three steps per drawn frame.

## Which garments work?

- The [Atelier skirt](live-skirt.md) maps its pleated UV lattice to a closed contact surface, including a binding for the lining and trim. A matching hem rig also gets temporary coordinated rib transforms and a continuous weight blend so the fabric can follow a raised knee. Its original spring transforms and skin attributes are restored before the next simulation step.
- The [hoodie adapter](live-hoodie.md) fits separate contact surfaces to mirrored hood panels and to strings with weighted end caps. It checks panel layout, builds fixed shirt support and excludes the eyelets.
- An unrecognized garment keeps its native skin and springs. The lab shows a message instead of reporting zero contacts for an unmeasured surface. To support another pattern implement a matching patch provider with anchors, inverse masses, topology, thickness, world-space sampling, and render bindings. Register it in [live-contact.mjs](../packages/secondary-motion/live-contact.mjs) with a localized zone name.

The viewer applies the correction after the VRM update. This is a runtime feature. The standardized VRM extension stores the original spring rig, and standalone players need their own cloth pass. Use the [baker](../examples/secondary-motion/CLOTH.md) for authored clips. The preview does not compute general collisions between every body part, accessory and garment.

## Reuse the controller

```js
import { createLiveContact } from './packages/secondary-motion/live-contact.mjs';

const cloth = createLiveContact(vrm.scene);
function step() {
  cloth?.restore();
  // Set normalized body pose here, before updating the VRM.
  vrm.update(1 / 60);
  vrm.scene.updateMatrixWorld(true);
  return cloth?.sample();
}
// Call cloth?.show(false) and cloth?.show(true) to inspect a single sample.
// Use cloth?.reset() before discontinuous changes or disposal.
```

## Verify

From the fork root with assets installed, use Node 22 and Chromium.

```sh
npm run avatar:atelier
npm run test:physics
npm run test:avatar
node scripts/avatar-gait-check.mjs out/avatars/Aster.vrm
npm run test:avatar:contact -- --toggle --strict --out out/avatars/contact.json out/avatars/Aster.vrm
node scripts/live-skirt-check.mjs out/avatars/Aster.vrm out/avatars/skirt.json
npx vite build
AVATAR_TEST_VRM=out/avatars/Aster.vrm npm run test:avatar:browser
```

The contact command accepts multiple local VRMs. `--toggle` also presses and releases the fold on 480 frozen frames per rig, retaining the previous contact surface at each transition. `--strict` fails on any remaining proxy pairs. It runs 120 walking frames, 120 running frames and 240 extreme-pose frames plus a separate 120-frame forced run for each file. It checks reversible switching and exact restoration, and reports cumulative pairs, swept contacts, peak displacement and per-step timings. `peakSelfMm` isolates the contact solve from body and envelope corrections. The independent skirt probe checks real triangles against other pleats, lining and stockings at sampled frames. Run the [hoodie mesh check](live-hoodie.md) for a compatible external rig. Motion outside these tests, coplanar contact, sewn seams and changes between samples need separate inspection.
