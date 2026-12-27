/** Exercise the exact browser contact pass without a renderer. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';
import { createLiveContact } from '../packages/secondary-motion/live-contact.mjs';

const { values: { out, strict, toggle }, positionals } = parseArgs({
  options: { out: { type: 'string' }, strict: { type: 'boolean' }, toggle: { type: 'boolean' } }, allowPositionals: true,
});
assert(positionals.length, 'Supply one or more self-contained VRMs with supported cloth');
const hz = 60;
const results = [];
const round = x => Number(x.toFixed(4));
for (const path of positionals) {
  const bytes = await readFile(path);
  const { doc, data } = readGLB(bytes);
  // The probe only needs geometry and rig data. Never load texture URIs.
  doc.materials = doc.materials.map(({ name }) => ({ name }));
  delete doc.textures; delete doc.images;
  const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
  const { userData: { vrm } } = await loader.parseAsync(writeGLB(doc, data).buffer, '');
  const { scene, humanoid, springBoneManager } = vrm;
  const cloth = createLiveContact(scene);
  assert(cloth, 'No compatible garment');
  const arrays = new Map(), attributes = new Map();
  scene.traverse(m => {
    const p = m.geometry?.attributes.position?.array;
    if (p && !arrays.has(p)) arrays.set(p, p.slice());
    if (m.isSkinnedMesh) {
      const a = m.geometry.attributes;
      attributes.set(a, [a.skinIndex, a.skinWeight]);
    }
  });
  function restored() {
    for (const [a, [indices, weights]] of attributes) {
      assert(a.skinIndex === indices && a.skinWeight === weights, 'Original skin was not restored');
    }
  }
  const hash = () => {
    const h = createHash('sha256');
    for (const a of arrays.keys()) h.update(a);
    scene.traverse(obj => { if (obj.isBone) h.update(new Float64Array(obj.matrixWorld.elements)); });
    return h.digest('hex');
  };
  function drive(mode, tick, dt = 1 / hz) {
    cloth.restore();
    poseAvatar(humanoid, tick / hz, 0, undefined, mode);
    vrm.update(dt);
    scene.updateMatrixWorld(true);
  }
  const trials = [];
  for (const [mode, forced] of [['walk',false], ['run',false], ['extreme',false], ['run',true]]) {
    cloth.reset(); cloth.show(true);
    humanoid.resetNormalizedPose();
    drive(mode, 0, 0);
    springBoneManager?.reset();
    for (let i = 0; i < hz; i++) drive(mode, 0);
    cloth.pressure(forced ? 1 : 0);
    const frames = mode === 'extreme' ? 240 : 120;
    const zones = Object.fromEntries(cloth.zones.map(key => [key, {
      rawPairs: 0, shownPairs: 0, rawFrames: 0, shownFrames: 0, maxDepthMm: 0, peakMm: 0, peakSelfMm: 0, sweepHits: 0,
    }]));
    const costs = [];
    let different = 0;
    for (let i = 1; i <= frames; i++) {
      drive(mode, i);
      const compare = i % 30 === 0;
      const raw = compare && hash();
      const { stats, ms } = cloth.sample();
      costs.push(ms);
      for (const s of stats) {
        const z = zones[s.zone];
        z.rawPairs += s.before;
        z.shownPairs += s.after;
        if (s.before) z.rawFrames++;
        if (s.after) z.shownFrames++;
        z.maxDepthMm = Math.max(z.maxDepthMm, s.depthMm);
        z.peakMm = Math.max(z.peakMm, s.correctionMm);
        z.peakSelfMm = Math.max(z.peakSelfMm, s.selfMm);
        z.sweepHits += s.swept;
        assert(Object.values(z).every(Number.isFinite), 'Non-finite cloth state');
      }
      if (compare) {
        const on = hash();
        cloth.show(false);
        const off = hash();
        restored();
        if (!forced) assert.equal(off, raw, 'Disabled view must show the native pose');
        if (on !== off) different++;
        cloth.show(true);
        assert.equal(hash(), on, 'Switching back must not advance the animation or solve twice');
      }
    }
    cloth.reset();
    restored();
    for (const [positions, original] of arrays) assert(positions.every((p, i) => p === original[i]), 'Residual vertex offsets');
    if (forced) assert(different > 0, 'Forced contact did not change the rendered geometry');
    for (const z of Object.values(zones)) {
      for (const k of Object.keys(z)) z[k] = round(z[k]);
    }
    costs.sort((a, b) => a - b);
    const trial = { mode, forced, frames, compared: frames / 30, different, zones,
      medianMs: round(costs[Math.floor(frames * .5)]), p95Ms: round(costs[Math.floor(frames * .95)]) };
    trials.push(trial);
    console.log(basename(path), JSON.stringify(trial));
  }
  const transitions = [];
  if (toggle) for (const mode of ['walk', 'run', 'extreme']) {
    cloth.reset();
    cloth.pressure(0);
    humanoid.resetNormalizedPose();
    drive(mode, 0, 0);
    springBoneManager?.reset();
    cloth.sample();
    const frames = mode === 'extreme' ? 240 : 120;
    const row = { mode, frames, pressed: 0, released: 0, peakDepthMm: 0 };
    for (let i = 1; i <= frames; ++i) {
      drive(mode, i);
      cloth.sample();
      // Press and release while paused. Do not move the skeleton, settle
      // springs or reset contact history between the two actions.
      for (const strength of [1, 0]) {
        cloth.pressure(strength);
        for (const s of cloth.sample().stats) {
          row[strength ? 'pressed' : 'released'] += s.after;
          row.peakDepthMm = Math.max(row.peakDepthMm, s.depthMm);
        }
      }
    }
    cloth.reset();
    restored();
    transitions.push(row);
    console.log(basename(path), 'remaining after toggles', JSON.stringify(row));
  }
  results.push({ file: basename(path), sha256: createHash('sha256').update(bytes).digest('hex'), trials, transitions });
}
if (out) await writeFile(out, JSON.stringify({ hz, results }, null, 2) + '\n');
if (strict) for (const rig of results) for (const trial of rig.trials) {
  for (const [zone, stats] of Object.entries(trial.zones))
    assert.equal(stats.shownPairs, 0, rig.file + ' ' + trial.mode + ' unresolved contacts in ' + zone);
}
if (strict) for (const rig of results) for (const row of rig.transitions) {
  assert.equal(row.pressed + row.released, 0, rig.file + ' ' + row.mode + ' pressure switch left unresolved contacts');
}
