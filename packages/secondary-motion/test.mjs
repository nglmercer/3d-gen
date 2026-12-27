import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, LoopOnce, Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import validator from 'gltf-validator';
import { fixture } from '../../examples/secondary-motion/fixture.mjs';
import { compileProfile, stripWeights } from './profile.mjs';
import { readGLB, writeGLB, withSprings } from './binary.mjs';
import { addStrip, blendWeights } from './authoring.mjs';
import { bakeGLB } from './bake.mjs';
import { createMotion, fixedClock } from './runtime.mjs';

const profile = JSON.parse(await readFile(new URL('../../examples/secondary-motion/profile.json', import.meta.url)));
const base = await fixture();
function parse(data, native = false) {
  const loader = new GLTFLoader();
  if (native) loader.register(parser => new VRMLoaderPlugin(parser));
  return loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
}
function scaled(prefix, scale) {
  const p = structuredClone(profile);
  p.scale = scale;
  p.colliders.forEach(c => { c.bone = prefix + c.bone; });
  for (const c of p.chains) {
    c.center = prefix + c.center;
    c.joints = c.joints.map(j => prefix + j);
  }
  return p;
}

test('pinned strip, flexible middle and rigid terminal cap', () => {
  const bind = (y, free) => stripWeights(['root', 'tip', 'end'], [0, 1, 2], y, 'socket', free);
  assert.deepEqual(bind(0, 0), [['socket', 1]]);
  assert.deepEqual(bind(0.5, 0.8).map(([n, v]) => [n, Math.round(100 * v)]), [['socket', 20], ['root', 40], ['tip', 40]]);
  assert.deepEqual(bind(3), [['tip', 1]]);
  assert.throws(() => bind(0, -1));
  assert.throws(() => stripWeights(['a', 'b'], [0, 0], 1));
});

test('procedural rig authoring keeps sockets fixed and seams normalized', () => {
  const rig = [];
  const make = name => addStrip({
    parent: 'support', joints: [name, name + 'End'], points: [[0, 1, 0], [0, 0.5, 0]],
  }, (...args) => rig.push(args));
  const a = make('a'), b = make('b');
  assert.equal(rig.length, 4);
  assert.equal(a.length, 0.5);
  assert.equal(rig[1][1], 'a');
  const seam = pin => blendWeights([[0.5, a.weights(0.4, pin)], [0.5, b.weights(0.4, pin)]]);
  assert.deepEqual(seam(0), [['support', 1]]);
  assert.deepEqual(seam(0.5), [['support', 0.5], ['a', 0.25], ['b', 0.25]]);
  assert.throws(() => blendWeights([[0.1, a.weights(1)]]));
});

test('invalid profiles and conflicting animation are rejected before export', async () => {
  const { doc } = readGLB(base.vrm);
  const invalid = (edit, pattern) => {
    const p = structuredClone(profile);
    edit(p.chains[0], p);
    assert.throws(() => compileProfile(doc, p), pattern);
  };
  invalid(c => { c.preset = 'unknown'; }, /preset/);
  invalid(c => { c.dragForce = 1.01; }, /dragForce/);
  invalid(c => { c.stiffness = NaN; }, /stiffness/);
  invalid(c => { c.center = c.joints[0]; }, /depends/);
  invalid(c => { c.joints[1] = 'missing'; }, /missing/);
  invalid(c => { c.joints[0] = 'hips'; }, /humanoid/);
  invalid(c => { c.joints.splice(1, 1); }, /direct child/);
  invalid((c, p) => p.chains.push({ ...c, name: 'other' }), /shared/);
  invalid(c => { c.colliders = ['missing']; }, /collider/);
  invalid(c => { c.gravityDir = [0, 0, 0]; }, /direction/);
  invalid((c, p) => { p.colliders[0].radius = -1; }, /range/);
  const avatar = withSprings(base.vrm, profile);
  assert.throws(() => withSprings(base.glb, profile), /VRM/);
  assert.throws(() => withSprings(avatar, profile), /already/);
  assert.deepEqual(withSprings(avatar, profile, { replace: true }), avatar);
  await assert.rejects(bakeGLB(avatar, profile), /plain/);
  await assert.rejects(bakeGLB(base.glb, profile, { clips: ['not here'] }), /matching/);
  await assert.rejects(bakeGLB(await bakeGLB(base.glb, profile), profile), /Conflicting/);
});

test('runtime agrees at different playback rates and resets on seeks and tab pauses', async () => {
  const { doc } = readGLB(base.glb);
  const ext = compileProfile(doc, profile);
  const model = await parse(base.glb);
  const nodes = await model.parser.getDependencies('node');
  const head = model.scene.getObjectByName('head');
  const run = fps => {
    head.quaternion.identity();
    model.scene.updateMatrixWorld(true);
    const sim = createMotion(nodes, ext);
    const tick = fixedClock(sim, t => { head.rotation.y = 0.3 * Math.sin(t * 5); });
    for (let i = 0; i <= fps; i++) tick(i / fps);
    const result = [...sim.driven.values()].map(o => o.quaternion.toArray());
    assert(result.some(([x, y, z]) => Math.hypot(x, y, z) > 0.01));
    tick(0);
    tick(100);
    for (const object of sim.driven.values()) assert(Math.abs(object.quaternion.w - 1) < 1e-6);
    sim.dispose();
    return result;
  };
  assert.deepEqual(run(24), run(120));
});

for (const [prefix, scale] of [['', 1], ['Mini_', 0.7]]) {
  test('native VRM versus independent GLB playback at scale ' + scale, async () => {
    const recipe = scaled(prefix, scale);
    const { vrm, glb } = prefix ? await fixture({ scale, prefix }) : base;
    const native = withSprings(vrm, recipe), animated = await bakeGLB(glb, recipe);
    for (const data of [native, animated]) {
      const { issues } = await validator.validateBytes(data);
      assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 4)));
    }
    const before = readGLB(vrm), after = readGLB(native);
    assert.deepEqual(after.data, before.data);
    assert.deepEqual(after.doc.extensions.VRMC_vrm, before.doc.extensions.VRMC_vrm);
    assert.deepEqual(after.doc.skins, before.doc.skins);
    const orig = readGLB(glb), copy = readGLB(animated);
    assert.deepEqual(copy.data.subarray(0, orig.data.length), orig.data);
    assert.deepEqual(copy.doc.animations[0].channels.slice(0, 2), orig.doc.animations[0].channels);
    const [{ userData: { vrm: avatar } }, baked] = await Promise.all([parse(native, true), parse(animated)]);
    const manager = avatar.springBoneManager;
    avatar.humanoid.autoUpdateHumanBones = false;
    assert.equal(manager.joints.size, 15);
    assert.equal(new Set(manager.colliders).size, 2);
    const mixer = new AnimationMixer(baked.scene);
    const action = mixer.clipAction(baked.animations[0]).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const joints = [...manager.joints];
    const coupled = joints.map(j => baked.scene.getObjectByName(j.bone.name));
    const mesh = avatar.scene.getObjectByName('Mannequin');
    const tips = recipe.chains.map(c => {
      const index = mesh.skeleton.bones.findIndex(n => n.name === c.joints.at(-2));
      let sample = -1;
      const { skinIndex, skinWeight } = mesh.geometry.attributes;
      for (let i = 0; i < skinIndex.count; i++) {
        if (skinIndex.getX(i) === index && skinWeight.getX(i) > 0.95) sample = i;
      }
      assert(sample >= 0, c.name + ' has no weighted tip');
      return sample;
    });
    const get = i => mesh.getVertexPosition(i, new Vector3());
    const pose = t => {
      mixer.setTime(t);
      for (const name of ['chest', 'head']) {
        avatar.humanoid.getRawBoneNode(name).quaternion.copy(baked.scene.getObjectByName(prefix + name).quaternion);
      }
      avatar.scene.updateMatrixWorld(true);
    };
    pose(0);
    manager.reset();
    for (let i = 0; i < 60; i++) manager.update(1 / 60);
    const peak = tips.map(() => 0), rest = tips.map(get);
    let error = 0;
    for (let frame = 1; frame <= 180; frame++) {
      pose(frame / 60);
      manager.update(1 / 60);
      avatar.scene.updateMatrixWorld(true);
      const simulated = tips.map(get);
      // Freeze only the secondary rotations. The body stays in the same pose.
      const saved = joints.map(({ bone }, i) => {
        const q = bone.quaternion.clone();
        error = Math.max(error, q.angleTo(coupled[i].quaternion.clone().normalize()));
        bone.quaternion.identity();
        bone.updateMatrix();
        return q;
      });
      avatar.scene.updateMatrixWorld(true);
      tips.forEach((id, i) => { peak[i] = Math.max(peak[i], get(id).distanceTo(simulated[i])); });
      joints.forEach(({ bone }, i) => { bone.quaternion.copy(saved[i]); bone.updateMatrix(); });
      avatar.scene.updateMatrixWorld(true);
    }
    const residual = Math.max(...tips.map((id, i) => get(id).distanceTo(rest[i])));
    console.log({ scale, peakMm: peak.map(n => +(1000 * n).toFixed(2)), residualMm: 1000 * residual, error });
    assert(peak.every(n => n > 0.001 * scale), 'rigid tip');
    assert(residual < 0.002 * scale, 'still moving at rest');
    assert(error < 0.001, 'baked and native joint rotations diverge');
  });
}

test('a sphere and a capsule both deflect a tip, preserving its length and restoring its pin', () => {
  const doc = { nodes: [
    { name: 'support', children: [1] }, { name: 'joint', children: [2] },
    { name: 'end', translation: [0, -1, 0] },
  ] };
  for (const tail of [undefined, [0.05, -1, 0.2]]) {
    const p = {
      colliders: [{ name: 'obstacle', bone: 'support', radius: 0.2, offset: [0.05, -1, tail ? -0.2 : 0], tail }],
      chains: [{ name: 'strip', joints: ['joint', 'end'], preset: 'cloth', colliders: ['obstacle'], gravityPower: 0 }],
    };
    const nodes = doc.nodes.map(() => new Object3D());
    nodes[0].add(nodes[1]);
    nodes[1].add(nodes[2]);
    nodes[2].position.y = -1;
    const motion = createMotion(nodes, compileProfile(doc, p));
    for (let i = 0; i < 60; i++) motion.step(1 / 60);
    const tip = nodes[2].getWorldPosition(new Vector3());
    assert(tip.x < -0.14 && Math.abs(tip.length() - 1) < 1e-6, 'obstacle failed to deflect tip');
    motion.dispose();
    assert(nodes[1].matrixAutoUpdate);
    assert.equal(nodes[0].children.length, 1);
    assert.deepEqual(nodes[1].position.toArray(), [0, 0, 0]);
    assert.equal(nodes[1].quaternion.w, 1);
  }
});

test('a selected looping take has matching endpoints and keeps the other take intact', async () => {
  const { doc, data } = readGLB(base.glb);
  const second = { ...structuredClone(doc.animations[0]), name: 'Keep' };
  doc.animations.push(second);
  const result = await bakeGLB(writeGLB(doc, data), profile, { clips: ['Turn'], loop: true });
  const baked = readGLB(result);
  assert.deepEqual(baked.doc.animations[1], second);
  for (const s of baked.doc.animations[0].samplers.slice(2)) {
    const view = baked.doc.bufferViews[baked.doc.accessors[s.output].bufferView];
    const q = baked.data.slice(view.byteOffset, view.byteOffset + view.byteLength);
    assert.deepEqual(q.slice(0, 16), q.slice(-16));
  }
});
