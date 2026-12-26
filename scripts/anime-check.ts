/** npm run test:anime. A real recipe through the builder, core, pose controls and GLB writer. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { characterSettings, readCharacterSettings } from '../src/app/character-file';
import { decodeCharacter, encodeCharacter } from '../src/app/share';
import { faceShapeNames } from '../src/core/face';
import { buildHuman, type Character } from '../src/core/human';
import { morphedPositions, triangleCount, type MeshData } from '../src/core/mesh';
import { animeControls, animeHair, animeSliders } from '../src/core/looks/anime/options';
import { newFace, sanitizeParams } from '../src/core/params';
import { exportGLB } from '../src/export/glb';
import { nodeLibrary } from './node-assets';

const lib = await nodeLibrary();
const recipe = readFileSync(new URL('../examples/anime/aster.params.json', import.meta.url), 'utf8');
const p = readCharacterSettings(recipe, lib.catalog);
assert.equal(p.headStyle, 'anime');
assert.equal(sanitizeParams({ headStyle: 'other' }).headStyle, undefined);
assert.throws(() => readCharacterSettings('{"headStyle":"other"}', lib.catalog));
// No new defaults in legacy recipes. Files fail loudly on typos, links discard unsupported choices.
for (const { key, values } of animeControls) {
  assert.equal(p[key], undefined);
  assert.equal(sanitizeParams({ [key]: 'other' })[key], undefined);
  assert.throws(() => readCharacterSettings(JSON.stringify({ [key]: 'other' }), lib.catalog));
  for (const value of values) {
    const recipe = { ...p, [key]: value };
    assert.equal(readCharacterSettings(characterSettings(recipe), lib.catalog)[key], value);
    assert.equal(decodeCharacter(encodeCharacter(recipe), 'high')?.[key], value);
    assert.equal(newFace(recipe, 54, lib.catalog)[key], value);
  }
}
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
    // Check just the eye patch. The brow strip begins at y = 786 in the soft atlas.
    for (const i of vertices(m, 'Camellia face')) {
      const v = 1 - m.uvs[2 * i + 1];
      if (v < 0.5 || v >= 779 / 1024 || m.uvs[2 * i] > 0.5) continue;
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
// Sampling changes hair alone. Keep the face, rig, expression targets and all other triangle counts intact.
const hairCount = (m: MeshData) => m.groups.find((g) => m.materials[g.material].name === 'Camellia hair')!.indices.length / 3;
const hairBottom = (m: MeshData) => Math.min(...[...vertices(m, 'Camellia hair')].map((i) => m.positions[3 * i + 1]));
for (const cut of animeHair) {
  const params = {
    ...p,
    animeHair: cut,
    animeFace: cut === 'bob' ? 'classic' : 'soft',
    animeHairDetail: 'auto',
    animeOrnaments: cut === 'bob',
    expression: cut === 'bob' ? p.expression : 'happy',
  } as const;
  const regular = await buildHuman(lib, params);
  const light = await buildHuman(lib, { ...params, animeHairDetail: 'light' });
  if (cut === 'bob') assert.deepEqual(regular.mesh, ch.mesh, 'explicit defaults preserve the original mesh');
  assert.deepEqual(regular.rig?.bones, light.rig?.bones);
  assert.deepEqual(facePositions(regular.mesh), facePositions(light.mesh));
  assert.ok(hairCount(light.mesh) < 0.7 * hairCount(regular.mesh), 'light reduces the hair group by at least 30%');
  assert.equal(triangleCount(light.mesh) - hairCount(light.mesh), triangleCount(regular.mesh) - hairCount(regular.mesh));
  for (const variant of [regular, light]) {
    checkHead(variant);
    checkBlinks(variant.mesh);
    const { names, deltas } = variant.mesh.morphs!;
    assert.deepEqual(names, faceShapeNames(true));
    if (params.animeFace === 'soft') {
      const brow = [...vertices(variant.mesh, 'Camellia face')].filter((i) => {
        const v = 1 - variant.mesh.uvs[2 * i + 1];
        return v >= 779 / 1024 && v < 832 / 1024 && variant.mesh.uvs[2 * i] <= 0.5;
      });
      const lift = deltas[names.indexOf('browInnerUp')];
      assert.ok(brow.some((i) => lift[3 * i + 1] > 0.005), 'the painted brows follow the expression');
      for (const name of ['eyeBlinkLeft', 'eyeBlinkRight']) {
        const blink = deltas[names.indexOf(name)];
        assert.ok(brow.every((i) => !blink[3 * i + 1]), 'blinking leaves the brows in place');
      }
    }
    for (const i of vertices(variant.mesh, 'Camellia hair')) {
      assert.ok(deltas.every((d) => !d[3 * i] && !d[3 * i + 1] && !d[3 * i + 2]), 'expressions leave the hair stationary');
    }
    if (cut === 'crop') assert.ok(hairBottom(variant.mesh) > hairBottom(ch.mesh) + 0.045, 'crop clears the nape');
  }
}

// A sloping front rim can dip below the neck joint. Cut through the middle
// of the extension and require a continuous ring, including behind the chin.
const cropped = await buildHuman(lib, {
  ...plain, animeHair: 'crop', animeHairDetail: 'light', gender: 1, age: 0.57, muscle: 0.51, weight: 0.48, height: 0.44,
  proportions: 0.74, african: 0.3, asian: 0.47, caucasian: 0.23, top: 'camp_shirt', bottom: 'cargo_pants', shoes: 'sneakers',
  accessories: [], garmentStyles: {},
});
const neckY = (name: string) => cropped.rig!.bones.find((b) => b.name === name)!.head[1];
const middle = (neckY('Neck') + neckY('Head')) / 2;
const skin = cropped.mesh.groups.find((g) => cropped.mesh.materials[g.material].name === 'Skin')!;
const crossings = new Map<number, number>();
for (let i = 0; i < skin.indices.length; i += 3) {
  for (let j = 0; j < 3; j++) {
    const a = skin.indices[i + j], b = skin.indices[i + (j + 1) % 3];
    const p = cropped.mesh.positions;
    if ((p[3 * a + 1] > middle) === (p[3 * b + 1] > middle)) continue;
    const edge = Math.min(a, b) * p.length + Math.max(a, b);
    crossings.set(edge, (crossings.get(edge) ?? 0) + 1);
  }
}
assert.ok(crossings.size > 8 && [...crossings.values()].every((count) => count === 2), 'no open neck seam under the jaw');

const { headStyle: _, ...legacy } = p;
const old = await buildHuman(lib, legacy);
const human = await buildHuman(lib, { ...p, headStyle: 'human' });
const hidden = await buildHuman(lib, { ...p, headStyle: 'human', animeHair: 'crop', animeHairDetail: 'light', animeFace: 'soft' });
assert.deepEqual(hidden.mesh, human.mesh, 'anime controls are dormant on a human head');
assert.deepEqual(old.mesh, human.mesh);
assert.ok(!old.mesh.materials.some((m) => m.unlit));
assert.equal(ch.rig?.bones.length, old.rig?.bones.length);
console.log('Anime cuts, light sampling, independent blinks, speech shapes, GLB, three rigs, settings and legacy defaults passed.');
