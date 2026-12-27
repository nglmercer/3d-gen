// Compare a portable export with its original using only stock three-vrm.
// Pass --every-frame to inspect all steps rather than the 10 Hz sample.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { fitSkirt } from '../packages/secondary-motion/portable-skirt.mjs';
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';
import { skirtSurface } from './live-skirt-surface.mjs';
import { skirtLegProbe } from './atelier-avatar-contact.mjs';

const { values, positionals } = parseArgs({
  options: { 'every-frame': { type: 'boolean' }, exported: { type: 'string' } }, allowPositionals: true,
});
const [input = 'out/avatars/Aster.vrm', output] = positionals;
const interval = values['every-frame'] ? 1 : 6, hz = 60;
const source = await readFile(input);
const { doc, data } = readGLB(source);
const fit = fitSkirt(doc);
assert(fit, 'Expected the original Camelia rig');
assert.equal(fitSkirt(doc), null, 'A second export must not duplicate supports');
const exported = values.exported ? await readFile(values.exported) : writeGLB(doc, data);
const parsed = readGLB(exported);
assert.deepEqual(parsed.doc.extensions.VRMC_springBone, doc.extensions.VRMC_springBone);
assert(Buffer.from(data).equals(parsed.data), 'Geometry or textures changed');
const report = { hz, interval, fit, results: [] };

for (const [index, bytes] of [source, exported].entries()) {
  const { doc, data } = readGLB(bytes);
  doc.materials = doc.materials.map(({ name }) => ({ name }));
  delete doc.textures;
  delete doc.images;
  const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
  const { userData: { vrm } } = await loader.parseAsync(writeGLB(doc, data).buffer, '');
  const { humanoid, scene, springBoneManager } = vrm, meshes = [];
  scene.traverse(m => { if (m.isSkinnedMesh) meshes.push(m); });
  const skirt = skirtSurface(meshes.find(m => m.material.name === 'Dress'));
  const legHits = skirtLegProbe(meshes);
  const drive = (mode, i, dt = 1 / hz) => {
    poseAvatar(humanoid, i / hz, 0, undefined, mode);
    vrm.update(dt);
    scene.updateMatrixWorld(true);
  };
  const trials = [];
  for (const mode of ['walk', 'run', 'extreme']) {
    humanoid.resetNormalizedPose();
    drive(mode, 0, 0);
    springBoneManager.reset();
    for (let i = 0; i < hz; ++i) drive(mode, 0);
    const frames = mode === 'extreme' ? 240 : 120;
    const trial = { mode, frames, samples: 0, foldedFrames: 0, maxPairs: 0, legFrames: 0, maxLegHits: 0 };
    for (let i = 1; i <= frames; i++) {
      drive(mode, i);
      if (i % interval && !(mode === 'extreme' && [39,93,135,192].includes(i))) continue;
      const pairs = skirt.count().reduce((a, b) => a + b), hits = legHits();
      trial.samples++;
      if (pairs) trial.foldedFrames++;
      if (hits) trial.legFrames++;
      trial.maxPairs = Math.max(trial.maxPairs, pairs);
      trial.maxLegHits = Math.max(trial.maxLegHits, hits);
    }
    trials.push(trial);
    console.log(index ? 'portable' : 'original', JSON.stringify(trial));
  }
  report.results.push({ sha256: createHash('sha256').update(bytes).digest('hex'), trials });
}

if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
const [before, after] = report.results.map(r => r.trials);
for (const [i, trial] of after.entries()) {
  assert(trial.foldedFrames <= before[i].foldedFrames && trial.legFrames <= before[i].legFrames,
    'Regression in ' + trial.mode);
}
for (const key of ['foldedFrames', 'legFrames']) {
  const total = trials => trials.reduce((sum, t) => sum + t[key], 0);
  assert(total(after) < total(before), 'No overall improvement in ' + key);
}
