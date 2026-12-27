/** node --import tsx scripts/sleeves-check.ts — independent of the optional example pack. */
import assert from 'node:assert/strict';
import { QI, qaxis, qmul, qrot, type Q } from '../src/core/anim/quat';
import { bindSleeves, SLEEVE } from '../src/core/garments/sleeves';
import { encodePack } from '../src/core/pack';
import { readGarmentMesh } from '../src/core/packs/format';
import { addJointBlend, driveJointBlends, type JointBlend } from '../src/core/rig/blends';
import type { BoneDef } from '../src/core/rig/skeletons';

const names = ['Spine2', 'RightShoulder', 'RightArm', 'RightForeArm', 'LeftShoulder', 'LeftArm', 'LeftForeArm'];
const defs: BoneDef[] = names.map((name, i) => ({
  name, parent: !i ? null : name.endsWith('Shoulder') ? names[0] : names[i - 1], head: name, mh: [],
}));
const blends: JointBlend[] = [];
const rows = [0, SLEEVE.bodice, SLEEVE.cape, SLEEVE.crown, SLEEVE.arm, 105, SLEEVE.elbow, 205, SLEEVE.cuff];
const marks = new Uint8Array([...rows, ...rows]);
const positions = Float32Array.from([-1, 1].flatMap(side => rows.flatMap(() => [side, 1, 0])));
const skin = { j: new Uint16Array(4 * marks.length), w: new Float32Array(4 * marks.length) };
for (let i = 0; i < marks.length; i++) skin.w[4 * i] = 1;
const bind = (tags: Uint8Array) => bindSleeves(positions, skin, tags, 'game', defs, blends,
  name => [name.startsWith('Right') ? -1 : 1, 1, 0]);
bind(new Uint8Array(marks.length));
assert.equal(blends.length, 0, 'No helper for an unmarked garment');
bind(marks);
bind(marks);
assert.equal(blends.length, 4, 'Sewn layers can reuse the same drivers');
for (const [i, mark] of marks.entries()) {
  const side = i < rows.length ? 'Right' : 'Left';
  const weights = skin.w.slice(4*i, 4*i + 4);
  assert.ok(weights.every(w => w >= 0 && w <= 1));
  assert.ok(Math.abs(weights.reduce((a,b) => a+b, 0) - 1) < 1e-6);
  for (const [slot, weight] of weights.entries()) {
    if (!weight) assert.equal(skin.j[4*i + slot], 0, 'Unused channels must point to joint zero');
  }
  const bone = skin.j[4*i + weights.indexOf(1)];
  if (!mark) assert.equal(bone, 0);
  if (mark === SLEEVE.cuff) assert.equal(names[bone], side + 'ForeArm');
  if (mark === SLEEVE.elbow) assert.equal(blends[bone - defs.length].name, side + 'Sleeve');
  if (mark === SLEEVE.cape) assert.equal(blends[bone - defs.length].name, side + 'Mantle');
}
assert.throws(() => addJointBlend(blends, defs, 'RightSleeve', 3, 1), /Conflicting/);
const rest: Q[] = Array.from({ length: defs.length + blends.length }, () => QI);
const trial = [...rest];
for (const { bone, source } of blends) {
  // A helper may have a different local bind rotation after a change to T-pose.
  rest[bone] = qaxis([0, 0, 1], 12);
  trial[source] = qaxis([0, 1, 0], 90);
}
driveJointBlends(blends, rest, trial);
for (const { bone, swingOnly } of blends) {
  const expected = qmul(qaxis([0, 1, 0], swingOnly ? 0 : 45), rest[bone]);
  const x = qrot(expected, [1, 0, 0]);
  assert.ok(qrot(trial[bone], [1, 0, 0]).every((v, k) => Math.abs(v - x[k]) < 1e-6));
}

const mesh = (sleeves: Uint8Array | Uint16Array) => Buffer.from(encodePack(
  { vertexCount: 3, kind: 'outfit', sewn: true, scale: [null, null, null] }, {
    sleeves, offsets: new Float32Array(9), weights: new Float32Array(9), refs: new Uint32Array(9),
    faceSizes: Uint8Array.of(3), faceVerts: Uint32Array.of(0, 1, 2), faceUVs: new Uint32Array(3), uvs: new Float32Array(2),
  })).toString('base64');
assert.throws(() => readGarmentMesh(mesh(new Uint8Array(2))), /sleeves/);
assert.throws(() => readGarmentMesh(mesh(new Uint16Array(3))), /sleeves/);
assert.deepEqual(readGarmentMesh(mesh(marks.slice(0, 3))).arrays.sleeves, marks.slice(0, 3));
console.log('Sleeve masks, weights, pivots and rotations passed.');
