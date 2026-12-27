// Run with node --import tsx in the prepared Ara checkout. This reproduces the
// viewer's SkirtLegs input directly from the GLB and its matching data file.
import { panelAt } from '../src/panel.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
const dir = import.meta.dirname;
const bytes = readFileSync(resolve(dir, '../modelo/Atelier.glb'));
const { hang: encoded, ...info } = JSON.parse(
  readFileSync(resolve(dir, '../modelo/Atelier.ara-cloth.json'), 'utf8'),
);
assert.equal(info.sha256, createHash('sha256').update(bytes).digest('hex'));
assert(info.sharedHem);
const require = createRequire(resolve('package.json'));
const THREE = await import(pathToFileURL(resolve(dirname(require.resolve('three')), 'three.module.js')).href);
const { GLTFLoader } = await import(
  pathToFileURL(require.resolve('three/addons/loaders/GLTFLoader.js')).href
);
const { SkirtLegs } = await import(pathToFileURL(resolve('src/three/skirt-legs.ts')).href);
const loader = new GLTFLoader();
loader.register((parser) => ({
  name: 'measure_geometry',
  loadMaterial(i) {
    const mat = new THREE.MeshBasicMaterial();
    mat.name = parser.json.materials[i].name;
    return Promise.resolve(mat);
  },
}));
const { scene, animations } = await loader.parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  '',
);
let dress;
scene.traverse((o) => {
  if (o.isSkinnedMesh && o.material.name === 'Dress') dress = o;
});
assert(dress);
const g = dress.geometry,
  a = g.attributes,
  ids = new Set(g.index.array);
const panel = Array.from(ids).filter(
  (i) => panelAt(a.uv.getX(i),a.uv.getY(i)) === 82,
);
assert.equal(panel.length, 419 * 62, 'Check the garment atlas and panel layout');
const packed = inflateSync(Buffer.from(encoded, 'base64'));
const hang = new Float32Array(packed.buffer, packed.byteOffset, packed.byteLength / 4);
assert.equal(hang.length, a.position.count);
assert.deepEqual(
  info.rig.bones.map((b) => b.name),
  dress.skeleton.bones.map((b) => b.name),
);
g.setAttribute('hang', new THREE.BufferAttribute(hang, 1));
const run = animations.find((clip) => clip.name === 'Run');
assert(run.duration > 0.71);
const round = (x) => Number((x * 1000).toFixed(7));
const peak = (a, b) => {
  let max = 0;
  for (let j = 0; j < a.length; j += 3)
    max = Math.max(max, Math.hypot(a[j] - b[j], a[j + 1] - b[j + 1], a[j + 2] - b[j + 2]));
  return round(max);
};
function track(times) {
  const solver = SkirtLegs.for({
    ...info,
    mesh: {
      materials: [{ sharedHem: info.sharedHem }],
      hang,
      positions: a.position.array,
      joints: a.skinIndex.array,
      weights: a.skinWeight.array,
      groups: [{ material: 0, indices: g.index.array }],
    },
  });
  assert(solver);
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(run).reset().play();
  const plain = new Float64Array(panel.length * 3),
    corrected = new Float64Array(panel.length * 3);
  const tmp = new THREE.Vector3();
  let previous;
  let approach;
  for (const t of times) {
    assert(t >= 0 && t < run.duration);
    // Assign the exact same final animation sample regardless of the previous one.
    // Evaluate the full panel at every step, including the approach and the hold.
    action.time = t;
    mixer.update(0);
    scene.updateMatrixWorld(true);
    dress.skeleton.update();
    let j = 0;
    for (const i of panel) {
      dress.getVertexPosition(i, tmp).toArray(plain, j);
      solver.getVertexPosition(dress, i, tmp).toArray(corrected, j);
      j += 3;
    }
    if (previous) approach = peak(previous, corrected);
    previous = corrected.slice();
  }
  const bones = dress.skeleton.boneMatrices.slice();
  mixer.stopAllAction();
  solver.dispose();
  return { plain, corrected, bones, approach };
}
const rows = [];
for (const frame of [12, 21]) {
  const t = frame / 30,
    direct = track([t]);
  const tracks = {
    ascending: [t - 5 / 30, t - 4 / 30, t - 3 / 30, t - 2 / 30, t - 1 / 30, t],
    descending: [Math.min(run.duration - 0.0001, t + 0.03), t + 0.02, t + 0.01, t],
    jump: [0.6, 0.2, 0.5, 0.15, t],
    held: [t - 0.1, ...Array(8).fill(t)],
  };
  for (const [history, times] of Object.entries(tracks)) {
    const sample = track(times);
    assert.deepEqual(sample.bones, direct.bones);
    const glb = peak(direct.plain, sample.plain);
    const cpu = peak(direct.corrected, sample.corrected);
    rows.push({
      t,
      history,
      times,
      approachMaxMm: sample.approach,
      glbMaxVsDirectMm: glb,
      araMaxVsDirectMm: cpu,
      araVsGlbMaxMm: peak(direct.corrected, direct.plain),
    });
    if (history !== 'held') assert(sample.approach > 0.01);
  }
}
const result = {
  sha256: info.sha256,
  three: THREE.REVISION,
  clip: run.name,
  panel: 82,
  vertices: panel.length,
  method:
    'Direct sample vs different pose histories ending at identical joint matrices. Distances in mesh space. SkirtLegs CPU, no GPU readback. Held means repeated evaluation of one pose. No wall-clock integration.',
  rows,
};
console.table(rows.map(({ times, ...row }) => row));
assert(rows.every((r) => r.araVsGlbMaxMm > 0));
const output = resolve(dir, 'trayectoria.json');
const json = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) assert.equal(readFileSync(output, 'utf8'), json);
else writeFileSync(output, json);
