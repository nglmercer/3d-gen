// Regression test for scripts/atelier-avatar.mjs. Inspect the actual files,
// including the texture bytes and VRM helper constraints, in a headless player.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import validator from 'gltf-validator';
import sharp from 'sharp';
import { Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { readGLB } from '../packages/secondary-motion/binary.mjs';
import { checkSkirt } from './atelier-avatar-contact.mjs';

const folder = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'out/atelier-avatar';
const glb = await readFile(join(folder, 'Aster.glb'));
const vrm = await readFile(join(folder, 'Aster.vrm'));
const base = readGLB(glb), live = readGLB(vrm);
assert.deepEqual(live.data, base.data);
for (const key of ['skins', 'meshes', 'materials', 'textures']) assert.deepEqual(live.doc[key], base.doc[key]);
assert.equal(base.doc.animations, undefined);
assert.equal(live.doc.animations, undefined);
for (const [uri, bytes] of [['Aster.glb', glb], ['Aster.vrm', vrm]]) {
  const { issues } = await validator.validateBytes(bytes, { uri });
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.slice(0, 10)));
  assert(issues.messages.every(m => m.severity !== 1 || m.code === 'MESH_PRIMITIVE_GENERATED_TANGENT_SPACE'));
  console.log(uri, 'tangent warnings', issues.numWarnings);
}

globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async blob => {
  const { data, info } = await sharp(await blob.arrayBuffer()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, close() {} };
};
const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
const { scene, userData } = await loader.parseAsync(vrm.buffer.slice(vrm.byteOffset, vrm.byteOffset + vrm.byteLength), '');
const avatar = userData.vrm;
const { humanoid, springBoneManager, nodeConstraintManager } = avatar;
scene.updateMatrixWorld(true);
springBoneManager.reset();
const meshes = [];
scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
assert.equal(meshes.length, 7);
for (const mesh of meshes) {
  assert(mesh.material.map.image.width > 0);
  assert.equal(mesh.morphTargetInfluences.length, 34);
}
const { bones, boneInverses } = meshes[0].skeleton;
assert.equal(bones.length, 107);
const identity = new Matrix4().elements;
const errors = bones.map((bone, i) => Math.max(...bone.matrixWorld.clone().multiply(boneInverses[i])
  .elements.map((x, j) => Math.abs(x - identity[j]))));
assert(Math.max(...errors) < 1e-5, 'The resting skeleton moves the bind mesh');

const joints = [...springBoneManager.joints];
assert.equal(joints.length, 34);
assert.equal(joints.filter(j => j.bone.name.startsWith('Hem')).length, 16);
assert.equal(springBoneManager.colliders.length, 4);
assert.equal(nodeConstraintManager.constraints.size, 4);
const rest = joints.map(j => j.bone.quaternion.clone()), peak = joints.map(() => 0);
const drivers = [];
for (const [side, sign] of [['left', 1], ['right', -1]]) {
  const bone = part => humanoid.getRawBoneNode(side + part).getWorldPosition(new Vector3());
  assert(bone('Hand').sub(bone('UpperArm')).normalize().x * sign > 0.995);
  for (const [part, helper, ratio] of [['UpperArm', 'Mantle', 0.63], ['LowerArm', 'Sleeve', 0.5]]) {
    const joint = scene.getObjectByName((sign === 1 ? 'Left' : 'Right') + helper);
    drivers.push({ arm: humanoid.getNormalizedBoneNode(side + part), joint, ratio, initial: joint.quaternion.clone(), sign });
  }
}
for (let i = 0; i < 300; i++) {
  const t = i < 180 ? Math.sin(i * Math.PI / 36) * Math.min(i / 20, 1, (180 - i) / 20) : 0;
  humanoid.getNormalizedBoneNode('hips').position.x = 0.04 * t;
  humanoid.getNormalizedBoneNode('head').rotation.y = 0.35 * t;
  humanoid.getNormalizedBoneNode('leftUpperLeg').rotation.x = -0.38 * t;
  for (const { arm, sign } of drivers) arm.rotation.z = -sign * t * 0.45;
  avatar.update(1 / 60);
  for (const { joint, ratio, initial } of drivers) {
    assert(Math.abs(initial.angleTo(joint.quaternion) - Math.abs(t * 0.45) * ratio) < 1e-5, joint.name);
  }
  joints.forEach(({ bone }, j) => {
    const angle = rest[j].angleTo(bone.quaternion);
    assert(Number.isFinite(angle) && angle < 0.5, bone.name + ' spike');
    if (i === 0 || i === 299) assert(angle < 1e-4, bone.name + ' off rest');
    peak[j] = Math.max(peak[j], angle);
  });
}
assert(peak.every(angle => angle > 0.001), 'Inactive spring');
console.log({ bindError: Math.max(...errors), joints: joints.length, helpers: drivers.length,
  peakDegrees: Math.max(...peak) * 180 / Math.PI });
checkSkirt(avatar, meshes, process.argv.includes('--stress'));
