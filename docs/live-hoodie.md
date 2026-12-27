# Live hoodie contact

Avatar Lab can fit two contact patches to a rigged pullover. Each patch reads the animated mesh after the spring step. The corrections affect the preview's vertex positions and are removed before the next solve. A VRM download retains its own springs. Other players need their own contact solver.

## Supported geometry

The adapter recognizes a particular sewing pattern in metres, with Y up, the front along +Z and anatomical left at +X. It checks the indexed triangle grids. Mesh names by themselves do not supply a contact surface.

- Use a bone named `upperChest`. The outer shirt hull `Pullover_Ink` starts with a lathed grid going down from the collar, with a duplicated seam in front. Regions of this hull are fixed support surfaces.
- The two `Hood_L` and `Hood_R` panels are mirrored row-major grids. Each starts with the lining followed by upper and lower outer bands. The last column lies on the centre back. The adapter joins the two halves, skips the duplicate row at the band boundary, and leaves the collar pinned. Render vertices, trim and seam duplicates follow the outer fabric via barycentric weights.
- Both `Drawcord_L` and `Drawcord_R` have a matching outer mesh with the `_Ink` suffix. Each outer mesh starts with a capped tube, followed by a capped ferrule. Each end cap has a fan of separate vertices. The strings use two moving rails each. When the tips approach one another, the adapter fits their lateral envelopes in chest space before the triangle solve. This conservative guard also separates tips that would otherwise exchange sides at different depths. The eyelets stay fixed to the garment.
- Use separate, indexed, skinned meshes with packed float positions. Keep triangle order within rows in either winding. Decimation, triangle reordering and merging separate garments can invalidate the pattern. A different sewing pattern needs its own [surface adapter](../packages/secondary-motion/README.md).

A hoodie with a compatible shirt hull can have an independent hood or cord pair. Unsupported parts retain their authored animation. For pressure tests the hood rim rotates around its animated crease and the loose cord ends sweep inward. Release the fold to remove the extra pressure.

## Check an external rig

From the repository root with dependencies installed, run

```sh
node scripts/live-hoodie-check.mjs /path/to/avatar.vrm out/hoodie-check.json
```

Use an existing output folder. The rig for this check must include both patches, the render shirt `Pullover` and the two eyelets `Eyelet_L` and `Eyelet_R`. The script runs 1,080 frames at 60 Hz across walking, running, an extreme-pose sequence, a gradual fold at rest and the same three motion tests under full pressure. It compares the same posed mesh with corrections on and off, checks the eyelet buffers and verifies exact restoration.

The clearance metrics use the actual skinned render geometry. The chest measurement projects free cord vertices along local Z against shirt triangles. The lateral measurement compares the two cord envelopes along local X. A positive lateral gap guarantees disjoint projections. A negative gap indicates projected overlap, which may also occur at different depths. The hood measurement is the unsigned distance from sampled rim vertices to non-adjacent upper fold triangles. These tests exclude sewn regions, the lining and unrelated body parts. The solver's contact counts refer to its coarser surface. They cannot certify every pair of triangles between sampled poses.
