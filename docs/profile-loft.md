# Profile lofts

Build a planter, lampshade or moulded column from XZ ellipses. The TypeScript kernel uses the
[core mesh types](architecture.md), runs in a worker or Node, and adds no dependencies.
All code and the example profile are original MIT contributions under the [project licence](../LICENSE).

```ts
import { profileLoft } from './src/core/profile-loft';
import { exportGLB } from './src/export/glb';

const mesh = profileLoft({
  segments: 96,
  lod: 0,
  profile: [
    { y: 0, rx: 0.12 },
    { y: 0.02, rx: 0.12, bevel: 0.005 },
    { y: 0.02, rx: 0.10, crease: true },
    { y: 0.3, rx: 0.08, rz: 0.09, x: 0.015 },
  ],
}, {
  name: 'Clay', color: '#cf906b', metalness: 0, roughness: 0.6, alpha: 'opaque', doubleSided: false,
});
const glb = exportGLB(mesh, 'Plinth', new Map());
```

## Authoring

- Work in metres, +Y up. Begin at the bottom and follow the outside up. To make a hollow planter,
  continue over the rim and down to the inner floor. Two flat end caps close the disks at the first
  and last rings. For an open tube set `caps: false`.
- Each section requires `y` and a positive X radius `rx`. Set `rz` for an ellipse, and `x` and `z`
  to move its centre. Set a global `flutes` count and use per-ring `relief` for a fractional
  cosine modulation of the radii. Keep its magnitude below one.
- On an interior corner use `crease: true` for a hard normal split, or set `bevel` to the distance
  trimmed from each neighbouring span. The rational quadratic is tangent to those spans and
  circular at a right angle in a circular meridian. Setbacks must leave room on each span.
  This operation shapes the profile before lofting. It does not bevel arbitrary mesh edges.
- `smooth: true` applies one existing Catmull–Clark pass before the UV split. It changes dimensions.
  Caps and creases have separate boundaries. Use `profileCage(options)` to obtain the native
  polygon data for a multi-part `MeshAssembler`.
- A welded angular seam keeps normals continuous. U follows angle, V follows cumulative
  profile length, and two planar cap charts occupy the bottom 40% of UV space.
  Supply ordinary core UVs to the exporter, which flips V for glTF.
- Use simple profiles with nested coplanar rings. Avoid touching or crossing sections, extreme
  offsets relative to feature size, and relief that pushes the outer wall through the inner wall.
  The kernel checks dimensions, trim distances and resolution. It does not solve self-intersections.

## Resolution and export

`lod` values 0, 1 and 2 divide angular and bevel sampling targets by 1, 2 and 4. Angular counts
round up to a multiple of four with at least eight slices and at least four samples per flute.
The kernel preserves every authored section. Low targets can therefore produce identical levels.
Use the finest level for close views and select a lower one by projected size in the caller.
The example writes one standard GLB per level. The app does not switch them automatically.

Limits are 2–256 sections, 8–1024 target segments, 1–16 bevel steps, 0–128 flutes and
200,000 cage faces after allowing four output quads per input face for subdivision.

From a checkout with the locked Node dependencies installed, run the following commands.
No character asset download is needed.

```sh
npm run typecheck
node --import tsx scripts/profile-loft-check.ts --bench
node --import tsx scripts/profile-loft-gltf-check.ts
node --import tsx scripts/profile-loft-demo.ts ./out/loft
```

The first geometry check compares every indexed attribute with the general assembler on
the same cage. It checks seam continuity, UV orientation, face area, welded edges, volume,
an analytic arc and a subdivided offset profile. The optional benchmark times complete
mesh builds on each path and GLB export separately, reporting medians after five warmups.
The second check uses the Khronos validator and Three.js loader for all three levels and
a larger 32-bit-index case. It compares bytes on repeated runs in the same runtime.
