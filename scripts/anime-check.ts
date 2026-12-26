/** npm run test:anime. A real recipe through the builder, core, pose controls and GLB writer. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { characterSettings, readCharacterSettings } from '../src/app/character-file';
import { decodeCharacter, encodeCharacter } from '../src/app/share';
import { faceShapeNames } from '../src/core/face';
import { buildHuman, type Character } from '../src/core/human';
import { morphedPositions, triangleCount, type MeshData } from '../src/core/mesh';
import { animeSliders } from '../src/core/looks/anime/options';
import { newFace, sanitizeParams } from '../src/core/params';
import { exportGLB } from '../src/export/glb';
import { nodeLibrary } from './node-assets';

const lib = await nodeLibrary();
const recipe = readFileSync(new URL('../examples/anime/aster.params.json', import.meta.url), 'utf8');
const p = readCharacterSettings(recipe, lib.catalog);
assert.equal(p.headStyle, 'anime');
assert.equal(sanitizeParams({ headStyle: 'other' }).headStyle, undefined);
assert.throws(() => readCharacterSettings('{"headStyle":"other"}', lib.catalog));
const plain = { ...p, animeOrnaments: false };
assert.equal(readCharacterSettings(characterSettings(plain), lib.catalog).animeOrnaments, false);
assert.equal(decodeCharacter(encodeCharacter(plain), 'low')?.headStyle, 'anime');
assert.equal(decodeCharacter(encodeCharacter(plain), 'low')?.animeOrnaments, false);

const vertices = (m: MeshData, name: string) => {
  const g = m.groups.find((g) => m.materials[g.material].name === name);
  assert.ok(g, name);
  return new Set(g.indices);
};
function checkHead(ch: Character) {
  const m = ch.mesh;
  assert.ok(ch.height > 1 && ch.height < 2.5);
  assert.ok(m.positions.every(Number.isFinite) && m.normals.every(Number.isFinite));
  assert.equal(m.materials.filter((m) => m.unlit).length, 3);
  const head = ch.rig?.bones.findIndex((b) => b.name === 'Head' || b.name === 'head');
  if (ch.rig) assert.ok(head !== undefined && head >= 0);
  for (const group of ['Camellia face', 'Camellia hair'])
    for (const i of vertices(m, group)) {
      if (ch.rig) {
        assert.equal(m.joints![4 * i], head);
        assert.equal(m.weights![4 * i], 1);
      }
      for (const x of m.uvs.subarray(i * 2, i * 2 + 2)) assert.ok(x >= 0 && x <= 1);
    }
}

function checkBlinks(m: MeshData) {
  const { names, deltas } = m.morphs!;
  for (const [i, name] of names.entries())
    assert.ok(
      deltas[i].some((x) => Math.abs(x) > 0.00005),
      name
    );
  for (const [side, sign] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    const d = deltas[names.indexOf('eyeBlink' + side)];
    const columns = new Map<number, number[]>();
    // The aperture is the part of the face painted from the eye patch of the atlas.
    for (const i of vertices(m, 'Camellia face')) {
      const v = 1 - m.uvs[2 * i + 1];
      if (v < 0.5 || v > 0.81 || m.uvs[2 * i] > 0.5) continue;
      const x = m.positions[3 * i];
      if (x * sign < 0) {
        assert.equal(Math.abs(d[i * 3 + 1]), 0, 'a wink leaves the other eye open');
        continue;
      }
      const closedX = Math.round((x + d[3 * i]) * 1e5);
      const values = columns.get(closedX) ?? [];
      values.push(m.positions[3 * i + 1] + d[3 * i + 1]);
      columns.set(closedX, values);
    }
    assert.ok(columns.size >= 16);
    for (const c of columns.values()) assert.ok(c.length > 1 && Math.max(...c) - Math.min(...c) < 1e-6, 'closed lids meet');
  }
}

const ch = await buildHuman(lib, p);
checkHead(ch);
assert.deepEqual(ch.face?.names, faceShapeNames(true));
checkBlinks(ch.mesh);
const varied = newFace(p, 54, lib.catalog);
for (const id of Object.keys(animeSliders)) assert.ok(id in varied.modifiers, id);
const variation = await buildHuman(lib, varied);
checkHead(variation);
checkBlinks(variation.mesh);
assert.equal(variation.params.headStyle, 'anime');
// New face can change the body cut under the clothes. Compare the head on its own.
const facePositions = (m: MeshData) => [...vertices(m, 'Camellia face')].map((i) => m.positions[3 * i]);
const variedFace = facePositions(variation.mesh),
  baseFace = facePositions(ch.mesh);
assert.equal(variedFace.length, baseFace.length);
assert.ok(
  variedFace.some((x, i) => Math.abs(x - baseFace[i]) > 0.001),
  'the face changes'
);
const map = ch.mesh.materials.find((m) => m.unlit)!.map!;
const atlas = await lib.texture(map);
const glb = exportGLB(ch.mesh, p.name, new Map([[map, atlas]]), ch.rig);
const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true))));
assert.deepEqual(json.extensionsUsed, ['KHR_materials_unlit']);
assert.equal(json.images.length, 1);
assert.deepEqual(json.meshes[0].extras.targetNames, ch.face?.names);
assert.ok(json.skins[0].joints.length > 20);
for (const mat of json.materials.filter((m: { extensions?: object }) => m.extensions)) {
  assert.deepEqual(mat.extensions, { KHR_materials_unlit: {} });
  assert.equal(mat.pbrMetallicRoughness.baseColorTexture.index, 0);
}

const baked = await buildHuman(lib, { ...plain, rig: 'none', faceShapes: false });
checkHead(baked);
assert.ok(!baked.rig && !baked.mesh.morphs && !baked.mesh.joints);
assert.ok(triangleCount(baked.mesh) < triangleCount(ch.mesh), 'removing the ornament removes geometry');
const neutral = morphedPositions(ch.mesh);
for (const i of vertices(baked.mesh, 'Camellia face')) {
  for (let j = i * 3; j < i * 3 + 3; j++) assert.ok(Math.abs(neutral[j] - baked.mesh.positions[j]) < 1e-6);
}

for (const rig of ['full', 'game_lite'] as const) {
  const variant = await buildHuman(lib, {
    ...plain,
    rig,
    gender: 1,
    eyes: 'green',
    hairColor: '#3a2c61',
    restPose: 'T',
    detail: rig === 'full' ? 'high' : 'low',
    speechShapes: false,
    hat: 'baseball_cap',
    accessories: ['aviators'],
  });
  checkHead(variant);
  assert.deepEqual(variant.face?.names, faceShapeNames(false));
  assert.ok(!variant.mesh.materials.some((m) => /aviator|baseball cap/i.test(m.name)));
  assert.notDeepEqual(await lib.texture(variant.mesh.materials.find((m) => m.unlit)!.map!), atlas);
}
const { headStyle: _, ...legacy } = p;
const old = await buildHuman(lib, legacy);
const human = await buildHuman(lib, { ...p, headStyle: 'human' });
assert.deepEqual(old.mesh, human.mesh);
assert.ok(!old.mesh.materials.some((m) => m.unlit));
assert.equal(ch.rig?.bones.length, old.rig?.bones.length);
console.log('Anime head, independent blinks, speech shapes, GLB, three rigs, settings and legacy defaults passed.');
