// Check a real export against the source without importing the editor.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import validator from 'gltf-validator';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { exportGarmentVRM } from '../packages/secondary-motion/vrm-garment.mjs';
import { attachCloth, poseAvatar } from '../packages/secondary-motion/vrm-player.mjs';

const [input, output, report] = process.argv.slice(2);
assert(input && output, 'Supply an original and a portable VRM');
const bytes = await readFile(output), source = await readFile(input);
const { doc, data } = readGLB(bytes);
const original = readGLB(source);
const profile = doc.extras?.araCloth;
assert.equal(profile?.version, 1);
assert.deepEqual(data, original.data);
assert.deepEqual(Buffer.from(exportGarmentVRM(source, profile)), bytes);
assert.deepEqual(Buffer.from(exportGarmentVRM(bytes, profile)), bytes, 'Export must be idempotent');
const expected = structuredClone(original.doc);
expected.extras = { ...expected.extras, araCloth: profile };
const key = 'VRMC_springBone';
const springs = d => d.extensions[key];
if (springs(doc)) {
  // Additional support nodes are colliders only. Keep all joint parameters,
  // original colliders and groups in place, including unrelated chains.
  const { springs: chains, colliders = [], colliderGroups = [] } = springs(doc);
  const base = springs(expected);
  assert.deepEqual(colliders.slice(0, base.colliders?.length ?? 0), base.colliders ?? []);
  assert.deepEqual(colliderGroups.slice(0, base.colliderGroups?.length ?? 0), base.colliderGroups ?? []);
  for (const group of colliderGroups) for (const c of group.colliders) assert(colliders[c]);
  for (const c of colliders) assert(doc.nodes[c.node]);
  assert.equal(chains.length, base.springs.length);
  for (const [i, chain] of chains.entries()) {
    const { colliderGroups: refs, ...other } = chain;
    const { colliderGroups: old, ...prior } = base.springs[i];
    assert.deepEqual(other, prior);
    for (const group of refs ?? []) assert(colliderGroups[group]);
  }
  expected.extensions[key] = springs(doc);
}
assert.deepEqual(doc, expected, 'Unrelated VRM fields changed');
const { issues } = await validator.validateBytes(bytes, { maxIssues: 100 });
assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.slice(0, 4)));
const validation = { errors: issues.numErrors, warnings: issues.numWarnings,
  warningCodes: [...new Set(issues.messages.filter(x => x.severity === 1).map(x => x.code))] };

delete doc.images;
delete doc.textures;
doc.materials = (doc.materials ?? []).map(({ name }) => ({ name }));
const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
const gltf = await loader.parseAsync(writeGLB(doc, data).buffer, '');
const { vrm } = gltf.userData;
const initial = vrm.update;
const json = gltf.parser.json, errors = [];
const attach = () => attachCloth(gltf, { onError: e => errors.push(String(e)) });
for (const malformed of [undefined, { version: 2 }, { ...profile, panels: [] },
  { ...profile, panels: profile.panels.map(p => ({ ...p, thickness: 1e20 })) },
  { ...profile, panels: profile.panels.map(p => ({ ...p, triangles: [0,2,-1] })) }]) {
  json.extras.araCloth = malformed;
  assert.equal(attach(), null);
  assert.equal(vrm.update, initial);
}
assert.equal(errors.length, 3);
json.extras.araCloth = profile;
const positions = new Map();
vrm.scene.traverse(o => {
  const a = o.geometry?.attributes?.position;
  if (a && !positions.has(a)) positions.set(a, a.array.slice());
});
const cloth = attach();
assert(cloth && attach() === cloth);
assert.deepEqual(cloth.zones, profile.panels.map(p => p.zone));
const trials = [];
for (const mode of ['walk','run','extreme']) {
  cloth.reset();
  vrm.humanoid.resetNormalizedPose();
  poseAvatar(vrm.humanoid, 0);
  vrm.update(0);
  cloth.reset();
  vrm.springBoneManager?.reset();
  const frames = mode === 'extreme' ? 240 : 120;
  let before = 0, after = 0, peakMm = 0;
  for (let t = 1; t <= frames; t++) {
    poseAvatar(vrm.humanoid, t / 60, 0, undefined, mode);
    vrm.update(1 / 60);
    assert.ok(cloth.active && cloth.last);
    const state = cloth.last;
    for (const zone of state.stats) {
      before += zone.before; after += zone.after;
      peakMm = Math.max(peakMm, zone.correctionMm);
    }
    if (!(t % 30)) {
      const capture = () => {
        const hash = createHash('sha256');
        for (const attr of positions.keys()) hash.update(attr.array);
        vrm.scene.traverse(o => { if (o.isBone) hash.update(new Float64Array(o.matrixWorld.elements)); });
        return hash.digest('hex');
      };
      const on = capture();
      cloth.show(false);
      const off = capture();
      cloth.show(true);
      assert.equal(cloth.last, state);
      assert.equal(capture(), on);
      if (state.stats.some(s => s.correctionMm > .01)) assert.notEqual(off, on);
    }
  }
  assert.equal(after, 0, 'Unresolved contact in ' + mode);
  trials.push({ mode, frames, before, after, peakMm });
}
cloth.dispose();
cloth.dispose();
assert.equal(vrm.update, initial);
for (const [attr, a] of positions) assert.deepEqual(attr.array, a);
vrm.update(1 / 60);
assert.equal(errors.length, 3);
const result = { sha256: createHash('sha256').update(bytes).digest('hex'), validation, zones: cloth.zones,
  originalBytes: source.byteLength, exportedBytes: bytes.byteLength, binaryUnchanged: true,
  originalColliders: springs(original.doc)?.colliders?.length ?? 0,
  exportedColliders: springs(doc)?.colliders?.length ?? 0, restored: true, trials };
console.log(JSON.stringify(result));
if (report) await writeFile(report, JSON.stringify(result, null, 2) + '\n');
