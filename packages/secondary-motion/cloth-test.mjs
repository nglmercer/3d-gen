import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationMixer, LoopOnce, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import validator from 'gltf-validator';
import { createClothSolver } from './cloth.mjs';
import { createLiveContact } from './live-contact.mjs';
import { createClothMotion } from './cloth-skin.mjs';
import { clothProfile } from './cloth-profile.mjs';
import { bakeClothGLB, clothComparison } from './cloth-glb.mjs';
import { readGLB, writeGLB } from './binary.mjs';
import { fold } from '../../examples/secondary-motion/fold.mjs';

const face = { inverseMass: [0,0,0,1], triangles: [0,1,2], thickness: .01 };
const point = h => [0,0,0, 0,1,0, 1,0,0, .3,.2,h];
const read = bytes => new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');

test('the moving side stops at the contact plane even when it tunnels through a face', () => {
  const solver = createClothSolver(face);
  solver.solve(point(.1));
  const target = point(-.1);
  const { before, after, swept, positions } = solver.solve(target);
  assert.equal(before.count,0);
  assert.equal(after.count,0);
  assert(swept > 0);
  assert(Math.abs(positions[11]-.01) < solver.tolerance);
  assert.deepEqual([...positions.slice(0,9)], target.slice(0,9));
  assert.deepEqual(target, point(-.1));
  solver.reset();
  assert.deepEqual([...solver.solve(target).positions],target);
  solver.solve(point(-.1));
  assert(solver.solve(point(.1)).positions[11] < 0);
});

test('edge interiors collide even if every endpoint is outside the other edge', () => {
  const rods = { edges: [0,1,2,3], inverseMass: [1,1,1,1], thickness: .02 };
  const xyz = [-1,0,0, 1,0,0, 0,-1,.003, 0,1,.003];
  const result = createClothSolver(rods).solve(xyz);
  assert.equal(result.before.edgeEdge,1);
  assert.equal(result.after.count,0);
  assert(Math.abs(result.positions[2]+result.positions[8]-.003) < 1e-9);
  assert.equal(createClothSolver({ ...rods, exclude: [0,2] }).measure(xyz).count,0);
  // Two segments connected by a third are part of the local bend.
  assert.equal(createClothSolver({ ...rods, edges: [...rods.edges,1,2] }).measure(xyz).count,0);
});

test('pinned overlaps are reported and malformed input never contaminates the next step', () => {
  const fixed = createClothSolver({ ...face, inverseMass: [0,0,0,0] });
  const result = fixed.solve(point(.002));
  assert.equal(result.after.blocked,1);
  assert.equal(result.correction,0);
  assert.throws(() => fixed.solve(point(NaN)),/positions/);
  assert.throws(() => createClothSolver({ ...face, triangles: [0,1,4] }),/vertex/);
  assert.throws(() => createClothSolver({ ...face, edges: [0,1,2] }),/incomplete/);
  assert.throws(() => createClothSolver({ ...face, thickness: -1 }),/thickness/);
  assert.throws(() => createClothSolver({ ...face, inverseMass: [1,0,0,-1] }),/masses/);
  assert.throws(() => clothProfile({ version: 1, patches: [], url: 'file' }),/fields/);
  assert.throws(() => clothProfile(fold().profile)(new Scene()),/Missing/);
});

test('binding uses the skinned world transform, does not accumulate and can be removed', async () => {
  const { adapter, glb } = fold();
  const { scene } = await read(glb);
  scene.rotation.set(.3,.5,-.1);
  scene.position.set(1,-.8,3);
  scene.updateMatrixWorld(true);
  const definition = adapter(scene);
  const patch = definition.patches[0];
  const base = patch.sample();
  const motion = createClothMotion(definition);
  const mixer = new AnimationMixer(scene);
  const { animations } = await read(glb);
  mixer.clipAction(animations[0]).play();
  mixer.setTime(1);
  scene.updateMatrixWorld(true);
  const animated = patch.sample();
  for (let i=0; i<3; i++) {
    const { states: [state] } = motion.update();
    assert(state.before.count > 0);
    assert.equal(state.after.count,0);
    assert(patch.sample().every((x,j) => Math.abs(x-state.positions[j]) < 1e-6));
    assert.deepEqual([...state.base],[...animated]);
  }
  motion.reset();
  assert.deepEqual(patch.sample(),animated);
  mixer.stopAllAction();
  scene.updateMatrixWorld(true);
  assert.deepEqual(patch.sample(),base);
});

test('compact live bindings switch at fixed time, including a body projection and reset', async () => {
  const { adapter, glb } = fold();
  const { scene, animations } = await read(glb);
  assert.equal(createLiveContact(scene), null);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  mixer.setTime(1);
  scene.rotation.set(-.2, .46, .1);
  scene.scale.set(.98, 1.1, .85);
  scene.updateMatrixWorld(true);
  const def = adapter(scene), patch = def.patches[0];
  const original = patch.sample();
  patch.project = positions => { positions[positions.length - 1] += .004; };
  const dense = createClothMotion(def);
  dense.update();
  const reference = patch.sample();
  dense.reset();
  assert.notDeepEqual(original, reference);
  const compact = createClothMotion(def, { compact: true });
  const { outputs, states } = compact.update();
  assert.deepEqual(patch.sample(), reference);
  assert.deepEqual(states[0].target, original);
  for (let i = 0; i < 3; ++i) {
    compact.display(outputs, false);
    assert.deepEqual(patch.sample(), original);
    compact.display(outputs, true);
    assert.deepEqual(patch.sample(), reference);
  }
  compact.reset();
  assert.deepEqual(patch.sample(), original);
});

for (const [name,scale] of [['Swatch',1],['OtherPanel',.62]]) {
  test('data-only binding, playback, and portable morphs on ' + name, async () => {
    const { glb, profile } = fold({ name, scale });
    const make = clothProfile(profile);
    const { bytes, targetCount, clips } = await bakeClothGLB(glb,make);
    assert(targetCount > 0 && targetCount <= 64);
    assert(clips[0].frames.some(f => f.before > 0));
    assert(clips[0].frames.every(f => !f.after));
    const { issues } = await validator.validateBytes(bytes);
    assert.equal(issues.numErrors+issues.numWarnings,0);
    const original = readGLB(glb), baked = readGLB(bytes);
    assert.deepEqual(baked.data.subarray(0,original.data.length), original.data);
    assert.deepEqual(baked.doc.skins, original.doc.skins);
    const left = await read(glb), right = await read(bytes);
    const setups = [left,right].map(({ scene, animations }) => {
      const mixer = new AnimationMixer(scene);
      const action = mixer.clipAction(animations[0]).setLoop(LoopOnce,1);
      action.clampWhenFinished = true;
      action.play();
      return { mixer, definition: make(scene) };
    });
    const live = createClothMotion(setups[0].definition);
    const actual = setups[1].definition.patches[0];
    const a = new Vector3(), b = new Vector3();
    let error = 0;
    for (const { time } of clips[0].frames) {
      for (const { mixer } of setups) {
        mixer.setTime(time);
        mixer.getRoot().updateMatrixWorld(true);
      }
      const expected = live.update().states[0].positions, replay = actual.sample();
      for (let i = 0; i < replay.length; i += 3)
        error = Math.max(error, a.fromArray(expected,i).distanceTo(b.fromArray(replay,i)));
    }
    assert(error < .000012, 'GLB error in metres ' + error);
    const clear = structuredClone(profile);
    clear.patches[0].thickness = .0001*scale;
    assert.deepEqual((await bakeClothGLB(glb,clothProfile(clear))).bytes,glb);
  });
}

test('face and garment on one node keep the existing keys between cloth samples', async () => {
  const { glb, adapter } = fold();
  const { doc, data } = readGLB(glb);
  const mesh = doc.meshes[0], clip = doc.animations[0], buffers = [];
  function add(values, type, bounds) {
    const bufferView = doc.bufferViews.push({ buffer: 0, byteOffset: doc.buffers[0].byteLength,
      byteLength: values.byteLength })-1;
    buffers.push(new Uint8Array(values.buffer));
    doc.buffers[0].byteLength += values.byteLength;
    return doc.accessors.push({ bufferView, type, componentType: 5126,
      count: values.length/(type === 'VEC3' ? 3 : 1), ...bounds })-1;
  }
  const count = doc.accessors[mesh.primitives[0].attributes.POSITION].count;
  const delta = new Float32Array(count*3);
  delta[0] = .001;
  mesh.primitives[0].targets = [{ POSITION: add(delta,'VEC3',{ min: [0,0,0], max: [.001,0,0] }) }];
  mesh.extras = { targetNames: ['Smile'] };
  mesh.weights = [0];
  const keys = new Float32Array([0,.451,.83,2.4]);
  clip.samplers.push({ input: add(keys,'SCALAR',{ min: [0], max: [keys.at(-1)] }),
    output: add(new Float32Array([0,.95,.7,0]),'SCALAR') });
  clip.channels.push({ sampler: 1, target: { node: 0, path: 'weights' } });
  const { bytes } = await bakeClothGLB(writeGLB(doc,data,buffers),adapter);
  assert.equal((await validator.validateBytes(bytes)).issues.numErrors,0);
  const { scene, animations } = await read(bytes), mixer = new AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  for (const [time, expected] of [[keys[1],.95],[(keys[1]+keys[2])/2,.825],[keys[2],.7]]) {
    mixer.setTime(time);
    const panel = scene.getObjectByName('Swatch');
    assert.equal(panel.morphTargetDictionary.Smile,0);
    assert(Math.abs(panel.morphTargetInfluences[0]-expected) < 1e-6);
  }
});

test('a controlled pressure clip is explicit and a bounded bake fails cleanly', async () => {
  const { glb, adapter } = fold();
  const { bytes, report } = await clothComparison(glb,adapter);
  assert.equal(report.frames[30].strength,1);
  assert.equal(report.frames[0].strength,0);
  assert(report.frames.every(f => f.after === 0));
  assert.deepEqual(readGLB(bytes).doc.animations.map(c => c.name),['Input','Contact']);
  await assert.rejects(bakeClothGLB(glb,adapter,{ maxTargets: 1 }),/target budget/);
  await assert.rejects(bakeClothGLB(glb,adapter,{ clips: ['Missing'] }),/matching/);
});
