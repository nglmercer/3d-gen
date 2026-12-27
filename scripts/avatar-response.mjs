/**
 * Measure VRM 1.0 spring response against the identical humanoid pose with
 * springs locked in their settled orientation. No renderer or webcam required.
 *
 * node scripts/avatar-response.mjs [--out motion.json] [--profile zones.json] avatar.vrm ...
 * Optional profile keyed by basename, e.g.
 * {"avatar.vrm":{"zones":{"hem":{"chains":["segment1","segment2"]}},
 *                "anchors":["Pin"],"maxOverlapMm":1}}
 * A zone can also specify a skinned mesh by "mesh". Default: one zone per spring.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { Vector3 } from 'three';
import sharp from 'sharp';
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';
import { readGLB } from '../packages/secondary-motion/binary.mjs';

globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async blob => {
  const { data, info } = await sharp(await blob.arrayBuffer()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height, close() {} };
};
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { VRMLoaderPlugin } = await import('@pixiv/three-vrm');

const mm = n => +n.toFixed(4);
const point = (mesh, index, v) => mesh.getVertexPosition(index, v).applyMatrix4(mesh.matrixWorld);

const hz = 60, warmup = 120, gesture = 120, recovery = 180, finalWindow = 15, sampleStride = 3;
const { values, positionals } = parseArgs({
  options: { out: { type: 'string' }, profile: { type: 'string' } }, allowPositionals: true,
});
assert.ok(positionals.length, 'Specify at least one VRM file');
const profiles = values.profile && JSON.parse(await readFile(values.profile, 'utf8'));
const results = [];
for (const file of positionals) {
  const name = basename(file);
  if (profiles) assert.ok(Object.hasOwn(profiles, name), 'Missing profile for ' + name);
  const bytes = await readFile(file);
  const response = await measure(bytes, profiles?.[name] ?? {});
  results.push({ name, sha256: createHash('sha256').update(bytes).digest('hex'), ...response });
}
const ok = results.every(r => !r.failures.length);
const json = JSON.stringify({ ok, hz, warmup, gesture, recovery, finalWindow, sampleStride, results }, null, 2);
if (values.out) await writeFile(values.out, json + '\n');
console.log(json);
if (!ok) process.exitCode = 1;

function drive(avatar, frame) {
  poseAvatar(avatar.humanoid, frame / hz);
  avatar.update(1 / hz);
  avatar.scene.updateMatrixWorld(true);
}

function selectVertices(meshes, bones, name, anchor) {
  const points = [];
  for (const { mesh, indices } of meshes) {
    if (name && mesh.name !== name) continue;
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const active = mesh.skeleton.bones.map(b => bones.has(b));
    for (const index of indices) {
      let driven = false;
      for (let j = 0; j < 4; j++) {
        if (skinWeight.getComponent(index, j) > 0 && active[skinIndex.getComponent(index, j)]) driven = true;
      }
      if (anchor && driven) throw Error(name + ': spring weights on fixed anchor');
      if (driven || anchor) points.push({ mesh, index, live: new Vector3() });
    }
  }
  return points;
}

async function measure(bytes, { zones, anchors = [], maxOverlapMm = Infinity }) {
  const { doc } = readGLB(bytes);
  assert.ok(!doc.images?.some(i => i.uri), 'Use embedded images only');
  const springs = doc.extensions?.VRMC_springBone?.springs;
  assert.ok(springs?.length && doc.extensions.VRMC_vrm?.specVersion === '1.0', 'Expected VRM 1.0 with springs');
  const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
  const { userData: { vrm }, parser } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  const joints = [...vrm.springBoneManager.joints];
  const meshes = [];
  vrm.scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    // A primitive can share position buffers with other materials.
    const { index, attributes } = mesh.geometry;
    const indices = index ? [...new Set(index.array)] : Array.from({ length: attributes.position.count }, (_, i) => i);
    meshes.push({ mesh, indices });
  });
  const chains = new Map();
  for (const [i, spring] of springs.entries()) {
    const name = spring.name || 'spring-' + i;
    const bones = await Promise.all(spring.joints.map(j => parser.getDependency('node', j.node)));
    const active = joints.filter(j => bones.includes(j.bone));
    assert.equal(active.length, bones.length - 1, name + ': missing spring joints');
    assert.ok(active.length && !chains.has(name), name + ': empty or duplicate chain');
    chains.set(name, { name, bones, active, tip: bones.at(-1), liveTip: new Vector3(), tipPeakMm: 0 });
  }
  zones ??= Object.fromEntries([...chains.keys()].map(name => [name, { chains: [name] }]));
  const groups = [];
  const allBones = new Set([...chains.values()].flatMap(c => c.bones));
  for (const [name, spec] of Object.entries(zones)) {
    const selected = spec.chains.map(key => {
      assert.ok(chains.has(key), 'Missing spring ' + key);
      return chains.get(key);
    });
    const bones = new Set(selected.flatMap(c => c.bones));
    const points = selectVertices(meshes, bones, spec.mesh, false);
    const active = selected.flatMap(c => c.active);
    groups.push({ name, points, active, selected, anchor: false });
  }
  for (const name of anchors) {
    const points = selectVertices(meshes, allBones, name, true);
    assert.ok(!Object.hasOwn(zones, name), name + ': anchor conflicts with zone');
    groups.push({ name, points, active: [], selected: [], anchor: true });
  }
  assert.ok(Object.keys(zones).length, 'No motion zones requested');
  for (const group of groups) {
    assert.ok(group.points.length, group.name + ': no matching skinned vertices');
    group.stats = {
      vertices: group.points.length, anchor: group.anchor, peakMm: 0, peakRmsMm: 0, gesturePeakMm: 0, residualMm: 0,
      tipPeakMm: 0, overlapMm: 0, collisionChecks: 0,
    };
  }
  // Initialize any constrained parent transforms before seeding the solver.
  drive(vrm, 0);
  vrm.springBoneManager.reset();
  for (let i = 0; i < warmup; i++) drive(vrm, 0);
  const tips = new Set(groups.flatMap(g => g.selected));
  const locks = joints.map(({ bone }) => ({ bone, rest: bone.quaternion.clone(), live: bone.quaternion.clone() }));
  const tmp = new Vector3(), normal = new Vector3();
  for (let frame = 1; frame <= gesture + recovery; frame++) {
    drive(vrm, frame <= gesture ? frame : 0);
    for (const { active, stats } of groups) {
      // Residual penetration of the solved joint tails against their assigned
      // VRM colliders. This does not test cloth triangle self-intersection.
      for (const joint of active) {
        tmp.setFromMatrixPosition(joint.child.matrixWorld);
        for (const { colliders } of joint.colliderGroups) {
          for (const c of colliders) {
            const gap = c.shape.calculateCollision(c.colliderMatrix, tmp, joint.settings.hitRadius, normal);
            stats.overlapMm = Math.max(stats.overlapMm, -gap * 1000);
            stats.collisionChecks++;
          }
        }
      }
    }
    const final = frame > gesture + recovery - finalWindow;
    if (!final && frame % sampleStride !== 0) continue;
    for (const { tip, liveTip } of tips) liveTip.setFromMatrixPosition(tip.matrixWorld);
    for (const { points } of groups) {
      for (const p of points) point(p.mesh, p.index, p.live);
    }
    // Change only the spring rotations. Never advance the solver while locked.
    for (const { bone, rest, live } of locks) {
      live.copy(bone.quaternion);
      bone.quaternion.copy(rest);
      bone.updateMatrix();
    }
    vrm.scene.updateMatrixWorld(true);
    for (const chain of tips) {
      const d = chain.liveTip.distanceTo(tmp.setFromMatrixPosition(chain.tip.matrixWorld)) * 1000;
      chain.tipPeakMm = Math.max(chain.tipPeakMm, d);
    }
    for (const { points, stats } of groups) {
      let sum = 0;
      for (const p of points) {
        const distance = p.live.distanceTo(point(p.mesh, p.index, tmp)) * 1000;
        stats.peakMm = Math.max(stats.peakMm, distance);
        if (frame <= gesture) stats.gesturePeakMm = Math.max(stats.gesturePeakMm, distance);
        if (final) stats.residualMm = Math.max(stats.residualMm, distance);
        sum += distance ** 2;
      }
      stats.peakRmsMm = Math.max(stats.peakRmsMm, Math.sqrt(sum / points.length));
    }
    for (const { bone, live } of locks) {
      bone.quaternion.copy(live);
      bone.updateMatrix();
    }
    vrm.scene.updateMatrixWorld(true);
  }
  const failures = [];
  for (const { name, stats: s, selected } of groups) {
    for (const chain of selected) {
      if (chain.tipPeakMm < .05) failures.push(chain.name + ': static tip');
      s.tipPeakMm = Math.max(s.tipPeakMm, chain.tipPeakMm);
    }
    if (!Object.values(s).every(v => typeof v === 'boolean' || Number.isFinite(v))) failures.push(name + ': non-finite response');
    if (s.anchor && s.peakMm > .01) failures.push(name + ': anchor drift');
    if (!s.anchor && (s.gesturePeakMm < .05 || s.peakMm > 300)) failures.push(name + ': missing or excessive motion');
    if (s.residualMm > Math.max(.1, s.peakMm * .05)) failures.push(name + ': did not settle');
    if (!s.anchor && Number.isFinite(maxOverlapMm) && !s.collisionChecks) failures.push(name + ': missing colliders');
    if (s.overlapMm > maxOverlapMm) failures.push(name + ': collider penetration');
    for (const k of Object.keys(s)) if (k.endsWith('Mm')) s[k] = mm(s[k]);
    s.chainTipsMm = Object.fromEntries(selected.map(c => [c.name, mm(c.tipPeakMm)]));
  }
  return { springs: chains.size, joints: joints.length, zones: Object.fromEntries(groups.map(g => [g.name, g.stats])), failures };
}
