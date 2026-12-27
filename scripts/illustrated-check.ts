/** Run with node --import tsx scripts/illustrated-check.ts after setup-assets. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readCharacterSettings, characterSettings } from '../src/app/character-file';
import { decodeCharacter, encodeCharacter } from '../src/app/share';
import { buildHuman } from '../src/core/human';
import { sanitizeParams } from '../src/core/params';
import { nodeLibrary } from './node-assets';

const lib = await nodeLibrary();
const first = readCharacterSettings(readFileSync('examples/anime/aster.params.json', 'utf8'), lib.catalog);
const styled = { ...first, animeProportions: 1 };
for (const value of [0, 0.63, 1]) {
  const p = { ...styled, animeProportions: value };
  assert.equal(readCharacterSettings(characterSettings(p), lib.catalog).animeProportions, value);
  assert.equal(decodeCharacter(encodeCharacter(p), 'medium')!.animeProportions, value);
}
for (const bad of ['wrong', true, -1, 2]) {
  assert.throws(() => readCharacterSettings(JSON.stringify({ animeProportions: bad }), lib.catalog));
}
assert.equal(sanitizeParams({animeProportions: Number.NaN}).animeProportions, 0);
assert.equal(sanitizeParams({animeProportions: 20}).animeProportions, 1);
assert.equal(sanitizeParams({}).animeProportions, undefined);
for (const headStyle of ['human', 'anime'] as const) {
  const neutral = await buildHuman(lib, { ...first, headStyle });
  const zero = await buildHuman(lib, { ...first, headStyle, animeProportions: headStyle === 'human' ? 1 : 0 });
  assert.deepEqual(neutral.mesh.positions, zero.mesh.positions);
  assert.deepEqual(neutral.rig, zero.rig);
  if (headStyle === 'human') continue;
  const fashion = await buildHuman(lib, styled);
  const knee = (ch: typeof fashion) => ch.rig!.bones.find((b) => b.name === 'LeftLeg')!.head[1];
  assert.ok(knee(fashion) > knee(neutral) + 0.07);
  assert.equal(fashion.height, neutral.height);
  assert.deepEqual(fashion.mesh.morphs?.names, neutral.mesh.morphs?.names);
  assert.equal(fashion.mesh.positions.length, neutral.mesh.positions.length);
  assert.ok(fashion.mesh.positions.every(Number.isFinite));
  for (const g of fashion.mesh.groups) {
    if (!fashion.mesh.materials[g.material].name.startsWith('Camellia ')) continue;
    for (const v of g.indices) for (let d = 0; d < 3; d++)
      assert.equal(fashion.mesh.positions[3 * v + d], neutral.mesh.positions[3 * v + d]);
  }
}
for (const rig of ['full', 'game_lite', 'none'] as const) {
  const ch = await buildHuman(lib, { ...styled, rig, restPose: 'T', gender: 0.3, weight: 0.44, detail: 'low' });
  assert.ok(ch.mesh.positions.every(Number.isFinite) && ch.mesh.normals.every(Number.isFinite));
  assert.equal(ch.rig?.type, rig === 'none' ? undefined : rig);
  assert.equal(ch.mesh.morphs?.names.length, 34);
}
console.log('Illustrated cage, stock setting, head, joints, T pose, poses without rig, character files and links OK.');
