/** Run after build-scene-kernel.mjs. Pass --bench for local warm merge timings, including JS/WASM copies. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { createKernel, type SourceMesh } from '../src/generator/kernel';

const bytes = readFileSync(new URL('../public/scene-kernel.wasm', import.meta.url));
const [ts, wasm] = await Promise.all([createKernel(), createKernel(bytes)]);
assert.equal(ts.backend, 'ts');
assert.equal(wasm.backend, 'wasm');
await assert.rejects(createKernel(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])), /Incompatible/);
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), []);

// Same inputs and analytical result as rust/scene-kernel/tests/merge.rs.
function fixture(): SourceMesh {
  return {
    positions: new Float32Array([7, 7, 7, 0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 1]),
    normals: new Float32Array(Array(5).fill([0, -1, 1]).flat()),
    uv: new Float32Array([8, 8, 0, 0, 1, 0, 2, 0, 0, 1]),
    indices: new Uint32Array([1, 2, 4, 1, 2, 3, 1, 1, 0]),
    matrix: new Float32Array(new T.Matrix4().elements),
  };
}

function compare(sources: SourceMesh[]) {
  const result = wasm.merge(sources);
  assert.deepEqual(result, ts.merge(sources));
  return result;
}

const reflected = fixture();
reflected.matrix.set(new T.Matrix4().makeScale(-2, 3, 0.5).setPosition(10, 0, 0).elements);
const sources = [fixture(), reflected];
const original = structuredClone(sources);
const packed = compare(sources);
assert.deepEqual(sources, original);
assert.deepEqual([...packed.indices], [0, 1, 2, 3, 5, 4]);
assert.deepEqual([...packed.positions], [0, 0, 0, 1, 0, 0, 0, 1, 1, 10, 0, 0, 8, 0, 0, 10, 3, 0.5]);
assert.deepEqual([...packed.uv], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
assert.equal(packed.normals[10], Math.fround(-1 / Math.sqrt(37)));
assert.equal(packed.normals[11], Math.fround(6 / Math.sqrt(37)));
const collapsed = fixture();
collapsed.matrix[12] = 1e9; // Float32 rounds adjacent transformed positions to the same point.
collapsed.normals.fill(0);
assert.deepEqual(compare([collapsed]), compare([]));

// Verify position, winding and normals independently against Three's inverse-transpose.
for (let k = 1; k <= 48; k++) {
  const source = fixture();
  source.matrix.set(new T.Matrix4().makeRotationFromEuler(new T.Euler(k, k * 0.3, k * 0.11))
    .multiply(new T.Matrix4().makeShear(0, -0.07, 0.2, -0.31, 0, 0.5))
    .scale(new T.Vector3(k % 2 ? -1 : 1, k * 0.2, 1 / k)).setPosition(k / 10, 0, 1).elements);
  const mesh = compare([source]);
  const matrix = new T.Matrix4().fromArray(source.matrix);
  const normal = new T.Vector3(0, -1, 1).applyNormalMatrix(new T.Matrix3().getNormalMatrix(matrix));
  const actual = new T.Vector3().fromArray(mesh.normals);
  assert.ok(actual.distanceTo(normal) < 1e-6);
  assert.ok(new T.Vector3().fromArray(mesh.positions, 3).distanceTo(new T.Vector3(1, 0, 0).applyMatrix4(matrix)) < 1e-6);
  const [a, b, c] = Array.from(mesh.indices, (i) => new T.Vector3().fromArray(mesh.positions, i * 3));
  assert.ok(b.sub(a).cross(c.sub(a)).normalize().dot(normal) > 0.99999);
}

function reject(mutate: (mesh: SourceMesh) => void, message: RegExp) {
  const bad = fixture();
  mutate(bad);
  for (const kernel of [ts, wasm]) assert.throws(() => kernel.merge([fixture(), bad]), message);
}

reject(m => { m.uv = m.uv.subarray(2); }, /Source 1: expected packed/);
reject(m => { m.indices = m.indices.subarray(1); }, /Source 1: expected packed/);
reject(m => { m.indices[1] = 5; }, /Source 1: index out of range/);
reject(m => { m.normals.fill(0); }, /Source 1: zero normal/);
reject(m => { m.matrix[0] = 0; }, /Source 1: singular/);
reject(m => { m.matrix[3] = 0.1; }, /Source 1: singular/);
reject(m => { m.matrix[0] = 3e38; }, /Source 1: non-finite/); // finite inputs, Float32 overflow
for (const key of ['matrix', 'positions', 'normals', 'uv'] as const) {
  reject(m => { m[key][0] = NaN; }, /Source 1: non-finite/);
}

// Exercise 32-bit indices, buffer growth, UV seams, cross-source offsets and reuse after failure.
const box = new T.BoxGeometry(1, 1, 1, 4, 4, 4);
const shape = {
  positions: new Float32Array(box.attributes.position.array),
  normals: new Float32Array(box.attributes.normal.array),
  uv: new Float32Array(box.attributes.uv.array),
  indices: new Uint32Array(box.index!.array),
};
const many = Array.from({ length: 768 }, (_, k) => ({
  ...shape, matrix: new Float32Array(new T.Matrix4().makeRotationY(k / 10).setPosition(k, k % 8, 1).elements),
}));
const large = compare(many);
assert.equal(large.positions.length, shape.positions.length * many.length);
assert.equal(large.indices.length, shape.indices.length * many.length);
assert.ok(large.indices.at(-1)! > 65_535);
assert.deepEqual(packed, compare(sources)); // prior result survives growth and shrinking
for (const kernel of [ts, wasm]) {
  assert.throws(() => kernel.merge(Array(65_537).fill(fixture())), /source count/);
  assert.throws(() => kernel.merge(Array(14_000).fill(many[0])), /batch size/);
}
console.log(`Scene kernel OK · ${bytes.length} bytes WASM · TS/WASM exact match · ${large.positions.length / 3} vertices · ${large.indices.length / 3} triangles`);

if (process.argv.includes('--bench')) {
  const { mergeVehicleParts } = await import('../src/three/props/vehicle-merge');
  const { compileParts } = await import('../src/generator/compile');
  // The original vehicle path consumes its inputs. Rebuild the same scene outside each timed region.
  function scene() {
    const root = new T.Group(), part = new T.Group(), material = new T.MeshStandardMaterial();
    root.add(part);
    part.userData.component = true;
    for (const { matrix } of many) {
      const mesh = new T.Mesh(box, material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(matrix);
      part.add(mesh);
    }
    return root;
  }
  const reference = scene();
  mergeVehicleParts(reference);
  assert.equal(reference.children[0].children.length, 1);
  const geometry = (reference.children[0].children[0] as T.Mesh).geometry;
  assert.deepEqual(large.positions, geometry.attributes.position.array);
  assert.deepEqual(large.indices, geometry.index!.array);
  assert.deepEqual(large.uv, geometry.attributes.uv.array);
  assert.ok(large.normals.every((n, i) => Math.abs(n - geometry.attributes.normal.array[i]) < 1e-6));
  const cases: { name: string; build: (root: T.Group) => void; times: number[] }[] = [
    { name: 'mergeVehicleParts', build: mergeVehicleParts, times: [] },
  ];
  for (const kernel of [ts, wasm]) {
    assert.deepEqual(compileParts(scene(), kernel).parts[0].draws, [{ material: 0, ...large }]);
    cases.push({ name: `compileParts (${kernel.backend})`, build: root => compileParts(root, kernel), times: [] });
  }
  // Rotate the starting backend to distribute GC and changes in machine load.
  for (let round = 0; round < 14; round++) for (let j = 0; j < cases.length; j++) {
    const run = cases[(round + j) % cases.length];
    const root = scene();
    const start = performance.now();
    run.build(root);
    run.times.push(performance.now() - start);
  }
  for (const { name, times } of cases) {
    const median = times.slice(3).sort((a, b) => a - b)[5];
    console.log(`${name} median over 11 warm merges: ${median.toFixed(2)} ms`);
  }
}
