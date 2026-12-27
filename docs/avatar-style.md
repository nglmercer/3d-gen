# Editing a generated avatar

The studio uses [styleAvatar](../src/export/avatar-style.ts) to edit an Ara GLB before attaching motion. Keep the neutral export in memory and derive every preview from it. Using a previous preview as the input would compound the shape and colour changes.

```ts
import { styleAvatar } from '../src/export/avatar-style';

const edited = styleAvatar(neutral, {
  hairColor: '#60b6ca',
  eyeColor: '#dd0033',
  accessoryColor: '#66eeec',
  outfitColor: '#ff8dea',
  fringe: -0.4,
  sides: -0.5,
  back: -0.6,
  volume: -0.3,
  sweep: -0.4,
  accessories: true,
});
```

Export `edited` as GLB or pass it to `exportVRM` and then `bindAvatarMotion`. The final cut determines the spring positions and weights. Input and output are both `Uint8Array` values. A neutral style returns the input unchanged.

## Controls

| Setting | Range and effect |
| --- | --- |
| `fringe`, `sides`, `back` | −1 to 1, default 0. Negative values shorten a region. Positive values lengthen it. |
| `sweep` | −1 to 1, default 0. Rotate the fringe along the forehead. |
| `volume` | −1 to 1, default 0. Adjust the silhouette around the scalp. |
| `hairColor`, `eyeColor`, `accessoryColor` | sRGB `#rrggbb`. Leave empty to retain the artwork. |
| `outfitColor` | sRGB `#rrggbb` multiplier. The original textile, folds and normal map remain visible. A dark fabric limits the brightness of the result. |
| `accessories` | Defaults to true. Set false to remove triangles using the ornament swatches of the illustrated hair atlas. |

## Geometry and artwork

The input is an Ara-generated GLB with packed attributes and indexed primitives. Hair materials named `Head · Hair`, `Camellia hair` or `Hair` receive a continuous spatial deformation. Coincident vertices on the two sides of a UV seam receive the same displacement. The normal transformation uses the local slope of that deformation. Face morphs and skin weights remain untouched. At extreme settings, inspect the silhouette and check that the fringe clears the eyes and the ends clear the collar.

The [illustrated layout](../src/core/looks/anime/paint.ts) shares a texture between the skin, eyes, hair and jewellery. For the built-in anime style and [Lantern](../examples/head-packs/README.md), the editor repaints the hair strips, iris disks and ornament ramps independently. It keeps the skin and eye whites intact. This path expects the 1024 × 1024 RGB image produced by Ara's PNG writer. New atlases need an explicit layout before the studio can paint their individual regions.

Other packs can provide separate materials using part names `Hair`, `Iris`, `Irises`, `Eyes`, `Jewelry`, `Jewellery`, `Earrings` or `Ornaments`. These get a material tint. A combined face texture with an unknown layout is left alone. Use a separate hair part so that the controls cannot reshape facial geometry.

## Already rigged avatars

For an authored VRM, pass the neutral bytes to `avatarStyleSupport` once on load. The result has one boolean per `AvatarStyle` field. Use the same optional profile for every call to `styleAvatar`. Keep the edited VRM directly. Its existing skin, joint transforms, animation clips, VRM expressions and spring settings stay in place. A large cut can take the ends away from their original joint or collider positions, so check it in motion.

For a file with vertex paint and shared materials, select whole mesh nodes by exact name. Keep this mapping with the source file. For example:

```ts
import { avatarStyleSupport, styleAvatar } from '../src/export/avatar-style';

const profile = {
  hair: ['Crown', 'Locks'],
  iris: ['Left iris', 'Right iris'],
  outfit: ['Jacket', 'Trousers'],
};
const controls = avatarStyleSupport(neutral, profile);
const edited = styleAvatar(neutral, {
  back: controls.back ? -0.2 : 0,
  outfitColor: controls.outfitColor ? '#5088ad' : '',
}, profile);
```

A vertex profile replaces automatic material and atlas detection. Select only nodes whose entire surface belongs to one region. Leave out separate ink, skin and trim nodes. Colour edits remap linear float `COLOR_0` RGB or RGBA midtones, preserving ink, highlights and alpha. The editor skips colour accessors shared with another region. Hair sections use a single set of bounds for a continuous cut. They require packed float positions and normals, no hair morph targets and, for multiple nodes, one shared skin. Packed attributes can include their natural byte stride. Interleaved and sparse vertex channels are excluded. Leave the profile undefined for Ara's illustrated atlas.

## Check both variants

Run `node --import tsx scripts/avatar-style-check.ts` after setting up the project's assets. Alternatively, set `AVATAR_INPUT_DIR` to a directory containing neutral T-pose exports named `Dawn-female.glb` and `Dawn-male.glb`. The check exercises the five controls, seams, texture and garment edits, accessory removal, morph preservation and fallback for unknown atlases. The synthetic fixture checks a shared material, coincident vertices across two hair sections, alpha, preserved spring metadata and disabled controls for incompatible channels.
