// Aster's optional secondary motion pass. Keep the five original actions and
// their time samples intact. The result is portable glTF with ordinary skinning.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { solveHinge, gust, response } from './resorte.mjs';
import { hairGroups } from './mechones.mjs';
import { clothGroups } from './vuelo.mjs';

const require = createRequire(new URL('../visor/package.json', import.meta.url));
const threeURL = pathToFileURL(resolve(require.resolve('three'), '../three.module.js'));
const { Vector3: V, Matrix4: M, Quaternion: Q } = await import(threeURL.href);
const dir = resolve(import.meta.dirname, '../modelo');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const round = (x) => Number(x.toFixed(5));
const vec = (xyz) => new V(...xyz);
const rotate = (axis, angle) => new Q().setFromAxisAngle(axis, angle);
const unit = new V(1, 1, 1);
const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function openModel(bytes) {
  const start = 28 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20, start - 8));
  const raw = Uint8Array.from(bytes.subarray(start));
  const skin = doc.skins[0];
  const primitives = doc.meshes[0].primitives;
  const attrs = primitives[0].attributes;
  assert.equal(doc.buffers.length, 1);
  for (const p of primitives) assert.deepEqual(p.attributes, attrs);
  const items = (id) => {
    const a = doc.accessors[id],
      b = doc.bufferViews[a.bufferView];
    assert(!a.sparse && !b.byteStride && !a.normalized && b.buffer === 0);
    const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
    return new Type(raw.buffer, (b.byteOffset || 0) + (a.byteOffset || 0), a.count * widths[a.type]);
  };
  const indices = (name) => items(primitives.find((p) => doc.materials[p.material].name === name).indices);
  const bones = skin.joints.map((i) => doc.nodes[i]);
  const data = { bones };
  for (const [key, id] of Object.entries({
    position: 'POSITION',
    normal: 'NORMAL',
    texcoord: 'TEXCOORD_0',
    skinIndex: 'JOINTS_0',
    skinWeight: 'WEIGHTS_0',
  }))
    data[key] = items(attrs[id]);
  return { doc, raw, items, indices, data, skin, attrs };
}

function encoder(doc, raw) {
  const data = [raw];
  let size = raw.byteLength;
  assert.equal(size % 4, 0);
  function append(values) {
    const buffer = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
    assert.equal(buffer.length % 4, 0);
    const view = { buffer: 0, byteOffset: size, byteLength: buffer.length };
    size += buffer.length;
    data.push(buffer);
    return view;
  }
  function add(values, type, bounds = false) {
    const array = Float32Array.from(values);
    assert(array.every(Number.isFinite));
    const view = doc.bufferViews.push(append(array)) - 1;
    const accessor = { bufferView: view, componentType: 5126, type, count: array.length / widths[type] };
    if (bounds) {
      accessor.min = [Math.min(...array)];
      accessor.max = [Math.max(...array)];
    }
    return doc.accessors.push(accessor) - 1;
  }
  function replace(id, array) {
    const a = doc.accessors[id];
    doc.bufferViews[a.bufferView] = append(array);
    a.count = array.length / widths[a.type];
  }
  function finish() {
    doc.buffers[0].byteLength = size;
    let json = Buffer.from(JSON.stringify(doc));
    json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
    const head = Buffer.alloc(20),
      bin = Buffer.alloc(8);
    head.write('glTF');
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(28 + size + json.length, 8);
    head.writeUInt32LE(json.length, 12);
    head.write('JSON', 16);
    bin.writeUInt32LE(size, 0);
    bin.writeUInt32LE(0x004e4942, 4);
    return Buffer.concat([head, json, bin, ...data]);
  }
  return { add, replace, finish };
}

function attach(model, groups, output) {
  const { doc, skin, items, data, attrs } = model;
  const { bones, skinIndex, skinWeight, position } = data;
  const inverse = items(skin.inverseBindMatrices);
  const matrices = Array.from(inverse);
  const used = new Set(),
    names = new Set(bones.map((b) => b.name));
  for (const g of groups) {
    const parent = bones.findIndex((b) => b.name === g.parent);
    assert(parent >= 0 && !names.has(g.name) && g.vertices.length > 0, g.name);
    names.add(g.name);
    const bindInv = new M().fromArray(inverse, parent * 16);
    const pivot = vec(g.pivot).applyMatrix4(bindInv);
    const axis = vec(g.axis).normalize();
    const localAxis = axis.clone().transformDirection(bindInv);
    const child = { name: g.name, translation: pivot.toArray() };
    const node = doc.nodes.push(child) - 1,
      joint = skin.joints.push(node) - 1;
    (bones[parent].children ??= []).push(node);
    const ibm = new M().makeTranslation(-pivot.x, -pivot.y, -pivot.z).multiply(bindInv);
    matrices.push(...ibm.toArray());
    const offset = new V(),
      radial = new V();
    let far = 0,
      dropped = 0,
      affected = 0;
    for (const [v, w] of g.vertices) {
      if (w <= 1e-7) continue;
      assert(w <= 1 && Number.isFinite(w) && Number.isInteger(v) && v >= 0 && 3 * v < position.length, g.name);
      assert(!used.has(v), g.name + ' duplicate vertex ' + v);
      used.add(v);
      const k = v * 4,
        joints = skinIndex.subarray(k, k + 4),
        weights = skinWeight.subarray(k, k + 4);
      const index = joints.indexOf(parent);
      assert(index >= 0 && weights[index] > 0, g.name + ' missing parent ' + v);
      if (w > 1 - 1e-6) joints[index] = joint;
      else {
        let target = -1;
        for (let i = 0; i < 4; i++) if (i !== index && (target < 0 || weights[i] < weights[target])) target = i;
        dropped = Math.max(dropped, weights[target]);
        weights[index] += weights[target];
        joints[target] = joint;
        weights[target] = weights[index] * w;
        weights[index] -= weights[target];
      }
      const r = new V().fromArray(position, 3 * v).sub(vec(g.pivot));
      r.addScaledVector(axis, -axis.dot(r));
      offset.addScaledVector(r, w * w);
      if (r.length() * w > far) {
        radial.copy(r);
        far = r.length() * w;
      }
      affected++;
    }
    assert(affected > 0 && far > 1e-5 && axis.length() > 0.99 && g.length > 0 && g.maxAngle > 0, g.name);
    if (offset.lengthSq() < 1e-9) offset.copy(radial);
    offset.normalize().multiplyScalar(g.length);
    const tangent = axis.clone().cross(offset).normalize();
    Object.assign(g, {
      node,
      joint,
      parentId: skin.joints[parent],
      localAxis,
      far,
      affected,
      dropped,
      tip: offset.clone().add(vec(g.pivot)).applyMatrix4(bindInv),
      tangent: tangent.clone().transformDirection(bindInv),
      restTangentY: tangent.y,
    });
  }
  output.replace(skin.inverseBindMatrices, Float32Array.from(matrices));
  const a = doc.accessors[attrs.POSITION];
  a.min = [Infinity, Infinity, Infinity];
  a.max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i++) {
    a.min[i % 3] = Math.min(a.min[i % 3], position[i]);
    a.max[i % 3] = Math.max(a.max[i % 3], position[i]);
  }
}

// Read the original, evenly sampled Ara keyframes without a browser or textures.
function take(model, action) {
  const { doc, items } = model;
  const times = items(action.samplers[0].input);
  const tracks = new Map();
  for (const c of action.channels) {
    const { input, output, interpolation } = action.samplers[c.sampler];
    assert.equal(input, action.samplers[0].input);
    assert.equal(interpolation, 'LINEAR');
    const values = items(output);
    const n = values.length / times.length;
    const key = c.target.node + '.' + c.target.path;
    tracks.set(key, { values, n, type: doc.accessors[output].type, target: c.target });
  }
  const parents = new Map();
  for (const [p, n] of doc.nodes.entries()) for (const child of n.children ?? []) parents.set(child, p);
  const pose = (k) => {
    const frame = new Map();
    function world(node) {
      if (frame.has(node)) return frame.get(node);
      const rot = tracks.get(node + '.rotation'),
        pos = tracks.get(node + '.translation');
      const q = rot
        ? new Q().fromArray(rot.values, k * 4).normalize()
        : new Q(...(doc.nodes[node].rotation ?? [0, 0, 0, 1]));
      const p = pos ? new V().fromArray(pos.values, k * 3) : vec(doc.nodes[node].translation ?? [0, 0, 0]);
      const m = new M().compose(p, q, unit);
      if (parents.has(node)) m.premultiply(world(parents.get(node)));
      frame.set(node, m);
      return m;
    }
    return world;
  };
  return { tracks, pose, times };
}

function channel(clip, input, output, target) {
  const sampler = clip.samplers.push({ input, output, interpolation: 'LINEAR' }) - 1;
  clip.channels.push({ sampler, target });
}

// Leave the original walking and running supports alone. The extra wind
// study starts from Reference and only ever pushes the supported hem out.
function breeze(model, write, base) {
  const { doc, skin, items, data } = model;
  const seed = take(model, base);
  const matrices = items(skin.inverseBindMatrices);
  const n = 288,
    dt = 1 / 60;
  const times = Array.from({ length: n + 1 }, (_, i) => dt * i);
  const dynamic = write.add(times, 'SCALAR', true);
  const still = write.add([0, times[n]], 'SCALAR', true);
  const clip = { name: 'Breeze', samplers: [], channels: [] };
  const parent = (name) => data.bones.findIndex((b) => b.name === name);
  const axis = (name, v) => vec(v).transformDirection(new M().fromArray(matrices, 16 * parent(name)));
  const headY = axis('Head', [0, 1, 0]),
    headX = axis('Head', [1, 0, 0]);
  const moving = new Map();
  const bell = (t, a, b) => (t > a && t < b ? Math.sin((Math.PI * (t - a)) / (b - a)) ** 2 : 0);
  for (const { type, n: size, values, target } of seed.tracks.values()) {
    const name = doc.nodes[target.node].name;
    const first = Array.from(values.subarray(0, size));
    const hem = /^Hem\d{2}$/.test(name);
    if (target.path !== 'rotation' || (!hem && name !== 'Head' && name !== 'Spine2')) {
      channel(clip, still, write.add([...first, ...first], type), target);
      continue;
    }
    const baseQ = new Q(...first).normalize();
    const keys = [];
    let flow, hinge;
    if (hem) {
      const azimuth = ((Number(name.slice(-2)) - 1) * Math.PI) / 8;
      const x = Math.sin(azimuth),
        z = Math.cos(azimuth);
      hinge = axis('Hips', [-z, 0, x]);
      const load = times.slice(0, n).map((t) => gust(t) * (1.65 - 0.53 * x - 1.04 * z));
      flow = response(load, dt, { frequency: 10.6, damping: 0.51, lower: 0, upper: 0.039 });
    }
    for (const [k, t] of times.entries()) {
      const turn = bell(t, 0.1, 1.84) - 0.79 * bell(t, 1.65, 3.58);
      const q = baseQ.clone();
      if (hem) q.premultiply(rotate(hinge, flow[k]));
      if (name === 'Head')
        q.multiply(rotate(headY, turn * 0.4)).multiply(rotate(headX, 0.086 * bell(t, 0.72, 2.05)));
      if (name === 'Spine2') q.multiply(rotate(axis(name, [0, 1, 0]), 0.042 * turn));
      keys.push(...q.normalize().toArray());
    }
    channel(clip, dynamic, write.add(keys, 'VEC4'), target);
    moving.set(target.node, keys);
  }
  doc.animations.push(clip);
  return { clip, times, seed, moving, dynamic };
}

function solve(model, g, world, dt, clip) {
  const path = world.map((get) => {
    const matrix = get(g.parentId);
    const tip = g.tip.clone().applyMatrix4(matrix);
    const tangent = g.tangent.clone().transformDirection(matrix);
    const gravity = -9.81 * (tangent.y - g.restTangentY);
    return { tip, tangent, gravity };
  });
  return clip === 'Reference' ? Array(world.length + 1).fill(0) : solveHinge(g, path, dt, clip === 'Breeze');
}

export function dynamicModel(bytes) {
  const model = openModel(bytes),
    { doc, raw, indices, data, skin } = model;
  const write = encoder(doc, raw);
  const groups = [
    ...hairGroups({ ...data, indices: indices('Camellia hair') }),
    ...clothGroups({ ...data, indices: indices('Dress') }),
  ];
  const report = { sourceSha256: sha(bytes), groups: {}, clips: {} };
  const original = doc.animations.slice();
  const wind = breeze(
    model,
    write,
    original.find((c) => c.name === 'Reference')
  );
  attach(model, groups, write);
  for (const g of groups)
    report.groups[g.name] = {
      parent: g.parent,
      pivot: g.pivot,
      vertices: g.affected,
      note: g.note,
      mergedWeightMax: round(g.dropped),
      axis: g.axis,
      length: g.length,
      minRad: round(g.minAngle ?? (g.name.startsWith('Cloth') ? -0.12 : -0.85) * g.maxAngle),
      maxRad: round(g.maxAngle),
    };
  for (const clip of doc.animations) {
    let times, world;
    if (clip === wind.clip) {
      times = wind.times;
      // Parent transforms are evaluated on the same clock as the visible breeze.
      const { tracks, pose } = wind.seed;
      for (const [node, keys] of wind.moving) tracks.get(node + '.rotation').values = keys;
      for (const [key, track] of tracks)
        if (!wind.moving.has(Number(key.split('.')[0])) || track.target.path !== 'rotation') {
          const first = Array.from(track.values.slice(0, track.n));
          track.values = times.map(() => first).flat();
        }
      world = times.slice(0, -1).map((_, k) => pose(k));
    } else {
      const input = take(model, clip);
      times = input.times;
      world = Array.from({ length: times.length - 1 }, (_, k) => input.pose(k));
    }
    const dt = times.at(-1) / (times.length - 1),
      input = clip === wind.clip ? wind.dynamic : clip.samplers[0].input;
    const measures = {};
    report.clips[clip.name] = measures;
    const tracks = new Map(groups.map((g) => [g.name, solve(model, g, world, dt, clip.name)]));
    // The two bead strands share a clasp. Combine their torques on the common
    // hinge plane so that independent springs cannot pass through one another.
    const small = tracks.get('GemChain'),
      drop = tracks.get('GemDrop');
    if (small && drop) {
      const common = drop.map((angle, i) => 0.65 * angle + 0.35 * small[i]);
      for (const key of ['GemChain', 'GemDrop']) tracks.set(key, common);
    }
    for (const group of groups) {
      const angles = tracks.get(group.name);
      const keys = angles.flatMap((angle) => rotate(group.localAxis, angle).toArray());
      channel(clip, input, write.add(keys, 'VEC4'), { node: group.node, path: 'rotation' });
      const amplitude = Math.max(...angles.map(Math.abs));
      measures[group.name] = {
        minDeg: round((Math.min(...angles) * 180) / Math.PI),
        maxDeg: round((Math.max(...angles) * 180) / Math.PI),
        travelMm: round(2000 * group.far * Math.sin(amplitude / 2)),
      };
    }
  }
  const glb = write.finish();
  report.sha256 = sha(glb);
  report.joints = skin.joints.length;
  return { glb, report, groups };
}

export async function buildMotion(source) {
  const { glb, report, groups } = dynamicModel(source);
  const { issues } = await require('gltf-validator').validateBytes(new Uint8Array(glb), { maxIssues: 200 });
  report.validation = {
    errors: issues.numErrors,
    warnings: issues.numWarnings,
    codes: [...new Set(issues.messages.map((m) => m.code))],
  };
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.filter((m) => m.severity === 0).slice(0, 2)));
  await writeFile(resolve(dir, 'Aster-fisica.glb'), glb);
  await writeFile(resolve(dir, 'Aster-fisica.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Aster-fisica.glb', glb.length, report.joints, report.validation);
  return { glb, groups };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await buildMotion(await readFile(resolve(dir, 'Atelier.glb')));
