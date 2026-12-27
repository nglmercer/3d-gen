// Test the actual vertices of a T-pose Dawn export. From the repository root:
// node scripts/avatar-motion-check.mjs path/to/Dawn-female.glb path/to/Dawn-male.glb
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bindAvatarMotion, readMotionProfile } from '../packages/secondary-motion/avatar.mjs';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { createMotion } from '../packages/secondary-motion/runtime.mjs';

export async function checkAvatarMotion(glb) {
  const profile = JSON.parse(await readFile(new URL('../examples/head-packs/lantern.motion.json', import.meta.url)));
  assert.deepEqual(readMotionProfile(profile), profile);
  assert.throws(() => readMotionProfile({ regions: [] }), /regions/);
  const saved = new Uint8Array(glb);
  assert.equal(bindAvatarMotion(glb, { hair: 0, cloth: 0, accessories: 0 }), glb);
  assert.equal(bindAvatarMotion(glb, { profile: { regions: [{ role: 'hair', material: 'absent' }] } }), glb);
  assert.throws(() => bindAvatarMotion(glb, { profile: { regions: [{ role: 'unknown', material: 'X' }] } }), /role/);
  assert.throws(() => bindAvatarMotion(glb, { profile: { regions: [{ role: 'hair', material: 'X', uv: [0, 0, 1, 0] }] } }), /bounds/);
  assert.throws(() => bindAvatarMotion(glb, { drag: NaN }), /drag/);
  assert.throws(() => bindAvatarMotion(glb, { cloth: 1.2 }), /cloth/);
  const packed = bindAvatarMotion(glb);
  assert.deepEqual(bindAvatarMotion(glb, { profile }), packed, 'sample profile and automatic fitting differ');
  assert.throws(() => bindAvatarMotion(packed), /already/);
  assert.deepEqual(new Uint8Array(glb), saved);
  const { doc, data } = readGLB(packed), base = readGLB(glb).doc;
  const extension = doc.extensions.VRMC_springBone;
  assert.deepEqual(doc.meshes, base.meshes);
  assert.deepEqual(doc.animations, base.animations);
  assert.deepEqual(doc.materials, base.materials);
  assert.equal(doc.skins[0].joints.length, base.skins[0].joints.length + extension.springs.length);
  assert.equal(extension.colliders.length, 2);
  const hairOnly = readGLB(bindAvatarMotion(glb, { profile, cloth: 0, accessories: 0, gravity: 0 })).doc;
  const springs = hairOnly.extensions.VRMC_springBone.springs;
  assert.equal(springs.length, 6);
  assert.ok(springs.every(s => s.name.startsWith('Motion_hair_') && s.joints[0].gravityPower === 0));
  await measureMotion(packed);
}

export async function measureMotion(packed, required = ['hair', 'hem', 'accessory']) {
  const { doc, data } = readGLB(packed);
  const extension = doc.extensions.VRMC_springBone;

  // The GLB writer shares vertex buffers across primitives. Inspect the
  // indexed subsets to ensure the skin never captures the face or the feet.
  const clone = { ...doc, materials: doc.materials.map(({ name }) => ({ name })) };
  delete clone.images;
  delete clone.textures;
  const { scene, parser } = await new GLTFLoader().parseAsync(writeGLB(clone, data).buffer, '');
  scene.updateMatrixWorld(true);
  const objects = [];
  let mesh;
  scene.traverse(o => {
    const id = parser.associations.get(o)?.nodes;
    if (id !== undefined) objects[id] = o;
    if (o.isSkinnedMesh) mesh = o;
  });
  const groups = { hair: [], accessory: [], hem: [] };
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const head = scene.getObjectByName('Head'), hips = scene.getObjectByName('Hips');
  const pelvis = hips.getWorldPosition(new Vector3());
  const span = head.getWorldPosition(new Vector3()).y - pelvis.y;
  const bindPoint = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const p = bindPoint.fromBufferAttribute(position, i);
    let role, sum = 0;
    for (let c = 0; c < 4; c++) {
      const w = skinWeight.getComponent(i, c);
      if (!w) continue;
      const j = skinIndex.getComponent(i, c);
      const match = /^Motion_(hair|accessory|hem)_/.exec(mesh.skeleton.bones[j].name);
      if (match) role = match[1];
      sum += w;
    }
    assert.ok(Math.abs(sum - 1) < 1e-5);
    if (role) {
      assert.ok(mesh.applyBoneTransform(i, p.clone()).distanceTo(p) < 1e-5, 'bind pose shifted');
      if (role === 'hem') {
        const y = (p.y - pelvis.y) / span;
        assert.ok(y >= -.105 && y <= .185, 'loose weight escaped the waist');
      }
      groups[role].push(i);
    }
  }
  const moved = new Set(Object.values(groups).flat());
  scene.traverse(o => {
    if (o.isSkinnedMesh && ['Skin', 'Head · Face', 'Shoes'].includes(o.material.name)) {
      assert.ok(o.geometry.index.array.every(v => !moved.has(v)), 'captured ' + o.material.name);
    }
  });
  const sim = createMotion(objects, extension);
  const q = head.quaternion.clone(), start = hips.position.clone();
  // Pulse the driver, then measure on the original pose. A rigid follower
  // always has zero displacement in this comparison.
  function step(t) {
    head.quaternion.copy(q);
    head.rotateZ(t * .32);
    hips.position.copy(start);
    hips.position.x += t * .04;
    scene.updateMatrixWorld(true);
    sim.step(1 / 60);
    scene.updateMatrixWorld(true);
  }
  const mm = ids => {
    let max = 0;
    for (const i of ids) {
      const p = bindPoint.fromBufferAttribute(position, i);
      max = Math.max(max, 1000 * mesh.applyBoneTransform(i, p.clone()).distanceTo(p));
    }
    return max;
  };
  for (let i = 0; i <= 12; i++) step(Math.sin(Math.PI * i / 12));
  const peak = Object.fromEntries(Object.entries(groups).map(([role, ids]) => [role, mm(ids)]));
  for (let i = 0; i < 180; i++) step(0);
  for (const [role, ids] of Object.entries(groups)) {
    if (!required.includes(role)) {
      assert.equal(ids.length, 0, 'unexpected region ' + role);
      continue;
    }
    const residual = mm(ids);
    console.log(role, ids.length, 'weighted vertices, pulse', peak[role].toFixed(3), 'mm, settled', residual.toFixed(3), 'mm');
    assert.ok(ids.length && peak[role] > .01 && peak[role] < 100, 'no bounded motion for ' + role);
    assert.ok(residual < Math.max(.1, peak[role] * .1), 'did not settle: ' + role);
  }
  sim.dispose();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert.ok(process.argv.length > 2, 'Pass at least one Dawn GLB path');
  for (const path of process.argv.slice(2)) await checkAvatarMotion(await readFile(path));
}
