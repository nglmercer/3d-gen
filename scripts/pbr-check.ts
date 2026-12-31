/** Regenerate the review pair, test the mesh and GLB contract, and record reproducible delivery metrics. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PlaneGeometry } from 'three';
import { imageBytes, readGlb } from '../src/core/glb';
import { checkDetail } from '../src/core/props/detail-cost';
import { SurfaceBuilder } from '../src/three/surface-builder';
import { generateDetail as generate, samples } from '../src/generator/details';

const validator = createRequire(import.meta.url)('gltf-validator');
const out = 'out/pbr';
mkdirSync(out, { recursive: true });
// Two adjacent 50 cm panels must share the same UV phase across the boundary at x=.5 m.
const panels = new SurfaceBuilder(42);
for (const x of [.25, .75]) panels.mesh(new PlaneGeometry(.5, .9).translate(x, .45, 0), 'brick');
const { mesh: wall } = panels.build();
assert.equal(wall.groups.length, 1);
for (let i = 0; i < wall.positions.length / 3; i++) {
  assert.ok(Math.abs(wall.uvs[i * 2] - wall.positions[i * 3]) < 1e-6);
  assert.ok(Math.abs(wall.uvs[i * 2 + 1] - wall.positions[i * 3 + 1] / .9) < 1e-6);
}
assert.throws(() => new SurfaceBuilder(-1), /seed/);
assert.throws(() => panels.mesh(new PlaneGeometry().deleteAttribute('uv'), 'brick', 'keep'), /Missing UVs/);
assert.throws(() => panels.box([1, 1, 0], [0, 0, 0], 'brick'), /dimensions/);
assert.throws(() => checkDetail(new ArrayBuffer(0), samples.wheel.budget), /Expected a GLB/);
const results = [];
for (const id of ['entrance', 'wheel'] as const) {
  const { budget, build, height } = samples[id];
  const model = new SurfaceBuilder(714);
  build(model);
  const { mesh, tangents } = model.build();
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    const [nx, ny, nz] = mesh.normals.subarray(i * 3, i * 3 + 3);
    const [tx, ty, tz, w] = tangents.subarray(i * 4, i * 4 + 4);
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < .0001);
    assert.ok(Math.abs(Math.hypot(tx, ty, tz) - 1) < .0001 && Math.abs(w) === 1);
    assert.ok(Math.abs(nx * tx + ny * ty + nz * tz) < .0001);
  }
  const ys = mesh.positions.filter((_, i) => i % 3 === 1);
  assert.ok(Math.abs(Math.min(...ys)) < 1e-5 && Math.abs(Math.max(...ys) - height) < 1e-5);
  for (const group of mesh.groups) {
    const uv = mesh.uvs;
    for (let i = 0; i < group.indices.length; i += 3) {
      const a = group.indices[i] * 2, b = group.indices[i + 1] * 2, c = group.indices[i + 2] * 2;
      const area = (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1]);
      assert.ok(Math.abs(area) > 1e-12, id + ' degenerate UV');
    }
  }
  const bytes = generate(id), buffer = bytes.slice().buffer;
  assert.ok(Buffer.from(bytes).equals(generate(id)), 'GLB must be byte deterministic');
  const glb = readGlb(buffer)!, variant = readGlb(generate(id, 715).slice().buffer)!;
  assert.notDeepEqual(imageBytes(glb, 0)?.bytes, imageBytes(variant, 0)?.bytes, 'Expected new texture for a new seed');
  const cost = checkDetail(buffer, budget);
  assert.equal(cost.draws, mesh.materials.length);
  assert.equal(cost.images, mesh.materials.filter(m => m.map).length * 3);
  for (const key of ['bytes', 'pixels', 'triangles', 'draws'] as const) {
    assert.throws(() => checkDetail(buffer, { ...budget, [key]: cost[key] - 1 }), new RegExp(key));
  }
  const { issues } = await validator.validateBytes(bytes);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages));
  const metadata = (glb.json as { asset: { extras: Record<string, unknown> } }).asset.extras;
  assert.equal(metadata.license, 'CC0-1.0');
  assert.equal(metadata.generatorLicense, 'MIT');
  results.push({ id, metadata, cost, budget, sha256: createHash('sha256').update(bytes).digest('hex'), issues });
  writeFileSync(out + '/' + id + '.glb', bytes);
  console.log(id, cost, 'validated');
}
writeFileSync(out + '/report.json', JSON.stringify({ validator: validator.version(), results }, null, 2) + '\n');
