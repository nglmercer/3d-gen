import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as T from 'three';
import { modelCost, readGlb } from '../src/core/glb';
import { checkSetFile } from '../src/studio/set-check';
import { buildSet } from '../src/studio/set-files';
import { loadPropModel } from '../src/three/props/prop-loader';
import { createKernel, exportScene, generateScene, metrics, parseRecipe, sceneId, STAGE_LIMIT, type RecipeInput } from '../src/generator';

const validator = createRequire(import.meta.url)('gltf-validator');
const ts = await createKernel(), wasmFile = new URL('../public/scene-kernel.wasm', import.meta.url);
const wasm = existsSync(wasmFile) ? await createKernel(readFileSync(wasmFile)) : undefined;
for (const bad of [null, [], {}, { kind: 'villa', seed: -1 }, { kind: 'villa', seed: 2**32 },
  { kind: 'villa', bays: 1 }, { kind: 'villa', bays: 3.5 }, { kind: 'villa', cutaway: 'false' },
  { kind: 'coupe', wheelbase: NaN }, { kind: 'coupe', wheelbase: 2.9 }, { kind: 'coupe', bays: 3 },
  { kind: 'coupe', paint: '#fed' }, { kind: 'coupe', version: 2 }, { kind: 'villa', detail: 'ultra' }])
  assert.throws(() => parseRecipe(bad));

const recipes: RecipeInput[] = [
  { kind: 'villa' }, { kind: 'villa', detail: 'draft' }, { kind: 'villa', bays: 2, seed: 0, cutaway: true },
  { kind: 'villa', seed: 0xffffffff, bays: 5 }, { kind: 'coupe' }, { kind: 'coupe', detail: 'draft' },
  { kind: 'coupe', wheelbase: 2.45, seed: 0, paint: '#000000' },
  { kind: 'coupe', wheelbase: 2.85, seed: 0xffffffff, paint: '#FFFFFF' },
];
const counts: number[] = [];
for (const input of recipes) {
  const scene = generateScene(input, ts), { recipe } = scene;
  const data = exportScene(scene);
  assert.ok(data.byteLength <= STAGE_LIMIT, `${sceneId(recipe)} exceeds 8 MiB`);
  const stats = metrics(scene), glb = readGlb(data.buffer)!;
  assert.deepEqual(glb.json.extras?.ara_recipe, recipe);
  assert.equal(sceneId(recipe), scene.manifest.id);
  const cost = modelCost(glb);
  counts.push(cost.triangles);
  assert.equal(cost.triangles, stats.triangles);
  assert.equal(cost.meshes, stats.meshes);
  assert.ok(cost.triangles > 1000 && cost.meshes < 400);
  assert.equal(!!glb.json.images?.length, recipe.detail === 'fine');
  assert.ok(glb.json.images?.every(image => image.bufferView !== undefined) ?? true);
  for (const part of scene.parts) for (const draw of part.draws) {
    const { positions, normals, uv, indices } = draw;
    assert.equal(positions.length, normals.length);
    assert.equal(uv.length * 3, positions.length * 2);
    assert.equal(indices.length % 3, 0);
    assert.ok(indices.length);
    const used = new Uint8Array(positions.length / 3);
    for (const index of indices) {
      assert.ok(index < used.length);
      used[index] = 1;
    }
    assert.ok(!used.includes(0));
    for (let i = 0; i < normals.length; i += 3)
      assert.ok(Math.abs(Math.hypot(normals[i], normals[i+1], normals[i+2]) - 1) < 1e-5);
  }
  const { issues } = await validator.validateBytes(data, { maxIssues: 2000 });
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.filter((m: { severity: number }) => m.severity < 2).slice(0, 5)));
  const again = exportScene(generateScene(parseRecipe(glb.json.extras?.ara_recipe), wasm ?? ts));
  assert.ok(Buffer.from(data).equals(again), 'different GLB on regeneration');
  if (recipe.kind === 'villa') {
    const { map } = await checkSetFile(data.buffer);
    const set = await buildSet(data.buffer, { textures: false });
    assert.ok(!set.baked && map.obstacles.length && map.seats.length && map.starts.length && map.routes.length);
    set.group.updateMatrixWorld(true);
    // Verify the exported surfaces independently of the seat metadata and navigation grid.
    const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
    function height(x: number, z: number, y: number) {
      ray.ray.origin.set(x, y, z);
      return ray.intersectObject(set.group)[0]?.point.y ?? NaN;
    }
    assert.equal(set.seats.length, 11);
    for (const seat of set.seats) assert.ok(Math.abs(height(seat.x, seat.z, 1.72) - seat.y) < .002, 'seat mismatch');
    for (const x of [-.69, 0, .69]) for (let z = -2.11; z < 3.43; z += .22)
      assert.ok(Math.abs(height(x, z, 2.08)) < .01, 'obstructed centre aisle');
    set.group.traverse(o => { if (o instanceof T.Mesh) assert.equal(o.layers.mask, 1); });
  } else {
    const { template, seats, paint } = await loadPropModel(data.buffer, { textures: false });
    assert.equal(paint, recipe.paint);
    assert.ok(seats.passenger && seats.driver.x > 0 && seats.passenger.x < 0);
    const wheels = template.children.filter(o => o.userData.ara_role === 'wheel');
    assert.equal(wheels.length, 4);
    const z = wheels.map(w => w.position.z);
    assert.ok(Math.abs(Math.max(...z) - Math.min(...z) - recipe.wheelbase) < 1e-5);
    for (const role of ['door', 'steering', 'seat_driver', 'seat_passenger'])
      assert.ok(template.children.some(o => o.userData.ara_role === role), role);
  }
  console.log(sceneId(recipe), stats.triangles, 'triangles,', stats.meshes, 'draws,', data.length, 'bytes');
}
assert.ok(counts[0] > counts[1] && counts[4] > counts[5]);
console.log('Recipes, Stage budget, Khronos, Ara loaders and', wasm ? 'TS/WASM byte parity' : 'TS repeatability', 'passed');
