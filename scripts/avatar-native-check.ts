import assert from 'node:assert/strict';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { describeRig, tuneRig } from '../src/app/avatar/native';
import { fresh, readRecipe } from '../src/app/avatar/recipe';

const names = ['Tail_0_0', 'Bang', 'Hood', 'Cord_R_0', 'Cord_L_0', 'Skirt_Hem14', 'ClothCape', 'Gem', 'Unknown'];
const springs = names.map((name, node) => ({
  name, joints: [{ node, hitRadius: .013, dragForce: .25, stiffness: 1.6 }, { node: node + 1 }], colliderGroups: [0],
}));
const keys = ['VRMC_vrm', 'VRMC_springBone', 'VRMC_node_constraint', 'KHR_materials_unlit'];
const doc = {
  asset: { version: '2.0' }, buffers: [{ byteLength: 4 }], extensionsUsed: keys, extensionsRequired: keys,
  nodes: [...names.map(name => ({ name })), { extensions: { VRMC_node_constraint: {}, test: true } }],
  extensions: {
    VRMC_vrm: { specVersion: '1.0', meta: { name: 'Test', authors: ['One','Two'] }, humanoid: { humanBones: { head: { node: 0 } } } },
    VRMC_springBone: { specVersion: '1.0', springs, colliders: [{ node: 1 }], colliderGroups: [{ colliders: [0] }] },
  },
};
const data = new Uint8Array([0,1,2,3]);
const base = writeGLB(doc, data);
const rig = describeRig(base);
assert.equal(rig.author, 'One, Two');
assert.deepEqual(rig.parts, ['hair','hood','cordLeft','cordRight','skirt','cape','accessory','other']);
for (const invalid of [null, [], '1', { skirt: NaN }, { cordLeft: -1 }, { hood: 1.01 }])
  assert.throws(() => readRecipe({ ...fresh(), parts: invalid }));
assert.throws(() => describeRig(writeGLB({ ...doc, images: [{ uri: 'texture.png' }] }, data)));
assert.throws(() => describeRig(writeGLB({ ...doc, extensions: {} }, data)));
const { vrm, glb } = tuneRig(base, fresh());
assert.deepEqual(vrm, base);
const plain = readGLB(glb);
assert.deepEqual(plain.data, data);
assert.deepEqual(plain.doc.extensionsUsed, ['KHR_materials_unlit']);
assert.deepEqual(plain.doc.extensionsRequired, ['KHR_materials_unlit']);
assert.deepEqual(plain.doc.nodes.at(-1).extensions, { test: true });
assert.equal(plain.doc.extensions, undefined);
const edit = readRecipe({ ...fresh(), parts: { cordLeft: 0, skirt: .46, arbitrary: true } });
assert.deepEqual(edit.parts, { cordLeft: 0, skirt: .46 });
const after = readGLB(tuneRig(base, edit).vrm);
assert.deepEqual(after.data, data);
assert.deepEqual(after.doc.extensions.VRMC_vrm, doc.extensions.VRMC_vrm);
const ext = after.doc.extensions.VRMC_springBone;
assert.deepEqual(ext.colliderGroups, doc.extensions.VRMC_springBone.colliderGroups);
assert.deepEqual(ext.colliders, doc.extensions.VRMC_springBone.colliders);
assert.equal(ext.springs.length, names.length - 1);
assert.deepEqual(ext.springs[3], springs[3]);
assert.equal(ext.springs[4].name, 'Skirt_Hem14');
assert.ok(ext.springs[4].joints[0].stiffness > 1.6);
assert.equal(ext.springs[4].joints[0].hitRadius, .013);
const off = readGLB(tuneRig(base, { ...fresh(), parts: Object.fromEntries(rig.parts.map(k => [k, 0])) }).vrm);
assert.ok(!off.doc.extensionsUsed.includes('VRMC_springBone'));
assert.ok(!off.doc.extensionsRequired.includes('VRMC_springBone'));
assert.equal(off.doc.extensions.VRMC_springBone, undefined);
assert.deepEqual(readGLB(base).doc, doc);
console.log('OK native editor metadata, inputs, independent zones, rig preservation and extension cleanup');
