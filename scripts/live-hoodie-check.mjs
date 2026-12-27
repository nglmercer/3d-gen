// Measure rendered cloth with and without projection on the exact same pose.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { instruments, metrics } from './hoodie-surface.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { parseArgs } from 'node:util';
import { attachCloth } from '../packages/secondary-motion/vrm-player.mjs';
import { createLiveContact } from '../packages/secondary-motion/live-contact.mjs';
import { hoodiePatches } from '../packages/secondary-motion/live-hoodie.mjs';
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';

const hz = 60;
const { values: { attached }, positionals: [path, output] } = parseArgs({
  options: { attached: { type: 'boolean', default: false } }, allowPositionals: true,
});
assert(path, 'Pass a self-contained VRM file');
const bytes = await readFile(path), { doc, data } = readGLB(bytes);
// The headless probe never needs to decode or fetch any textures.
doc.materials = (doc.materials ?? []).map(({ name }) => ({ name }));
delete doc.images;
delete doc.textures;
const gltf = await new GLTFLoader().register(parser =>
  new VRMLoaderPlugin(parser)).parseAsync(writeGLB(doc, data).buffer, '');
const { vrm } = gltf.userData;
const { humanoid, scene, springBoneManager } = vrm;
scene.updateMatrixWorld(true);
const patches = hoodiePatches(scene);
assert.deepEqual(patches.map(p => p.name), ['hood', 'cords']);
const motion = attached ? attachCloth(gltf) : createLiveContact(scene), view = instruments(scene);
assert.deepEqual(motion?.zones, ['hood', 'cords']);
const meshes = patches.flatMap(p => p.bindings.map(b => b.mesh));
const eyelets = ['L', 'R'].map(side => scene.getObjectByName('Eyelet_' + side));
const original = new Map([...meshes, ...eyelets].map(m => {
  const attr = m.geometry.attributes.position;
  return [attr, attr.array.slice()];
}));
const report = {
  attached, sha256: createHash('sha256').update(bytes).digest('hex'), hz,
  method: 'Signed projected free-cord clearance in chest Z, lateral gap between the cord envelopes in chest X, ' +
    'and unsigned distances from the free hood rim to upper fold triangles. Includes outer outlines. ' +
    'Same skinned poses compared before and after. Excludes eyelet seams and sewn lining.',
  trials: [],
};
const drive = (mode, i, dt = 1 / hz) => {
  poseAvatar(humanoid, i / hz, 0, undefined, mode);
  vrm.update(dt);
  scene.updateMatrixWorld(true);
};
for (const mode of ['walk', 'run', 'extreme', 'pressure', 'pressure-walk', 'pressure-run', 'pressure-extreme']) {
  const pressed = mode.startsWith('pressure');
  const gait = mode === 'pressure' ? 'turn' : mode.replace('pressure-', '');
  const frames = gait === 'extreme' ? 240 : 120;
  motion.reset();
  motion.pressure(0, { defer: true });
  motion.show(true);
  humanoid.resetNormalizedPose();
  drive(gait, 0, 0);
  motion.reset();
  springBoneManager.reset();
  for (let i = 0; i < hz; i++) drive(gait, 0);
  const before = metrics(), after = metrics();
  const contacts = patches.map(p => ({ name: p.name, before: 0, after: 0, correctionMm: 0 }));
  for (let i = 1; i <= frames; ++i) {
    const u = mode === 'pressure' ? Math.min(1, i / 30, (frames - i) / 30) : Number(pressed);
    motion.pressure(u * u * (3 - 2 * u), { defer: true });
    motion.show(true);
    if (!attached) motion.restore();
    drive(gait, mode === 'pressure' ? 0 : i);
    const measure = view();
    const frame = attached ? motion.last : motion.sample();
    for (const [k, state] of frame.stats.entries()) {
      contacts[k].before += state.before;
      contacts[k].after += state.after;
      contacts[k].correctionMm = Math.max(contacts[k].correctionMm, +state.correctionMm.toFixed(4));
    }
    for (const pin of eyelets) {
      const p = pin.geometry.attributes.position;
      assert.deepEqual(p.array, original.get(p), 'Eyelet moved relative to the shirt');
    }
    after.add(measure(), i);
    motion.show(false);
    before.add(measure(), i);
  }
  motion.reset();
  for (const [attr, data] of original) assert.deepEqual(attr.array, data);
  const trial = { mode, frames, eyeletsFixed: true, exactReset: true, before: before.result(), after: after.result(), contacts };
  report.trials.push(trial);
  console.log(JSON.stringify(trial));
}
if (attached) motion.dispose();
if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
// Standard front colliders can prevent an overlap even before the plugin
// runs. Require an actual challenge across the sequence, not every clip.
assert(report.trials.some(t => t.mode.startsWith('pressure') && t.before.minChestMm < 0));
for (const trial of report.trials) {
  const { mode, before, after, contacts } = trial;
  assert(contacts.every(c => !c.after), mode + ' unresolved proxy contacts');
  assert(after.minChestMm > 0 && after.minLateralMm > 0, mode + ' cord contact');
  if (mode.startsWith('pressure')) {
    assert(before.minLateralMm < 0 && (attached || before.minChestMm < 0), 'Insufficient test pressure on ' + mode);
    assert(after.minFoldMm > before.minFoldMm, 'Expected more clearance between the rim and upper fold');
  }
}
