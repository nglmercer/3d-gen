# VTuber export and face tracking

Avatar Lab rebuilds a character on the game rig in a neutral T-pose with face and speech shapes enabled. This produces a GLB for editing or interchange. The VRM download includes [secondary motion](avatar-motion.md) and runs in VRM 1.0 players. Play or retarget animations on the host. For a GLB with Ara's baked clips, use the ordinary character exporter instead.

## Build a VRM in code

```ts
import { exportVRM } from './src/export/vrm';
import { bindAvatarMotion } from './packages/secondary-motion/avatar.mjs';

const rigid = exportVRM(glb, {
  name: 'Dawn', author: 'nglmercer',
  thirdPartyLicenses: 'MakeHuman (CC0 1.0). Lantern by nglmercer (MIT).',
});
const vrm = bindAvatarMotion(rigid, { hair: 0.8, accessories: 0.8, cloth: 0.35 });
```

The input must be a single skinned Ara GLB with embedded textures, no animation clips, and the 34 expression and speech targets. The game rig maps 55 humanoid bones with fingers, eyes and jaw. Lite rigs omit fingers. Leave out eye and jaw bones with `faceBones: false` when the face uses only morphs. Ara's coordinate frame already faces +Z with Y up, so the writer preserves the original skin matrices, geometry, painted unlit materials and PBR clothing.

The output uses [VRMC_vrm 1.0](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/README.md). Supply the avatar's name and author. Optional fields include `version`, `copyrightInformation`, `references` and `thirdPartyLicenses`. The [VRM permission defaults](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/schema/VRMC_vrm.meta.schema.json) apply. Review redistribution rights and include any required licence notices for all imported assets before sharing a model.

The expression manager exposes 14 presets and 34 individual custom channels. Reset old weights before applying a new frame. Avoid driving the same movement twice, for example both `aa` and `viseme_aa`. On Dawn the facial geometry follows the head joint. Its eyelids and mouth respond to morph weights. Rotating eye or jaw bones alone has no effect on the painted face.

| Action | VRM presets |
| --- | --- |
| Rest and emotion | `neutral`, `happy`, `angry`, `sad`, `surprised`, `relaxed` |
| Eyelids | `blink`, `blinkLeft`, `blinkRight` |
| Speech | `aa`, `ee`, `ih`, `oh`, `ou` |

## Optional offline detector

Run these commands from the repository root with dependencies installed and Ara's assets available.

```sh
node scripts/avatar-camera.mjs
node scripts/avatar-camera-check.mjs
```

The first command builds `public/avatar-camera.js` separately. Run it before building the site if you want camera input. The builder downloads and verifies Google's [Face Landmarker v1 model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) once per build. To build offline set `FACE_MODEL` to a local copy of that model. The generated script contains the model and the WebAssembly SIMD runtime from the pinned `@mediapipe/tasks-vision` package. It requires a modern browser with WebGL 2 and WebAssembly SIMD.

The [MediaPipe detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) accepts a playing video element and processes at most about 15 frames per second. Detection runs in the browser without sending video to a service. The host requests camera access only on demand. Serve the app on localhost or HTTPS for live camera access. Aborting releases the detector and the host stops the media tracks.

Set `CHROME` to the browser executable if it is outside the detected paths. The smoke test opens a local file and streams a canvas into a video element. It checks blank frames, a rendered Ara character, 52 scores, a 4×4 transformation matrix, restarting, cancellation and absence of HTTP requests. It never opens a physical camera.

## Check both Lantern variants

```sh
OUTPUT_DIR=out/avatar node --import tsx scripts/avatar-vrm-check.mjs
```

The test writes `Dawn-female.glb`, `Dawn-male.glb` and their VRM counterparts. Omit `OUTPUT_DIR` to run in memory. Pass `--base-only` for GLBs only or `--rigid` for VRMs without springs. The full test checks base skin and material preservation, malformed inputs, Khronos glTF validation, native three-vrm loading, expression playback, T-pose orientation and spring response. It permits only the runtime tangent-generation warning for normal maps. See the [motion tests](avatar-motion.md) for weighted vertex measurements.
