// Exercise the exported tracks and the spring integrator without WebGL.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { openModel } from './dinamica.mjs';
import { response, stepSpring } from './resorte.mjs';

const settings = { frequency: 15, damping: 0.55, lower: -0.09, upper: 0.3 };
const dt = 1 / 60;
assert.deepEqual(response([0, 0], dt, settings), [0, 0, 0]);
for (const [force, stop] of [[1e5, settings.upper], [-1e5, settings.lower]]) {
  let [angle, speed] = stepSpring(0, 0, dt, force, settings);
  assert.equal(angle, stop);
  assert.equal(speed, 0);
  for (let i = 0; i < 120; i++) {
    [angle, speed] = stepSpring(angle, speed, dt, 0, settings);
    assert(angle >= settings.lower && angle <= settings.upper);
  }
  assert(Math.abs(angle) < 1e-6 && Math.abs(speed) < 1e-5);
}
assert.throws(() => response([0, NaN], dt, settings));

const load = file => readFile(new URL('../modelo/' + file, import.meta.url));
const report = JSON.parse(await load('Aster-fisica.json'));
async function checked(file, digest) {
  const bytes = await load(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, file);
  return openModel(bytes);
}
const base = await checked('Atelier.glb', report.sourceSha256);
const model = await checked('Aster-fisica.glb', report.sha256);
const { doc, skin, data, items } = model;
const first = base.skin.joints.length;
const extra = skin.joints.slice(first);
assert.deepEqual(skin.joints.slice(0, first), base.skin.joints);
assert.equal(extra.length, 18);
assert.equal(skin.joints.length, report.joints);
assert.deepEqual(doc.meshes, base.doc.meshes);
assert.deepEqual(doc.materials, base.doc.materials);
assert.deepEqual(data.texcoord, base.data.texcoord);
// Facial deltas can be sparse. Compare the exact index and value blocks, including
// any dense base view, without materializing a full mesh for each expression.
const facialViews = new Set();
for (const p of doc.meshes[0].primitives) {
  assert.deepEqual(items(p.indices), base.items(p.indices));
  for (const target of p.targets ?? []) {
    for (const id of Object.values(target)) {
      const a = doc.accessors[id];
      assert.deepEqual(a, base.doc.accessors[id]);
      if (a.bufferView !== undefined) facialViews.add(a.bufferView);
      if (a.sparse) {
        facialViews.add(a.sparse.indices.bufferView);
        facialViews.add(a.sparse.values.bufferView);
      }
    }
  }
}
assert(facialViews.size > 0);
for (const id of facialViews) {
  const view = doc.bufferViews[id];
  assert.deepEqual(view, base.doc.bufferViews[id]);
  const start = view.byteOffset ?? 0, end = start + view.byteLength;
  assert.deepEqual(model.raw.subarray(start, end), base.raw.subarray(start, end));
}

const counts = new Uint32Array(extra.length);
for (let i = 0; i < data.skinIndex.length; i += 4) {
  let influenced = false, total = 0;
  for (let j = i; j < i + 4; j++) {
    const index = data.skinIndex[j], weight = data.skinWeight[j];
    assert(index < skin.joints.length && weight >= 0 && weight <= 1);
    total += weight;
    if (index >= first && weight > 0) {
      assert(!influenced, 'Overlapping secondary influences');
      counts[index - first]++;
      influenced = true;
    }
  }
  assert(Math.abs(total - 1) < 1e-5, 'Weight sum at vertex ' + i / 4);
  if (!influenced) {
    for (let j = i; j < i + 4; j++) {
      assert.equal(data.skinIndex[j], base.data.skinIndex[j]);
      assert.equal(data.skinWeight[j], base.data.skinWeight[j]);
    }
  }
}
for (const [i, node] of extra.entries()) {
  const name = doc.nodes[node].name;
  assert.equal(counts[i], report.groups[name].vertices, name);
}
const originals = base.doc.animations;
assert.deepEqual(doc.animations.map(c => c.name), [...originals.map(c => c.name), 'Breeze']);
for (const [i, clip] of doc.animations.entries()) {
  const original = originals[i];
  if (original) {
    assert.deepEqual(clip.channels.slice(0, original.channels.length), original.channels);
    assert.deepEqual(clip.samplers.slice(0, original.samplers.length), original.samplers);
    for (const { input, output } of original.samplers) {
      assert.deepEqual(items(input), base.items(input));
      assert.deepEqual(items(output), base.items(output));
    }
  }
  const tracks = new Map();
  for (const { target, sampler } of clip.channels) {
    if (!extra.includes(target.node)) continue;
    const name = doc.nodes[target.node].name, { minRad, maxRad } = report.groups[name];
    const { input, output } = clip.samplers[sampler], q = items(output);
    assert.equal(target.path, 'rotation');
    assert(!tracks.has(name));
    assert.equal(q.length, 4 * items(input).length);
    assert.deepEqual(q.subarray(0, 4), q.subarray(-4), clip.name + ' loop ' + name);
    let peak = 0;
    for (let j = 0; j < q.length; j += 4) {
      const vector = Math.hypot(q[j], q[j + 1], q[j + 2]);
      assert(Math.abs(Math.hypot(vector, q[j + 3]) - 1) < 1e-6);
      peak = Math.max(peak, 2 * Math.atan2(vector, q[j + 3]));
    }
    assert(peak <= Math.max(-minRad, maxRad) + 1e-5, name);
    if (clip.name === 'Reference') assert.equal(peak, 0);
    if (clip.name === 'Run' || clip.name === 'Breeze') assert(peak > 1e-4, name);
    tracks.set(name, q);
  }
  assert.equal(tracks.size, extra.length);
  assert.deepEqual(tracks.get('GemChain'), tracks.get('GemDrop'));
}
console.log('OK. Original tracks and facial shapes preserved. Verified', extra.length,
  'secondary joints in', doc.animations.length, 'actions.');
