# A 24-second villa tour in Stage

This silent example puts the full villa and the coupé in one editable Stage project. The camera moves for 3.9 seconds, pauses for 0.1 seconds and then cuts to the next viewpoint. Cuts avoid passing through walls.

1. In the local Stage 3D scene editor, choose **Ejemplos → Escena vacía → Exportar Stage**. Save this fresh export as `out/empty.stage.json` inside the repository. Create the ignored `out` directory if necessary. Use a trusted template from the same editor that will open the tour. Its `Characters` source is carried through unchanged.
2. From the repository root after `npm ci`, run the commands below. Skip either generator command if the corresponding GLB is already available. The suite requires a complete villa, so omit `--cutaway`.

```sh
npm run generate:scene -- villa --stage
npm run generate:scene -- coupe --stage
node --import tsx scripts/scene-tour.ts out/empty.stage.json
```

3. Choose **Abrir documento**, open `out/villa-tour.stage.json` and press **Reproducir**. To inspect an angle, enter a time in **Tiempo (s)**.

| Seconds | View |
| --- | --- |
| 0–4 | Exterior and forecourt |
| 4–8 | Terrace across the pool |
| 8–12 | Lounge |
| 12–16 | Dining area and kitchen |
| 16–20 | Upstairs suite |
| 20–24 | Coupé on the driveway |

Pass an optional directory after the template path to read `villa.glb` and `coupe.glb` and write the project there. The project embeds both files. Add `--force` only when you want to replace the existing output. Keep a separate copy of any hand-edited project.

In [scene-tour.ts](../../scripts/scene-tour.ts), camera coordinates are in metres relative to the villa floor. The last shot uses driveway coordinates. The plinth raises the interior floor 1.54 m above the driveway, leaving space for the pool. The camera keys, three lights and ground are editable in Stage.

Tested with [Stage Characters at c34c5c1](https://github.com/RemakeLive/stage-engine/tree/c34c5c1/extensions/stage-characters). When sharing a generated project, include the [Ara MIT notice](../../LICENSE) and the license accompanying the supplied Stage component. The tested template uses the [Stage Characters MIT notice](https://github.com/RemakeLive/stage-engine/blob/c34c5c1/extensions/stage-characters/LICENSE). The script does not bundle an editor or a template.

## Record the tour locally

Use Chromium with H.264 WebCodecs support. Set `CHROME` if its executable is outside `/usr/bin/chromium`. Start a trusted local Stage Characters development server in `extensions/stage-characters` from the checkout linked above.

```sh
bun install --frozen-lockfile
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4195 --strictPort
```

In another terminal, run these commands from the 3d-gen root. The preview holds one frame from each shot for four seconds. Check the six angles before starting the full camera moves.

```sh
npm run render:tour -- out/villa-tour.stage.json --preview
npm run render:tour -- out/villa-tour.stage.json
```

The [TypeScript renderer](../../scripts/scene-tour-render.ts) passes the editable scene inputs to the local Stage renderer. It ignores component source embedded in the document. It targets this single 24-second scene with two models and no actors. The script uses Mediabunny and Chromium to write `out/villa-tour-preview.mp4` and `out/villa-tour.mp4` at 1280 × 720 without audio. The full film has 576 frames at 24 fps. Set `STAGE_URL` to a different loopback HTTP address if needed.

Keep roughly 200 MB free for the JPEG cache and film. Software WebGL can take over an hour. Rerun the command after interruption to reuse completed frames. Editing the project creates a new cache. If you change the Stage renderer, move the logged cache directory aside first. For a damaged JPEG, move just that file aside. Move any existing output film before recording a replacement.
