# Lantern · Dawn

[Download the Lantern pack](lantern.ara-pack.json?raw=1) and import it in a build of Ara that supports head packs. One style, `lantern/dawn`, contains two distinct meshes. Both use a painted 1024 × 1024 atlas, unlit materials and the same set of facial controls.

![Dawn rendered from the front, three-quarter view and profile. The feminine variant has a swept mauve bob and jade drops. The masculine variant has an indigo crop and a single hoop.](dawn.webp)

## Try it

1. [Run the builder](../../CONTRIBUTING.md#getting-set-up) and open **All animations → Add animations…**. Drop `lantern.ara-pack.json` into the Packs window.
2. Choose **Detailed → Skin & eyes → Head style → Dawn · Lantern** and enable **Face close-up**.
3. Move **Gender** between the two ends. The swept bob changes to a crop at the midpoint. The face, ears, brows and jewellery change too.
4. Open **Face details**. Try **Eye size**, **Chin width** and **Mouth corners**. Change **Expression** or play an animation to inspect the eyelids and mouth.
5. Choose **Human** to restore the original head. The illustrated hair and jewellery belong to Dawn and move with the head.

## Try the rig in Avatar Lab

Open the builder's **Export** panel and choose **Avatar Lab · VRM 1.0**. Under **Physics**, choose **Test motion**. Load [the sample motion profile](lantern.motion.json) or turn off individual regions. Under **Face**, test a wink and the five vowels. The VRM contains spring joints, while the GLB download contains the edited rig without secondary motion. [Setup and offline demo](../../docs/avatar-lab.md).

## Geometry and animation

| Variant | Face | Hair and jewellery | Total triangles |
| --- | ---: | ---: | ---: |
| Feminine | 7,948 | 11,482 | 19,430 |
| Masculine | 9,288 | 10,200 | 19,488 |

The ten shape sliders range from −1 to 1, with zero as the authored shape. Each face also has 34 expression and speech targets. The renders below combine those targets with the sliders at their defaults, maximum and minimum, from left to right.

![Both variants smiling with closed eyes, winking with an O mouth and raising their eyelids.](expressions.webp)

## Credit

Original mesh, painted textures and previews by nglmercer, 2026. Distributed under the [MIT license](../../LICENSE). The [base generator](https://github.com/nglmercer/3d-gen/tree/794b288e505b1e9a85089d62606ed739462ca246/src/core/looks/anime) lives in the fork. The pack contains the exported head data only.
