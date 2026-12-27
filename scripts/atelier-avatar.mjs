// Prepare the authored Camelia example for live VRM tracking without baking
// its six demonstration clips into a second, competing animation system.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { readGLB, writeGLB, withSprings } from '../packages/secondary-motion/binary.mjs';
import { exportVRM } from '../src/export/vrm.ts';

const [source = 'examples/atelier/modelo/Aster-fisica.glb', output = 'out/atelier-avatar',
  report = 'examples/atelier/modelo/Aster-fisica.json'] = process.argv.slice(2);
for (const file of ['Aster.glb', 'Aster.vrm']) assert.notEqual(resolve(source), resolve(output, file));
async function motionSource() {
  if (source === '--from-base') {
    const { dynamicModel } = await import('../examples/atelier/src/dinamica.mjs');
    // Feed the motion pass directly into the converter. The comparison
    // viewer and the published report under examples/ remain independent.
    return dynamicModel(await readFile('examples/atelier/modelo/Atelier.glb'));
  }
  return { glb: await readFile(source), report: JSON.parse(await readFile(report, 'utf8')) };
}
const { glb: input, report: { groups, sha256 } } = await motionSource();
assert.equal(createHash('sha256').update(input).digest('hex'), sha256,
  'Expected the Aster-fisica.glb that matches the motion report');
const { doc, data } = readGLB(input);
const { nodes, accessors, bufferViews } = doc;
const [skin] = doc.skins;
const [mesh] = doc.meshes;
const { joints } = skin;
const lookup = name => {
  const id = nodes.findIndex(n => n.name === name);
  assert(joints.includes(id), 'Missing Atelier joint ' + name);
  return id;
};

// Ara emits one shared stream for the seven materials. The morphs are sparse
// and confined to the face. Check these assumptions before rebinding.
function stream(id, width, type = Float32Array) {
  const a = accessors[id], view = bufferViews[a.bufferView];
  assert(view && !view.byteStride && !a.sparse);
  assert.equal(a.componentType, type === Uint16Array ? 5123 : 5126);
  assert.equal(a.type, width === 16 ? 'MAT4' : 'VEC' + width);
  assert((a.byteOffset ?? 0) + a.count * width * type.BYTES_PER_ELEMENT <= view.byteLength);
  return new type(data.buffer, data.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * width);
}
const { attributes, targets } = mesh.primitives[0];
for (const primitive of mesh.primitives) {
  assert.deepEqual(primitive.attributes, attributes);
  assert.deepEqual(primitive.targets, targets);
}
const pos = stream(attributes.POSITION, 3);
const normal = stream(attributes.NORMAL, 3);
const slots = stream(attributes.JOINTS_0, 4, Uint16Array);
const weights = stream(attributes.WEIGHTS_0, 4);
const inverse = stream(skin.inverseBindMatrices, 16);
const rest = new Map(joints.map((id, i) => [id, new Matrix4().fromArray(inverse, i * 16).invert()]));
const bind = new Map();
const constraints = [];

// Repose the mesh and inverse binds together. Change only the local arm and
// forearm rotations. Siblings follow the fractions in garments/sleeves.ts.
function visit(id, parent) {
  const node = nodes[id];
  assert(!node.matrix && !node.scale);
  const local = new Quaternion(...(node.rotation ?? [0, 0, 0, 1])).normalize();
  if (/^(Left|Right)(Fore)?Arm$/.test(node.name)) {
    const direction = new Vector3(0, 1, 0).applyQuaternion(local);
    const target = new Vector3(node.name.startsWith('Left') ? 1 : -1, 0, 0)
      .transformDirection(parent.clone().invert());
    local.premultiply(new Quaternion().setFromUnitVectors(direction, target));
    node.rotation = local.toArray();
  }
  if (/^(Left|Right)(Mantle|Sleeve)$/.test(node.name)) {
    const mantle = node.name.endsWith('Mantle');
    const source = lookup(node.name.replace(/Mantle|Sleeve/, mantle ? 'Arm' : 'ForeArm'));
    assert(bind.has(source), 'Expected the driver before its helper');
    const weight = mantle ? 0.63 : 0.5;
    local.slerp(new Quaternion(...nodes[source].rotation), weight);
    node.rotation = local.toArray();
    constraints.push({ id, source, weight });
  }
  const world = parent.clone().multiply(new Matrix4().makeRotationFromQuaternion(local)
    .setPosition(...node.translation));
  bind.set(id, world);
  for (const child of node.children ?? []) visit(child, world);
}
visit(skin.skeleton, new Matrix4());
assert.equal(bind.size, joints.length);
assert.equal(constraints.length, 4);
const transforms = joints.map((id, i) => {
  const world = bind.get(id);
  const delta = world.clone().multiply(new Matrix4().fromArray(inverse, 16 * i));
  if (delta.elements.every((v, k) => Math.abs(v - (k % 5 ? 0 : 1)) < 1e-6)) return null;
  world.clone().invert().toArray(inverse, 16 * i);
  return delta;
});

// The physical tip of a skirt panel should coincide with its bottom folds.
// For shorter pieces use the weighted direction and authored strand length.
const tips = new Map();
for (const id of joints) {
  if (/^(Hair|Gem|Cloth|Hem)/.test(nodes[id].name)) tips.set(id, { sum: new Vector3(), weight: 0 });
}
const changed = new Set();
const point = new Vector3(), dir = new Vector3(), tmp = new Vector3();
const min = new Vector3(Infinity, Infinity, Infinity), max = min.clone().negate();
for (let i = 0; i < pos.length / 3; i++) {
  point.setScalar(0);
  dir.setScalar(0);
  for (let k = i * 4; k < i * 4 + 4; k++) {
    const w = weights[k];
    if (!w) continue;
    const delta = transforms[slots[k]];
    tmp.fromArray(pos, i * 3);
    const root = joints[slots[k]], tip = tips.get(root);
    if (tip && (!nodes[root].name.startsWith('Hem') || tmp.y < 0.87)) {
      tip.sum.addScaledVector(tmp, w);
      tip.weight += w;
    }
    if (delta) {
      changed.add(i);
      tmp.applyMatrix4(delta);
    }
    point.addScaledVector(tmp, w);
    tmp.fromArray(normal, i * 3);
    if (delta) tmp.transformDirection(delta);
    dir.addScaledVector(tmp, w);
  }
  if (changed.has(i)) {
    point.toArray(pos, i * 3);
    dir.normalize().toArray(normal, i * 3);
  }
  point.fromArray(pos, i * 3);
  min.min(point);
  max.max(point);
}
Object.assign(accessors[attributes.POSITION], { min: min.toArray(), max: max.toArray() });
for (const { POSITION } of targets) {
  const { count, indices } = accessors[POSITION].sparse;
  assert.equal(indices.componentType, 5125);
  const start = (indices.byteOffset ?? 0) + (bufferViews[indices.bufferView].byteOffset ?? 0);
  const ids = new Uint32Array(data.buffer, data.byteOffset + start, count);
  assert(!ids.some(i => changed.has(i)), 'A morph extends into the rebound sleeves');
}

// The clip samplers follow the inverse binds in the accessor table. The actual
// bytes need repacking because the latest binds were appended after the clips.
assert(doc.animations.every(clip => clip.samplers.every(({ input, output }) =>
  input > skin.inverseBindMatrices && output > skin.inverseBindMatrices)));
delete doc.animations;
doc.accessors = accessors.slice(0, skin.inverseBindMatrices + 1);
doc.bufferViews = bufferViews.slice(0, accessors[skin.inverseBindMatrices].bufferView + 1);
const chunks = [];
let offset = 0;
for (const view of doc.bufferViews) {
  const start = view.byteOffset ?? 0;
  chunks.push(data.subarray(start, start + view.byteLength));
  view.byteOffset = offset;
  offset += view.byteLength;
  const padding = (4 - offset % 4) % 4;
  if (padding) chunks.push(new Uint8Array(padding));
  offset += padding;
}
doc.buffers[0].byteLength = offset;
mesh.weights.fill(0);
const glb = writeGLB(doc, new Uint8Array(), chunks);

const metadata = {
  name: 'Aster', author: 'nglmercer',
  thirdPartyLicenses: await readFile('examples/atelier/licenses/MakeHuman-CMU.txt', 'utf8'),
};
const avatar = readGLB(exportVRM(glb, metadata));
avatar.doc.extensionsUsed.push('VRMC_node_constraint');
for (const { id, source, weight } of constraints) {
  avatar.doc.nodes[id].extensions = {
    VRMC_node_constraint: { specVersion: '1.0', constraint: { rotation: { source, weight } } },
  };
}

// One sphere on the centreline of a pleat misses the inward folds. Give
// each tip the clearance of its particular sector, leaving 0.1 mm free travel
// before contacting either thigh. Distances are measured in the leg frame.
const thighRadius = 0.073;
const thighs = ['LeftUpLeg', 'RightUpLeg'].map(name => rest.get(lookup(name)).clone().invert());
function panelRadius(tip) {
  const distance = thighs.map(frame => {
    const p = tip.clone().applyMatrix4(frame);
    p.y -= Math.max(0.02, Math.min(0.35, p.y));
    return p.length();
  });
  const radius = Math.min(...distance) - thighRadius - 0.0001;
  assert(radius > 0 && radius < 0.1, 'Unexpected skirt fit');
  return radius;
}
const chains = [];
for (const [id, { sum, weight }] of tips) {
  const { name } = nodes[id];
  assert(weight > 0 && !nodes[id].children?.length, 'Expected a weighted terminal joint ' + name);
  const hem = name.startsWith('Hem');
  const hair = name.startsWith('Hair'), gem = name.startsWith('Gem');
  const direction = sum.divideScalar(weight).applyMatrix4(rest.get(id).clone().invert());
  if (hem) {
    // Probe halfway across the flare at full drop. A tip on the outside
    // edge points too far along the contact normal, so the solver's final
    // length correction can push it back into a thigh on sudden stops.
    const matrix = rest.get(id);
    const pivot = new Vector3().setFromMatrixPosition(matrix);
    direction.applyMatrix4(matrix).sub(pivot).multiply(new Vector3(0.5, 1, 0.5));
    direction.add(pivot).applyMatrix4(matrix.clone().invert());
  } else direction.setLength(groups[name].length);
  const tipName = name + '_tip';
  const end = avatar.doc.nodes.push({ name: tipName, translation: direction.toArray() }) - 1;
  avatar.doc.nodes[id].children = [end];
  const settings = hem
    ? { preset: 'cloth', colliders: ['left thigh', 'right thigh'], stiffness: 2.35, dragForce: 0.56, hitRadius: panelRadius(direction.clone().applyMatrix4(rest.get(id))) }
    : hair || gem
      ? { preset: gem ? 'pendant' : name === 'HairFringe' ? 'fringe' : 'hair', colliders: ['head'] }
      : { preset: 'cloth', colliders: ['chest'] };
  chains.push({ name: hem ? 'Skirt_' + name : name, joints: [name, tipName], gravityPower: 0, ...settings });
}
assert.equal(chains.length, 34);
const colliders = [
  { name: 'head', bone: 'Head', offset: [0, 0.036, -0.02], radius: 0.069 },
  { name: 'chest', bone: 'Spine2', offset: [0, 0.07, 0], tail: [0, 0.15, 0], radius: 0.053 },
  ...['Left', 'Right'].map(side => ({
    name: side.toLowerCase() + ' thigh', bone: side + 'UpLeg',
    offset: [0, 0.02, 0], tail: [0, 0.35, 0], radius: thighRadius,
  })),
];
const vrm = withSprings(writeGLB(avatar.doc, avatar.data), { chains, colliders });
await mkdir(output, { recursive: true });
await writeFile(join(output, 'Aster.glb'), glb);
await writeFile(join(output, 'Aster.vrm'), vrm);
console.log({ glb: glb.length, vrm: vrm.length, springs: chains.length, rebound: changed.size });
