/** Soporte sin historial para inercia.py. Recibe las poses de muslos ya horneadas en el GLB. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HemMotion } from '../../../src/core/anim/hem-motion';
import type { Clip } from '../../../src/core/anim/clips/types';
import { qmul, qrot, type Q } from '../../../src/core/anim/quat';
import { HEM_RIBS, type HemRig } from '../../../src/core/garments/hem-rig';
import type { RigBone } from '../../../src/core/rig/rig';
import type { Vec3 } from '../../../src/core/math';

type Joint = { name: string; parent: number; rotation: Q; translation: Vec3 };
const { joints, frames }: { joints: Joint[]; frames: [Q, Q][] } = JSON.parse(readFileSync(0, 'utf8'));
const rest: Q[] = [], bones: RigBone[] = [];
for (const { name, parent, rotation, translation } of joints) {
  const q = parent < 0 ? rotation : qmul(rest[parent], rotation);
  const head = parent < 0 ? translation : qrot(rest[parent], translation).map((v, i) => v + bones[parent].head[i]) as Vec3;
  const x = qrot(q, [1, 0, 0]), y = qrot(q, [0, 1, 0]), z = qrot(q, [0, 0, 1]);
  rest.push(q);
  bones.push({ name, parent, head, rot: [...x, ...y, ...z], tail: head.map((v, i) => v + y[i]) as Vec3 });
}
function index(name: string) {
  const i = bones.findIndex(b => b.name === name);
  assert(i >= 0, name);
  return i;
}
const first = index('Hem01'), pelvis = index('Hips');
const thighs: HemRig['thighs'] = [index('LeftUpLeg'), index('RightUpLeg')];
assert.equal(bones[index('LeftLeg')].parent, thighs[0]);
assert.equal(bones[index('RightLeg')].parent, thighs[1]);
for (let k = 0; k < HEM_RIBS; k++) {
  assert.equal(index('Hem' + String(k + 1).padStart(2, '0')), first + k);
  assert.equal(bones[first + k].parent, pelvis);
}

// Una pose de duración cero utiliza directamente el objetivo de apoyo de Ara.
// Si cambia esta condición conviene fallar antes que mezclar historial en el control.
function noHistory(): never { throw Error('Se pidió otra pose para el control instantáneo'); }
const still: Clip = { id: 'still', name: 'Still', category: 'Locomotion', duration: 0, loop: false, sample: noHistory };
const motion = new HemMotion({ first, pelvis, thighs, radius: 0 }, bones, rest);
const rot = joints.map(j => j.rotation);
const instant = frames.map(([left, right]) => {
  rot[thighs[0]] = left;
  rot[thighs[1]] = right;
  motion.drive(still, 0, rot, noHistory);
  return rot.slice(first, first + HEM_RIBS);
});
process.stdout.write(JSON.stringify(instant));
