// SPDX-License-Identifier: MIT
// node --import tsx scripts/profile-loft-gltf-check.ts
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { triangleCount } from '../src/core/mesh';
import { profileLoft } from '../src/core/profile-loft';
import { exportGLB } from '../src/export/glb';
import { glaze, planter, vessel } from './profile-loft-demo';

const validator = createRequire(import.meta.url)('gltf-validator');
const loader = new GLTFLoader();
async function roundTrip(name: string, build: () => ReturnType<typeof planter>) {
  const mesh = build();
  const glb = exportGLB(mesh, name, new Map());
  assert.deepEqual(glb, exportGLB(build(), name, new Map()), `${name} must be repeatable`);

  const { issues } = await validator.validateBytes(glb);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 10)));
  const { scene } = await loader.parseAsync(glb.slice().buffer, '');
  const parts: Mesh[] = [];
  scene.traverse(node => { if (node instanceof Mesh) parts.push(node); });
  assert.equal(parts.length, mesh.groups.length);
  // The exporter flips V to glTF's texture origin and may narrow indices to 16 bits.
  const uv = mesh.uvs.map((x, i) => i % 2 ? 1 - x : x);
  parts.forEach(({ geometry }, i) => {
    assert.deepEqual(geometry.getAttribute('position').array, mesh.positions, `${name} positions`);
    assert.deepEqual(geometry.getAttribute('normal').array, mesh.normals, `${name} normals`);
    assert.deepEqual(geometry.getAttribute('uv').array, uv, `${name} UVs`);
    assert(geometry.index);
    assert.equal(geometry.index.array.BYTES_PER_ELEMENT, mesh.positions.length / 3 < 65536 ? 2 : 4);
    assert.deepEqual(Uint32Array.from(geometry.index.array), mesh.groups[i].indices, `${name} indices`);
  });

  const stats = { vertices: mesh.positions.length / 3, triangles: triangleCount(mesh), bytes: glb.byteLength };
  console.log(name, stats, 'exact round trip, no validator errors or warnings');
  return stats;
}

let previous = { vertices: Infinity, triangles: Infinity, bytes: Infinity };
for (const lod of [0, 1, 2] as const) {
  const name = `Planter_LOD${lod}`;
  const stats = await roundTrip(name, () => planter(lod));
  for (const key of ['vertices', 'triangles', 'bytes'] as const) {
    assert(stats[key] > 0 && stats[key] < previous[key], `${name} should reduce ${key}`);
  }
  previous = stats;
}
const dense = await roundTrip('Planter_uint32', () => profileLoft({ ...vessel, segments: 768 }, glaze));
assert(dense.vertices > 65535);
