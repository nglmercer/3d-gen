// Check real skinned triangles, independently of the contact proxy counters.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { attachCloth } from '../packages/secondary-motion/vrm-player.mjs';
import { createLiveContact } from '../packages/secondary-motion/live-contact.mjs';
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';
import { skirtSurface } from './live-skirt-surface.mjs';
import { skirtLegProbe } from './atelier-avatar-contact.mjs';

const { values, positionals } = parseArgs({ options: { attached: { type: 'boolean' }, 'every-frame': { type: 'boolean' } }, allowPositionals: true });
const [input = 'out/avatars/Aster.vrm', output] = positionals;
const interval = values['every-frame'] ? 1 : 6;
const source = await readFile(input);
const { doc, data } = readGLB(source);
// The geometry probe has no rendering context and needs no texture downloads.
doc.materials = doc.materials.map(({ name }) => ({ name }));
delete doc.textures;
delete doc.images;
const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
const gltf = await loader.parseAsync(writeGLB(doc, data).buffer, '');
const { vrm } = gltf.userData;
const { humanoid, scene, springBoneManager } = vrm;
const meshes = [];
scene.traverse(m => { if (m.isSkinnedMesh) meshes.push(m); });
const dress = meshes.find(m => m.material.name === 'Dress');
assert(dress);
const attr = dress.geometry.attributes.position;
const original = attr.array.slice();
const { skinWeight, skinIndex } = dress.geometry.attributes;
const cloth = values.attached ? attachCloth(gltf) : createLiveContact(scene);
assert.deepEqual(cloth?.zones, ['skirt']);
const skirt = skirtSurface(dress);
const legHits = skirtLegProbe(meshes);
const hz = 60;
const report = {
  sha256: createHash('sha256').update(source).digest('hex'),
  hz, interval, attached: !!values.attached, triangles: { skirt: skirt.totals[0], lining: skirt.totals[1] }, trials: [],
};
const drive = (mode, frame, dt = 1 / hz) => {
  poseAvatar(humanoid, frame / hz, 0, undefined, mode);
  vrm.update(dt);
  scene.updateMatrixWorld(true);
};

function trial(mode, forced = false) {
  cloth.reset();
  cloth.pressure(forced ? 1 : 0, { defer: true });
  humanoid.resetNormalizedPose();
  drive(mode, 0, 0);
  cloth.reset();
  springBoneManager.reset();
  for (let i = 0; i < hz; i++) drive(mode, 0);
  const frames = mode === 'extreme' ? 240 : 120;
  const results = [false,true].map(enabled => ({
    mode, forced, enabled, frames, samples: 0, foldedFrames: 0, maxPairs: 0,
    maxLayers: [0, 0, 0], legFrames: 0, maxLegHits: 0,
  }));
  const times = [];
  for (let i = 1; i <= frames; i++) {
    if (!values.attached) cloth.restore();
    drive(mode, i);
    times.push((values.attached ? cloth.last : cloth.sample()).ms);
    if (i % interval && !(mode === 'extreme' && [39,93,135,192].includes(i))) continue;
    for (const result of results) {
      cloth.show(result.enabled);
      const pairs = skirt.count();
      const total = pairs.reduce((a, b) => a + b);
      const hits = legHits();
      if (result.enabled && (total || hits)) console.log('issue',mode,i,pairs,hits);
      result.samples++;
      if (total) result.foldedFrames++;
      if (hits) result.legFrames++;
      result.maxPairs = Math.max(result.maxPairs, total);
      result.maxLegHits = Math.max(result.maxLegHits, hits);
      for (const [k, n] of pairs.entries()) result.maxLayers[k] = Math.max(result.maxLayers[k], n);
    }
  }
  cloth.reset();
  assert(attr.array.every((n,i) => n === original[i]), 'Render offsets were not restored');
  assert(dress.geometry.attributes.skinWeight === skinWeight);
  assert(dress.geometry.attributes.skinIndex === skinIndex);
  times.sort((a,b) => a-b);
  console.log(JSON.stringify(results), 'median', times[frames/2]);
  report.trials.push(...results);
}
for (const mode of ['walk','run','extreme']) trial(mode);
trial('run', true);
if (values.attached) cloth.dispose();
if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
assert(report.trials.at(-2).maxLayers.every(n => n > 0), 'Expected a crossing in and between both layers under compression');
assert(report.trials.filter(t => t.enabled).every(t => !t.legFrames), 'Unresolved stocking crossings');
assert(report.trials.filter(t => t.enabled).every(t => !t.foldedFrames), 'Unresolved skirt crossings');
