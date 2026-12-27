// Independent check of the actual skinned triangles, including the skirt's
// turned-under hem and its lining. Counts pairs of non-adjacent triangles
// that cross in the live simulation or in the exported comparison clips.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, LoopOnce } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { readGLB, writeGLB } from '../../packages/secondary-motion/binary.mjs';
import { createClothMotion } from '../../packages/secondary-motion/cloth-skin.mjs';
import { clothAdapter } from './aster-cloth.mjs';

import { skirtSurface } from '../../scripts/live-skirt-surface.mjs';

if (!process.argv[2]) throw Error('Usage: node examples/secondary-motion/aster-surface-check.mjs <source.glb|model.glb>');
const { doc, data } = readGLB(await readFile(process.argv[2]));
doc.materials = doc.materials.map(({ name }) => ({ name }));
delete doc.textures;
delete doc.images;
const { scene, animations } = await new GLTFLoader().parseAsync(writeGLB(doc, data).buffer, '');
scene.updateMatrixWorld(true);
let mesh;
scene.traverse(node => {
  if (node.isSkinnedMesh && node.material.name === 'Dress') mesh = node;
});
assert(mesh, 'Expected a skinned Dress mesh');
const { totals, count } = skirtSurface(mesh);
const mixer = new AnimationMixer(scene);
const run = animations.find(clip => clip.name === 'Run');
const motion = run && createClothMotion(clothAdapter(scene));

function trial(enabled) {
  motion?.reset();
  mixer.stopAllAction();
  const clip = run ?? animations.find(c => c.name === (enabled ? 'Contact' : 'Input'));
  assert(clip, 'Expected Run or the exported Input and Contact clips');
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.clampWhenFinished = true;
  const frames = [];
  for (let frame = 0; frame <= 72; frame++) {
    mixer.setTime(run ? 0 : frame / 30);
    scene.updateMatrixWorld(true);
    const t = Math.min(1, frame / 30, (72 - frame) / 30);
    motion?.update({ enabled, strength: t * t * (3 - 2 * t) });
    frames.push(count());
  }
  const totals = frames.map(([a, b, c]) => a + b + c);
  return {
    frames: frames.length,
    framesWithCrossings: totals.filter(Boolean).length,
    peakPairs: Math.max(...totals),
    atOneSecond: { skirt: frames[30][0], betweenLayers: frames[30][1], lining: frames[30][2] },
  };
}
const mode = run ? 'live' : 'baked', input = trial(false), contact = trial(true);
console.log(JSON.stringify({ mode, triangles: { skirt: totals[0], lining: totals[1] }, input, contact }, null, 2));
assert(input.atOneSecond.skirt && input.atOneSecond.betweenLayers && input.atOneSecond.lining,
  'Expected crossings within and between both layers in the test fold');
assert.equal(contact.framesWithCrossings, 0, 'Skinned cloth still crosses after correction');
