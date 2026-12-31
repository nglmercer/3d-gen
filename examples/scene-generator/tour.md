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
