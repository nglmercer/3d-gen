# Avatar Lab

The fork's character builder can open a second view of a generated avatar. It builds a neutral game rig in a T-pose, applies the edits, exports the VRM in a worker and loads those very bytes into three-vrm. The preview can relax the arms, rotate the torso and drive facial expressions. The downloads keep the neutral bind pose.

![The offline editor with Dawn's hair, outfit and spring controls](../examples/head-packs/avatar-lab.png)

## Open the editor

1. [Set up the repository](../CONTRIBUTING.md#getting-set-up) and run `npm run dev`. Open the character builder at `/app/`.
2. Open **All animations → Add animations…**. Import [Lantern](../examples/head-packs/lantern.ara-pack.json), then select **Detailed → Skin & eyes → Head style → Dawn · Lantern**. Change **Gender** to try the other variant. Use **Face details** in the builder to shape the eyes, chin, nose and mouth first.
3. Open **Export → Avatar Lab · VRM 1.0**. Pick **Face** or **Body** above the preview. Drag to inspect the cut, use the wheel to zoom, and check the silhouette from the top. The builder retains its existing rig, pose, animations and export settings when you close the lab.
4. In **Design**, adjust the fringe, side and back lengths, volume, sweep, iris colour, hair, clothing and earrings. Each edit starts from the unmodified export. A reset returns to the authored colours. See [which controls work on other materials](avatar-style.md).
5. In **Physics**, start **Test motion**. A zero strength removes the chains for that region. **Open region profile** accepts a JSON file with up to 32 regions, including hoods and cords. Try [the example](../examples/head-packs/lantern.motion.json). **Automatic** restores material-based detection. See [profile coordinates and limits](avatar-motion.md).
6. Under **Face**, preview emotions and speech vowels. For real-time input choose **Use camera** or **Connect local**. Leave this tab, hide the document, click **Stop tracking** or close the lab to stop capture.
7. Under **Export**, review the avatar name and author. Choose **Save JSON** to retain the cut, palette, motion values and any custom selection profile. **Open JSON** reapplies these settings to the current base character. Use Ara’s **Save character** separately for the original body and face. The lab's JSON omits the mesh, identity, video and tracker connection.

The lab runs on characters built by Ara. Imported model files use their own rigs and retain the normal import tools. The GLB button downloads the styled rig without clips. The VRM button adds the humanoid, expressions, contacts and spring chains. The scene's temporary preview poses are never baked into a download. VRM springs approximate fabric movement. For cloth surface self-contact, use the [separate offline baker](../packages/secondary-motion/README.md).

## Local tracker

The camera module is optional. Run `npm run avatar:camera` before building the site to include it. A verified [Face Landmarker model and local runtime](avatar-vrm.md#optional-offline-detector) are embedded in a separate file. Camera processing starts only after a button press and browser permission. The app requests video without audio and does not upload frames. Run on localhost or HTTPS for reliable camera permissions.

An existing tracker can instead serve a WebSocket on `127.0.0.1`. The default port is `8765`. Connect from the **Face** tab. The preview receives one JSON object per text message, up to 4,096 characters. The exact port is user-selected and never restored from an imported file. The client sends no frames to the tracker. Servers should check the page origin before accepting a connection.

```json
{"yaw":0.25,"pitch":-0.12,"roll":0.05,"weights":{"blinkLeft":0.9,"aa":0.6,"mouthSmile":0.15}}
```

Angles use radians in YXZ order. Weights use the 0–1 range. [Accepted channels](../src/app/avatar/tracking.ts) include the five speech vowels, independent eye blinks and brow controls. Unspecified values return to neutral each frame. After 600 ms without a valid message the preview returns to manual expressions. Close the connection to stop tracking.

## Test or distribute an offline preview

With Node 22, dependencies and the [character assets](../CONTRIBUTING.md#getting-set-up) installed, run these commands from the repository root.

```sh
npm run typecheck
OUTPUT_DIR=out/avatars npm run test:avatar
npm run avatar:demo
```

Open `out/avatars/Ver.html`. It includes two real GLBs, the Spanish editor and a dedicated worker. Both variants work without a network connection. To add camera support, run `npm run avatar:camera` and then `npm run avatar:demo -- --camera`. Keep `avatar-camera.js` beside the HTML. Check the distribution terms of the camera model, the character assets and the code licenses before sharing. Some browsers restrict cameras on local file URLs.

For browser integration tests, set `CHROME` if necessary, then run the following.

```sh
npm run avatar:camera
npm run test:avatar:camera
npx vite build
npm run test:avatar:browser
```

The browser tests use synthetic video and tracker frames. They exercise an imported pack, spring toggles, file round trips, VRM and GLB downloads and retention of the builder state. Test live tracking with your own tracker and verify the result in your target VRM player before streaming.
