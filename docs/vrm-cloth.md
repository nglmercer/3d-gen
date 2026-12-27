# Garment contact outside Avatar Lab

Choose **Export → Download VRM with cloth profile** in [Avatar Lab](avatar-lab.md) for a recognized skirt or hoodie. The normal VRM button continues to export the authored rig with your edits. The profile download adds the garment data to the neutral VRM and adjusts compatible spring supports. Both exports exclude the current pose, animation clock, pressure and temporary vertex corrections.

## What another player sees

| Player | Effect |
| --- | --- |
| VRM 1.0 player with SpringBone | Standard joints and colliders. Improved support for the fitted patterns. Fabric can still intersect. |
| three-vrm host with the Ara Cloth module | The same springs plus contact between supported fabric surfaces, fitted to the current pose on each update. |
| Player ignoring springs | Only the underlying animated skin. |
| Playback of an authored GLB clip | Use the [cloth baker](../examples/secondary-motion/CLOTH.md) for fixed motion. A baked clip cannot react to new live poses. |

The [VRM 1.0 overview](https://vrm.dev/en/vrm1/) separates humanoid, constraints and springs. [VRMC_springBone 1.0](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_springBone-1.0/README.md) tests a joint end against assigned shapes such as spheres and capsules. It has no general cloth-to-cloth solver. Rigging each neighbouring panel as the other's collider can also introduce cyclic update dependencies. The standard fit here uses supports attached to the thighs or chest. It never depends on another spring chain driving a collider.

For the [pleated skirt](live-skirt.md) the portable fit gives 14 of the 16 ribs their own pair of directional thigh capsules. The [hoodie](live-hoodie.md) can add two rear and four front capsules, plus one for compatible rear hair. These are measured, pattern-specific fits. Other bind frames require new calibration. The joint coefficients, source mesh, textures, identity and permissions remain in the file. The collider lists can change the spring motion seen in other players.

## Create files from the command line

Use Node 22 from the repository root with the dependencies installed. Substitute your own self-contained source VRM or build the [Atelier example](atelier-avatar.md) first. Choose a fresh output path. The CLI refuses to overwrite an existing file.

```sh
npm run avatar:atelier
npm run avatar:cloth -- out/avatars/Aster.vrm out/avatars/Aster.cloth.vrm
npm run avatar:player -- out/avatars/Aster.cloth.vrm
```

Open `out/vrm-player/Visor.html` directly in a browser with WebGL 2. This is a separate Three.js host with its own loader, camera and controls. It does not import Avatar Lab. With no arguments the player starts empty. With arguments it embeds **complete copies** of the files for offline use. Treat that HTML as private when it contains private models. The player also accepts local VRMs by drag and drop. Its Spanish controls offer walking, running, an extreme pose sequence, orbit, garment close-ups, a single step and a reversible comparison. Turning the correction off shows the uncorrected pose with the same spring state, including any forced test fold.

## Add support to another three-vrm application

The build also writes `ara-cloth.module.js`, an ES module that imports the host's `three` instance. Use the same bundler or import map as the host. The player does not need the CLI or the editor. The following assumes a GLTFLoader with VRMLoaderPlugin registered.

```js
import { attachCloth } from './ara-cloth.module.js';

const gltf = await loader.loadAsync(url);
const vrm = gltf.userData.vrm;
const cloth = attachCloth(gltf);
scene.add(vrm.scene);

function step(seconds) {
  // Set the normalized pose or update the host's animation mixer here.
  vrm.update(seconds);
  // Optional diagnostics after update: cloth?.last?.stats
}

function unload() {
  cloth?.dispose();
  scene.remove(vrm.scene);
  // Dispose the host's GPU resources as usual.
}
```

Call the existing VRM update once per simulation step. The plugin restores the previous render offsets, runs the original update, and solves contact on the resulting skin. It does not start a second animation loop. The example uses a 1/60 s step. Use `cloth?.reset()` before discontinuous changes of pose. With the simulation paused use `cloth?.show(false)` and `cloth?.show(true)` to compare one frame. The optional `pressure(1)` and `pressure(0)` controls test a fold. The integration is idempotent for a VRM instance. Dispose it before replacing the model.

Keep the original primitive layout, vertex order, skeleton, UVs and mesh names. Skip vertex removal, mesh merging, bone merging and other topology rewrites for these rigs. Do not attach two cloth solvers. The [pixiv bones example](https://github.com/pixiv/three-vrm/blob/d381848d37a6342b9e4b0c1dc94a91e0d0b95648/packages/three-vrm/examples/bones.html) can open the standard files without this module. In a separate copy, skip its mesh optimizations, call `attachCloth(gltf)` after loading and keep its normal VRM update. Tested with three-vrm 3.7.0. Other engines would need a compatible implementation.

## File contract

The root [glTF extras](https://github.com/KhronosGroup/glTF/blob/main/specification/2.0/schema/extras.schema.json) key `araCloth` contains a version number (1) and an ordered `panels` array. This is application data. No new entry in `extensionsRequired`, script, URI or sidecar is necessary. Removing extras removes this integration's profile. The standard spring changes stay in the VRM.

Each panel has a zone (`skirt`, `hood` or `cords`), contact thickness in metres, flattened proxy triangle indices, inverse masses with zeros at the pins, and binding sizes as pairs of render vertex count and affected vertex count. The matching adapter reconstructs sampled positions, body clearance, crease motion and render weights from the authored pattern. Only compatible adapters can interpret this version. The reader checks the panel order, bindings, mass values, indices and bounded thickness before use. Missing or invalid data leaves the native update in place. This checks compatibility with a known pattern, not arbitrary garment safety.

## Verify one export

```sh
npm run test:physics
npm run test:avatar:cloth -- out/avatars/Aster.vrm out/avatars/Aster.cloth.vrm
node scripts/portable-skirt-check.mjs --exported out/avatars/Aster.cloth.vrm out/avatars/Aster.vrm out/avatars/standard.json
node scripts/live-skirt-check.mjs --attached --every-frame out/avatars/Aster.cloth.vrm out/avatars/attached.json
```

For a compatible pullover, replace the skirt commands with the following.

```sh
node scripts/portable-hoodie-check.mjs original.vrm exported.vrm standard.json
node scripts/live-hoodie-check.mjs --attached exported.vrm attached.json
```

The standard checks use the original three-vrm update alone. The attached checks exercise the external module on the exported bytes. The file check also covers binary preservation, metadata, the Khronos glTF validator, malformed profiles, a second export, three motion sequences, reversible display and cleanup. The glTF validator does not certify VRM engine behaviour or validate private extras. Distinguish close pairs on the simplified surface from sampled triangle intersections and projected clearance. See [measurement limits](avatar-contact.md).
