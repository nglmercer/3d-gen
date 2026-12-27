# Head packs (fork prototype)

This draft targets the builder at `6a92306`. The upstream discussion is [#296](https://github.com/olatunde85/3d-gen/issues/296#issuecomment-8121030397). The neck and hair integration will need another pass after the builder update. Existing packs keep their animation and garment entries.

## Try a style

Download [Lantern · Dawn](../examples/head-packs/README.md) to exercise both bodies, all ten face controls and animated expressions.

1. In the character builder, open the animation browser and choose **Packs**. Import an Ara pack with a `heads` entry.
2. Open **Detailed → Skin & eyes → Head style**, or use **Quick build → Hair & face**. The fork also keeps the procedural **Anime** style available. With no compatible variant the human head stays visible. The requested ID stays in the recipe, so switching bodies or reloading the pack can restore it.
3. Switch back to **Human** for the original eyes, hair, teeth and headwear. The pack includes its own hair. Hats and human face accessories are outside the fit contract.
4. Save the character, reload it with the same pack and export a GLB. Imported geometry is embedded in the GLB. A character recipe references the pack by ID.

## Data contract

A version 1 `ara-pack` may supply `heads` alone or with other items. Each style has an item `id`, a display `name` and a `variants` object with at least one of `female` and `male`. The same 0.5 gender threshold as the body mesh selects the variant. All coordinates are data. The reader never runs a generator.

A variant contains up to 16 `parts` and 20,000 triangles **in total**, including hair and accessories. Each part supplies `name`, sRGB `color` (hex), flat XYZ `positions` and zero-based triangle `indices`. Split vertices at UV seams. Optional `uvs` have one pair per vertex and use the variant’s shared base64 PNG `texture` (at most 2048 pixels on each side).

Use +Y up and +Z forward. The origin is the skull joint's X and Z at the height of the top of the head (`head____tail`). One unit is the vertical distance from `jaw____tail` to `head____tail`. The head follows the skull bone. The builder extends the exposed body rim into the skull, so the mesh must enclose the upper neck. The two surfaces overlap at the joint. Their vertices remain separate. Check profiles, animation and low detail for each new model.

Use `unlit: true` for painted colour in the viewer and GLB. Optional `skinColor` sets a matching solid body colour. Parts can carry `morphs` keyed by Ara expression channels such as `jawOpen`. Offsets are flat groups of `[vertex, dx, dy, dz]` in the same coordinates. A vertex may appear only once per channel.

Run `npm run test:packs` to check the reader and `npm run test:heads` for the rig, variants, fallback, recipes and export. The small fixtures in the tests illustrate the file layout.

## Adjustable shapes

Open **Face details** after selecting a compatible style. A variant may declare up to 32 `shapes`. Each shape has an item `id`, a display `name`, numeric `min`, `max` and `default` in the range −4 to 4, and `deltas`. Supply one sparse list per part, in part order, using an empty list for unchanged parts. For example, this moves two points on the first of two parts.

```json
{"id":"width","name":"Width","min":-1,"max":1,"default":0,"deltas":[[0,-0.05,0,0,1,0.05,0,0],[]]}
```

The authored mesh corresponds to value zero. Each slider adds its value times the listed offsets. The result becomes the base of the exported mesh. Facial expression channels remain independent. Recipes store the values in `headShapes`. A body switch applies each matching ID within the new variant's range. Changing styles clears the previous choices.
