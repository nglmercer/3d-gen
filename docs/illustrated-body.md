# Illustrated body proportions

Switch to the anime head, then use **Detailed → Body → Illustrated proportions**. In a character file the field is `animeProportions`, a number from 0 to 1. Omission or zero keeps the original fit. The Human head ignores it. Try a low value before using the full design on another body.

The optional deformation runs in the A pose after clothing fit and before rig placement. It measures the torso, thighs and lower legs on the individual, remaps the fitted surfaces and the joint references together and leaves the generated head and its expression offsets alone. This changes the height of the hips, width of the waist and lengths of the legs. The arms have a separate transition near the sleeve. Bind poses and facial controls still work in the exported GLB.

Inspect the actual garment and its lining during movement. Separate prop meshes, dresses with restrictive openings and combinations of extreme body sliders may need their own adjustments. The control does not enforce collision constraints or infer measurements from a reference picture.

After installing the assets run `node --import tsx scripts/illustrated-check.ts` from the repository root to check both head styles, exact neutral geometry, recipe persistence, share links, the three rig types and the static path.
