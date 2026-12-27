// Compare original and exported files in stock three-vrm. No garment solver
// or viewer plugin participates in either run.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';
import { instruments, metrics, hoodBack } from './hoodie-surface.mjs';

const [original, exported, output] = process.argv.slice(2);
assert(original && exported, 'Supply the original and exported VRMs');
const hz = 60;
async function check(file) {
  const bytes = await readFile(file), { doc, data } = readGLB(bytes);
  // Geometry only. Keep exact skins, poses and spring metadata.
  doc.materials = doc.materials.map(({ name }) => ({ name }));
  delete doc.images;
  delete doc.textures;
  const { userData: { vrm } } = await new GLTFLoader().register(parser =>
    new VRMLoaderPlugin(parser)).parseAsync(writeGLB(doc, data).buffer, '');
  const { humanoid, scene, springBoneManager } = vrm;
  const front = instruments(scene), rear = hoodBack(scene), trials = [];
  for (const mode of ['walk', 'run', 'extreme']) {
    const frames = mode === 'extreme' ? 4 * hz : 2 * hz;
    const drive = (i, dt = 1 / hz) => {
      poseAvatar(humanoid, i / hz, 0, undefined, mode);
      vrm.update(dt);
      scene.updateMatrixWorld(true);
    };
    humanoid.resetNormalizedPose();
    drive(0, 0);
    springBoneManager.reset();
    for (let i = 0; i < hz; i++) drive(0);
    const stats = metrics();
    let cordFrames = 0, hoodFrames = 0, min = Infinity, hoodSamples = 0;
    for (let i = 1; i <= frames; ++i) {
      drive(i);
      const f = front()(), b = rear();
      stats.add(f, i);
      if (f.chest < 0) cordFrames++;
      if (b.min < 0) hoodFrames++;
      min = Math.min(min, b.min);
      hoodSamples += b.count;
    }
    trials.push({ mode, frames, ...stats.result(), cordFrames, hoodFrames,
      minBackMm: +(min * 1000).toFixed(4), hoodSamples });
  }
  return { sha256: createHash('sha256').update(bytes).digest('hex'), trials };
}
const before = await check(original), after = await check(exported);
const report = { hz, before, after,
  method: 'Signed projected chest clearance for free cords and back clearance for paired hood rim vertices. ' +
    'Hood fold distance is unsigned. Measurements are sampled and do not rule out other contacts.' };
if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
for (const [i, a] of after.trials.entries()) {
  const b = before.trials[i];
  console.log(a.mode, 'cord mm', b.minChestMm, a.minChestMm, 'hood mm', b.minBackMm, a.minBackMm,
    'cord frames', b.cordFrames, a.cordFrames, 'hood frames', b.hoodFrames, a.hoodFrames);
  assert(a.minChestMm > 0 && a.minBackMm > 0 && a.minLateralMm > 0 && a.minFoldMm > 0);
}
