# Aster in Avatar Lab

After [setting up the character assets](../CONTRIBUTING.md#getting-set-up) in the fork, run `npm run avatar:atelier` and open `out/avatars/Ver.html`. This regenerates the [Atelier example](../examples/atelier/README.md) base GLB and garment metadata, converts the motion pass in memory and bundles Aster beside both Dawn variants. Keep a backup of any manual edits to those generated files before rebuilding. Run `node scripts/atelier-avatar-check.mjs out/avatars --stress` to include deep steps in the collision test.

To add other avatars in the same build, set [AVATAR_MANIFEST](avatar-lab.md) to a local manifest containing only the additional VRMs. The generated HTML contains their complete geometry and textures.

### Convert an existing animated export

If you already have the animated GLB and its matching motion report, run the following from the repository root.

```sh
node --import tsx scripts/atelier-avatar.mjs
node scripts/atelier-avatar-check.mjs
```

For another build location, pass the input GLB, output directory and corresponding report. The report's SHA-256 must match the animated GLB because it supplies lengths for this particular set of weighted joints.

```sh
node --import tsx scripts/atelier-avatar.mjs build/Aster-fisica.glb out/avatars build/Aster-fisica.json
node scripts/atelier-avatar-check.mjs out/avatars
```

The default output directory is `out/atelier-avatar`. Open **Aster.vrm** in Avatar Lab for live motion. **Aster.glb** contains the same T-pose mesh and 107 skin joints for editing. Keep **Aster-fisica.glb** for the original six baked actions. The conversion removes clip samplers and their binary data from both new files. The [MakeHuman and CMU notices](../examples/atelier/licenses/MakeHuman-CMU.txt) are included in VRM metadata.

## What moves

The script rotates the arms and forearms into a T-pose, rebinds affected vertices and normals, then updates inverse bind matrices. It retains the existing skin weights, textures, UVs, waist anchors and 34 sparse facial targets. A check rejects morphs that extend into the rebound region.

| Part | VRM spring chains | Contact proxy |
| --- | ---: | --- |
| Skirt, lining and trim | 16 existing hem ribs | Two thigh capsules |
| Hair | 9 locks | Head sphere |
| Earrings and bead chains | 4 hangers | Head sphere |
| Cape and bow | 3 panels and 2 tails | Chest capsule |

Each spring rotates an existing weighted joint towards a new unweighted end. Hem ends follow the full vertical drop of the weighted lower folds and half of their horizontal flare. This keeps the spring direction closer to vertical, so the solver can preserve panel length when a turn stops abruptly. Each hem sphere uses the distance to the nearest thigh capsule in the leg frame, less 0.1 mm of free travel. This accounts for the extra fabric between a pleat's centre and its inside edge. The shorter chains use the motion report's lengths. The model already hangs under its own weight at rest, so the authored profile starts with zero additional gravity. Parent motion supplies the impulse. Four VRM rotation constraints carry the shoulder and elbow helpers at 63% and 50% respectively.

## Check the result

The check validates both files with the Khronos glTF validator, decodes all seven material maps and plays 300 frames in three-vrm. It checks the bind matrices, arm directions, constraint ratios, independent movement of all 34 springs and convergence after the rig stops. The source's two tangent-generation warnings on Briefs and Gloves remain.

The test also checks the skinned skirt against the stockings at 10 Hz for three seconds per trial. It compares triangle edges against the opposite surface in both directions. This detects crossings between the proxy endpoints. For the full-detail example, the ordinary torso loop and a second loop with 0.18 rad opposing thigh swings each passed 30 samples.

Run `node scripts/atelier-avatar-check.mjs --stress` to include the 0.32 rad trial. All 30 additional samples passed with the fitted contact radii. Each enabled trial fails on any sampled crossing. The test covers the skirt and stockings at thigh height, excludes coplanar contact and cannot rule out crossings between samples.

When embedding in another three-vrm player, update world matrices and reset spring history after initial placement or a discontinuous pose change. This avoids a transient jump where the cape depends on a shoulder constraint.

```js
avatar.update(0)
avatar.scene.updateMatrixWorld(true)
avatar.springBoneManager?.reset()
```

Native spring collision acts at the end of each panel. It cannot enforce clearance of every triangle, couple adjacent pleats or reproduce Atelier's custom running correction. A player without VRM node constraints will also miss partial shoulder and elbow following. Check deep bends and fast steps in the destination player.
