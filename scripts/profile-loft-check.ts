// SPDX-License-Identifier: MIT
// node --import tsx scripts/profile-loft-check.ts [--bench]
import assert from 'node:assert/strict';
import { MeshAssembler, triangleCount, type MeshData } from '../src/core/mesh';
import { profileCage, profileLoft, type Loft } from '../src/core/profile-loft';
import { exportGLB } from '../src/export/glb';
import { glaze, vessel } from './profile-loft-demo';

function reference(options: Loft) {
  const assembler = new MeshAssembler();
  assembler.add(profileCage(options), glaze);
  return assembler.build();
}

// The assembler orders vertices by first use. Compare every referenced corner, independent of numbering.
function checkParity(a: MeshData, b: MeshData) {
  assert.deepEqual(a.materials, b.materials);
  assert.equal(a.positions.length, b.positions.length);
  assert.deepEqual(a.groups[0].polySizes, b.groups[0].polySizes);
  for (const field of ['indices', 'polyIndices'] as const) {
    const lhs = a.groups[0][field], rhs = b.groups[0][field];
    assert.equal(lhs.length, rhs.length);
    for (let i = 0; i < lhs.length; i++) {
      for (const attr of ['positions', 'normals', 'uvs'] as const) {
        const size = attr === 'uvs' ? 2 : 3;
        for (let k = 0; k < size; k++) assert.equal(a[attr][size * lhs[i] + k], b[attr][size * rhs[i] + k]);
      }
    }
  }
}

// Join only identical positions for this check. Every geometric edge of a closed vessel
// must occur twice with opposite direction, including the cap, crease and UV splits.
function checkSurface(mesh: MeshData) {
  const { positions: p, normals, uvs } = mesh;
  const { indices } = mesh.groups[0];
  assert(p.every(Number.isFinite) && uvs.every(v => v >= 0 && v <= 1));
  const points = new Map<string, number>(), edges = new Map<number, number>();
  const ids = new Uint32Array(p.length / 3);
  for (let i = 0; i < ids.length; i++) {
    const key = p.subarray(3 * i, 3 * i + 3).join(',');
    if (!points.has(key)) points.set(key, points.size);
    ids[i] = points.get(key)!;
    assert(Math.abs(Math.hypot(...normals.subarray(3 * i, 3 * i + 3)) - 1) < 1e-6);
  }
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const uvArea = (uvs[2*b] - uvs[2*a]) * (uvs[2*c+1] - uvs[2*a+1])
      - (uvs[2*c] - uvs[2*a]) * (uvs[2*b+1] - uvs[2*a+1]);
    assert(uvArea > 0, 'UV fold or collapse');
    const bx = p[3*b] - p[3*a], by = p[3*b+1] - p[3*a+1], bz = p[3*b+2] - p[3*a+2];
    const cx = p[3*c] - p[3*a], cy = p[3*c+1] - p[3*a+1], cz = p[3*c+2] - p[3*a+2];
    const x = by*cz - bz*cy, y = bz*cx - bx*cz, z = bx*cy - by*cx;
    assert(Math.hypot(x, y, z) > 1e-12, 'collapsed triangle');
    volume += p[3*a]*x + p[3*a+1]*y + p[3*a+2]*z;
    for (let k = 0; k < 3; k++) {
      const u = indices[i + k], v = indices[i + (k + 1) % 3];
      const key = ids[u] * ids.length + ids[v];
      assert(!edges.has(key), 'duplicate directed edge');
      edges.set(key, ids[v] * ids.length + ids[u]);
    }
  }
  for (const reverse of edges.values()) assert(edges.has(reverse), 'crack in surface');
  assert.equal(points.size - edges.size / 2 + triangleCount(mesh), 2);
  assert(volume > 0, 'inverted winding');
  return volume / 6;
}

const cylinder: Loft = { segments: 32, profile: [{ y: 0, rx: 1 }, { y: 2, rx: 1 }] };
const drum = profileLoft(cylinder, glaze);
assert(Math.abs(checkSurface(drum) - 32 * Math.sin(2 * Math.PI / 32)) < 1e-6);
for (const attr of ['positions', 'normals'] as const) {
  assert.deepEqual(drum[attr].slice(0, 3), drum[attr].slice(96, 99));
}
assert.equal(drum.uvs[0], 0);
assert.equal(drum.uvs[64], 1);
assert.equal(drum.normals[66 * 3 + 1], -1);
assert.equal(drum.normals[99 * 3 + 1], 1);
const noCaps = { ...cylinder, caps: false };
checkParity(profileLoft(noCaps, glaze), reference(noCaps));
assert.equal(triangleCount(profileLoft(noCaps, glaze)), 64);

const elbow: Loft = {
  segments: 8, bevelSteps: 4, caps: false,
  profile: [{ y: 0, rx: 1 }, { y: 1, rx: 1, bevel: 0.2 }, { y: 1, rx: 0.5 }],
};
const arc = profileCage(elbow);
for (let i = 1; i <= 5; i++) {
  const k = i * 8 * 3;
  assert(Math.abs(Math.hypot(arc.positions[k] - 0.8, arc.positions[k + 1] - 0.8) - 0.2) < 1e-6);
}
const shifted: Loft = {
  segments: 16, profile: [{ y: 0, rx: 1 }, { y: 1, rx: 1.1, rz: 0.8, x: 0.1, crease: true }, { y: 2, rx: 0.6, z: 0.1 }],
};
checkParity(profileLoft(shifted, glaze), reference(shifted));
const rounded = profileLoft({ ...shifted, smooth: true }, glaze);
checkSurface(rounded);
assert.equal(triangleCount(rounded), 2 * (4 * 32 + 3 * 32));

for (const bad of [
  { segments: 12.5 }, { flutes: -1 }, { bevelSteps: 0 }, { profile: [] },
  { profile: [{ y: 0, rx: 1 }, { y: 0, rx: 1 }] },
  { profile: [{ y: 0, rx: 0 }, { y: 1, rx: 1 }] },
  { profile: [{ y: 0, rx: NaN }, { y: 1, rx: 1 }] },
  { profile: [{ y: 0, rx: 1e70 }, { y: 1, rx: 1 }] },
  { profile: [{ y: 0, rx: 1 }, { y: 0, rx: 1, rz: 2 }] },
  { profile: [{ y: 0, rx: 1 }, { y: 1, rx: 1, bevel: 0.5 }, { y: 1.1, rx: 1 }] },
  { segments: 1024, profile: Array.from({ length: 250 }, (_, y) => ({ y, rx: 1 })) },
]) assert.throws(() => profileCage({ ...cylinder, ...bad }), RangeError);

for (const lod of [0, 1, 2] as const) {
  const options = { ...vessel, lod }, mesh = profileLoft(options, glaze);
  checkParity(mesh, reference(options));
  assert.deepEqual(profileLoft(options, glaze), mesh);
  const volume = checkSurface(mesh);
  console.log(`LOD ${lod}: exact corner parity, closed mesh, signed volume ${volume.toFixed(7)} m³`);
  if (process.argv.includes('--bench')) {
    const measure = (fn: () => unknown) => {
      const samples: number[] = [];
      for (let i = 0; i < 30; i++) {
        const start = performance.now();
        fn();
        if (i >= 5) samples.push(performance.now() - start);
      }
      return samples.sort((a, b) => a - b)[12];
    };
    const fast = measure(() => profileLoft(options, glaze)), base = measure(() => reference(options));
    const exportTime = measure(() => exportGLB(mesh, `Planter_LOD${lod}`, new Map()));
    console.log(`median of 25, ms: loft ${fast.toFixed(3)}, assembler ${base.toFixed(3)}, ratio ${(base / fast).toFixed(2)}x, GLB ${exportTime.toFixed(3)}`);
  }
}
