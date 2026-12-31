// SPDX-License-Identifier: MIT
// node --import tsx scripts/profile-loft-demo.ts ./out
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { triangleCount, type Material } from '../src/core/mesh';
import { profileLoft, type Loft } from '../src/core/profile-loft';
import { exportGLB } from '../src/export/glb';

export const glaze: Material = {
  name: 'Celadon', color: '#5caaa5', metalness: 0, roughness: 0.29, alpha: 'opaque', doubleSided: false,
};

// A 48 cm planter. The profile returns down the inner wall and ends at the floor of the bowl.
export const vessel: Loft = {
  segments: 256, bevelSteps: 4, flutes: 16,
  profile: [
    { y: 0, rx: 0.136 },
    { y: 0, rx: 0.153, bevel: 0.006 },
    { y: 0.024, rx: 0.153, bevel: 0.005 },
    { y: 0.029, rx: 0.143, bevel: 0.004 },
    { y: 0.044, rx: 0.143, bevel: 0.006 },
    { y: 0.066, rx: 0.168, relief: 0.018, bevel: 0.017 },
    { y: 0.114, rx: 0.187, relief: 0.039, bevel: 0.028 },
    { y: 0.354, rx: 0.228, relief: 0.035, bevel: 0.045 },
    { y: 0.410, rx: 0.229, relief: 0.012, bevel: 0.009 },
    { y: 0.425, rx: 0.226, bevel: 0.005 },
    { y: 0.435, rx: 0.226, crease: true },
    { y: 0.435, rx: 0.237, bevel: 0.005 },
    { y: 0.446, rx: 0.237, bevel: 0.004 },
    { y: 0.446, rx: 0.231, crease: true },
    { y: 0.454, rx: 0.231, crease: true },
    { y: 0.454, rx: 0.245, bevel: 0.008 },
    { y: 0.480, rx: 0.245, bevel: 0.011 },
    { y: 0.480, rx: 0.207, bevel: 0.011 },
    { y: 0.375, rx: 0.207, bevel: 0.055 },
    { y: 0.113, rx: 0.164, bevel: 0.027 },
    { y: 0.062, rx: 0.141, bevel: 0.021 },
    { y: 0.062, rx: 0.097 },
  ],
};

export const planter = (lod: 0 | 1 | 2) => profileLoft({ ...vessel, lod }, glaze);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? 'dist/loft';
  mkdirSync(dir, { recursive: true });
  for (const lod of [0, 1, 2] as const) {
    const mesh = planter(lod), name = `Planter_LOD${lod}`;
    const bytes = exportGLB(mesh, name, new Map());
    writeFileSync(join(dir, name + '.glb'), bytes);
    console.log(name, triangleCount(mesh), 'triangles,', bytes.length, 'bytes');
  }
}
