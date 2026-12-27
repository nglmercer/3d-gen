import { AnimationMixer, LoopOnce, MathUtils } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { readGLB, writeGLB } from './binary.mjs';
import { createClothMotion } from './cloth-skin.mjs';

const mm = x => +(1000*x).toFixed(5);

// Geometry and animation only. Keep all actual materials in the source
// document, and never load external textures to sample an offline pose.
async function rig(input, adapter, settings) {
  const { doc, data } = readGLB(input);
  if (doc.extensions?.VRMC_vrm) throw Error('Bake cloth on a plain GLB. Use createClothMotion for live VRM.');
  if (doc.images?.some(i => i.uri && !i.uri.startsWith('data:'))) throw Error('Embed the textures first');
  const temporary = { ...doc, materials: doc.materials?.map(({ name }) => ({ name })) };
  delete temporary.images;
  delete temporary.textures;
  const { scene, parser, animations } = await new GLTFLoader().parseAsync(writeGLB(temporary, data).buffer, '');
  scene.updateMatrixWorld(true);
  const setup = adapter(scene);
  const cloth = createClothMotion(setup, settings);
  const mixer = new AnimationMixer(scene);
  function pose(clip, t) {
    if (clip) {
      const action = mixer.clipAction(clip);
      action.setLoop(LoopOnce, 1).play();
      action.clampWhenFinished = true;
      mixer.setTime(t);
    }
    scene.updateMatrixWorld(true);
  }
  return { doc, data, setup, cloth, mixer, pose, parser, animations };
}

function author(doc, data) {
  const parts = [];
  let length = data.length;
  function view(array) {
    const index = doc.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: array.byteLength }) - 1;
    parts.push(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    length += array.byteLength;
    return index;
  }
  function scalar(values, time = false) {
    const a = { bufferView: view(Float32Array.from(values)), componentType: 5126, count: values.length, type: 'SCALAR' };
    if (time) { a.min = [Math.fround(values[0])]; a.max = [Math.fround(values.at(-1))]; }
    return doc.accessors.push(a) - 1;
  }
  function target(count, ids, deltas) {
    const min = [0,0,0], max = [0,0,0], indices = [], values = [];
    if (ids) {
      const order = Array.from(ids.keys()).sort((a,b) => ids[a]-ids[b]);
      for (const i of order) {
        if (!deltas[3*i] && !deltas[3*i+1] && !deltas[3*i+2]) continue;
        indices.push(ids[i]);
        for (let k = 0; k < 3; ++k) {
          const x = Math.fround(deltas[3*i+k]);
          if (!Number.isFinite(x)) throw Error('Invalid cloth morph');
          min[k] = Math.min(min[k], x);
          max[k] = Math.max(max[k], x);
          values.push(x);
        }
      }
    }
    const a = { componentType: 5126, type: 'VEC3', count, min, max };
    if (indices.length) a.sparse = {
      count: indices.length,
      indices: { bufferView: view(Uint32Array.from(indices)), componentType: 5125 },
      values: { bufferView: view(Float32Array.from(values)) },
    };
    else a.bufferView = view(new Float32Array(3*count));
    return { POSITION: doc.accessors.push(a)-1 };
  }
  return { scalar, target, finish() {
    doc.buffers[0].byteLength = length;
    return writeGLB(doc, data, parts);
  } };
}

// A sequence of small, similar displacements usually spans far fewer
// directions than it has frames. Keep an orthogonal basis only where the
// largest remaining per-component error would exceed the requested bound.
function encode(basis, values, error, limit) {
  const residual = Float64Array.from(values);
  const weights = [];
  for (const { vector, norm } of basis) {
    let dot = 0;
    for (let i = 0; i < vector.length; i++) dot += residual[i]*vector[i];
    const w = dot/norm;
    weights.push(w);
    for (let i = 0; i < vector.length; i++) residual[i] -= w*vector[i];
  }
  if (residual.some(x => Math.abs(x) > error)) {
    if (basis.length >= limit) throw Error('Cloth target budget exceeded. Shorten the take or increase the error allowance.');
    let norm = 0;
    for (const x of residual) norm += x*x;
    basis.push({ vector: residual, norm });
    weights.push(1);
  }
  return weights;
}

function frame(states, time, strength = 0) {
  const patches = states.map(({ name, before, after, correction, swept }) => ({
    name, before: before.count, after: after.count, swept, blocked: after.blocked,
    vertexFace: before.vertexFace, edgeEdge: before.edgeEdge,
    depthMm: mm(before.maxDepth), residualMm: mm(after.maxDepth), correctionMm: mm(correction),
  }));
  const sum = k => patches.reduce((n,p) => n + p[k], 0);
  return { time, strength, before: sum('before'), after: sum('after'),
    correctionMm: Math.max(...patches.map(p => p.correctionMm)), patches };
}

// A glTF node has one weights channel per take. A face and a garment may
// share a node. Preserve every existing linear key by sampling both sets
// of tracks at the union of the original and contact timestamps.
function mergeWeights(doc, data, writer, clip, node, base, zeros, take) {
  const channel = clip.channels.find(ch => ch.target.node === node && ch.target.path === 'weights');
  if (!channel && !take) return;
  const frames = take?.weights.map(row => [...row, ...zeros.slice(row.length)]);
  const times = take?.times.map(t => Math.fround(t));
  function read(id) {
    const a = doc.accessors[id], view = doc.bufferViews[a.bufferView];
    if (a.componentType !== 5126 || a.type !== 'SCALAR' || a.sparse || !view || view.byteStride)
      throw Error('Expected dense float animation keys');
    return new Float32Array(data.buffer, data.byteOffset+(view.byteOffset||0)+(a.byteOffset||0), a.count);
  }
  function sample(keys, rows, fallback) {
    if (!keys) return () => fallback;
    let i = 0;
    return t => {
      while (i+1 < keys.length && keys[i+1] <= t) i++;
      if (i === keys.length-1 || t <= keys[i]) return rows[i];
      const u = (t-keys[i])/(keys[i+1]-keys[i]);
      return rows[i].map((x,j) => x+(rows[i+1][j]-x)*u);
    };
  }
  const original = channel && clip.samplers[channel.sampler];
  if (original?.interpolation && original.interpolation !== 'LINEAR')
    throw Error('Use linear morph tracks on the garment node before baking ' + clip.name);
  const oldTimes = original && read(original.input);
  let oldRows;
  if (original) {
    const values = read(original.output);
    if (values.length !== base.length*oldTimes.length) throw Error('Invalid morph weights in ' + clip.name);
    oldRows = Array.from(oldTimes, (_,i) => Array.from(values.subarray(i*base.length,(i+1)*base.length)));
  }
  const union = [...new Set([...(times ?? []), ...(oldTimes ?? [])])].sort((a,b) => a-b);
  const left = sample(oldTimes,oldRows,base), right = sample(times,frames,zeros);
  const output = union.flatMap(t => [...left(t), ...right(t)]);
  const sampler = { input: writer.scalar(union,true), output: writer.scalar(output), interpolation: 'LINEAR' };
  if (!channel) clip.channels.push({ sampler: clip.samplers.push(sampler)-1, target: { node, path: 'weights' } });
  else if (clip.channels.some(ch => ch !== channel && ch.sampler === channel.sampler))
    channel.sampler = clip.samplers.push(sampler)-1;
  else clip.samplers[channel.sampler] = sampler;
}

// A diagnostic pose is static outside the cloth. Split out the untouched
// primitives so they need no blank morph textures in the comparison viewer.
function isolate(doc, mesh, node, index) {
  if (mesh.primitives.length === 1) return;
  const rest = mesh.primitives.filter((_, i) => i !== index);
  mesh.primitives = [mesh.primitives[index]];
  const source = doc.nodes[node];
  const other = { ...source, name: (source.name ?? 'Group') + '_fixed',
    mesh: doc.meshes.push({ primitives: rest }) - 1 };
  delete other.children;
  const copy = doc.nodes.push(other) - 1;
  for (const { children } of doc.nodes) if (children?.includes(node)) children.push(copy);
  for (const { nodes } of doc.scenes) if (nodes?.includes(node)) nodes.push(copy);
}

function recorder(r, { error = 0.000005, maxTargets = 64 }, diagnostic = false) {
  if (!Number.isFinite(error) || error < 0 || !Number.isInteger(maxTargets) || maxTargets < 1)
    throw Error('Invalid cloth compression settings');
  const { doc, parser, data } = r;
  const writer = author(doc,data);
  const groups = new Map();
  function record(clip, outputs, side, time) {
    for (const { mesh, indices, [side]: deltas } of outputs) {
      const { meshes: id, primitives: prim } = parser.associations.get(mesh);
      const asset = doc.meshes[id];
      let group = groups.get(id);
      if (!group) {
        const nodes = doc.nodes.filter(n => n.mesh === id);
        if (nodes.length !== 1) throw Error('Give each independently animated garment its own mesh');
        group = { asset, node: doc.nodes.indexOf(nodes[0]), prim, indices, basis: [], clips: new Map() };
        groups.set(id,group);
      }
      if (group.indices !== indices) throw Error('Use one binding per mesh for the GLB writer');
      if (!group.clips.has(clip)) group.clips.set(clip,{ times: [], weights: [] });
      const take = group.clips.get(clip);
      take.times.push(time);
      take.weights.push(encode(group.basis, deltas, error, maxTargets));
    }
  }
  function finish() {
    let targetCount = 0;
    for (const { asset, node, prim, indices, basis, clips } of groups.values()) {
      if (!basis.length) continue;
      targetCount += basis.length;
      if (diagnostic) isolate(doc, asset, node, prim);
      const affected = diagnostic ? 0 : prim;
      const original = asset.primitives[0].targets?.length || 0;
      const blank = new Map();
      for (const [i, p] of asset.primitives.entries()) {
        p.targets ??= [];
        const count = doc.accessors[p.attributes.POSITION].count;
        if (i !== affected && !blank.has(count)) blank.set(count,writer.target(count));
        for (const { vector } of basis) p.targets.push(i === affected ? writer.target(count,indices,vector) : blank.get(count));
      }
      const base = doc.nodes[node].weights ?? asset.weights ?? Array(original).fill(0);
      const zeros = Array(basis.length).fill(0);
      asset.weights = [...(asset.weights ?? Array(original).fill(0)), ...zeros];
      if (doc.nodes[node].weights) doc.nodes[node].weights = [...base, ...zeros];
      if (asset.extras?.targetNames) asset.extras.targetNames.push(...basis.map((_,i) => 'Cloth_' + i));
      for (const clip of doc.animations)
        mergeWeights(doc, data, writer, clip, node, base, zeros, clips.get(clip));
    }
    return { bytes: writer.finish(), targetCount };
  }
  return { record, finish };
}

function validateRate(fps) {
  if (!Number.isInteger(fps) || fps < 10 || fps > 120) throw Error('Expected 10 to 120 Hz');
}

// A normal production take never calls the artificial pressure function.
// Every clip starts cold, so the final frame of the previous take cannot
// influence the contact side of the next.
export async function bakeClothGLB(input, adapter, options = {}) {
  const { fps = 30, clips } = options;
  validateRate(fps);
  const r = await rig(input,adapter,options);
  const writer = recorder(r,options), results = [];
  for (const [id, clip] of r.animations.entries()) {
    const anim = r.doc.animations[id];
    if (clips && !clips.includes(anim.name)) continue;
    const count = Math.ceil(clip.duration*fps-1e-5);
    if (count < 1 || !Number.isFinite(count) || count > 36000) throw Error('Invalid cloth take length');
    const frames = [];
    r.cloth.reset();
    for (let i = 0; i <= count; i++) {
      const time = clip.duration*i/count;
      r.pose(clip,time);
      const { states, outputs } = r.cloth.update({ apply: false });
      frames.push(frame(states,time));
      writer.record(anim,outputs,'contact',time);
    }
    results.push({ name: anim.name, frames });
    r.mixer.stopAllAction();
  }
  if (!results.length || clips?.some(name => !results.some(c => c.name === name)))
    throw Error('Expected matching GLB clips');
  const result = writer.finish();
  return { ...result, bytes: result.targetCount ? result.bytes : input, clips: results };
}

// Standalone comparison, deliberately separate from production output.
// Freeze a source pose and retain its skeleton, skin and materials. Only
// the paired stress clips animate in this diagnostic copy.
export async function clothComparison(input, adapter, options = {}) {
  const { title = 'Cloth', pose, time = 0, fps = 30 } = options;
  validateRate(fps);
  const r = await rig(input,adapter,options);
  const { doc, setup, parser, cloth } = r;
  const animation = r.animations.find(c => c.name === pose);
  if (pose && !animation) throw Error('Missing comparison pose ' + pose);
  if (!setup.patches.some(p => p.stress)) throw Error('Expected an explicit pressure fixture');
  r.pose(animation,time);
  const nodes = await parser.getDependencies('node');
  for (const [id, node] of doc.nodes.entries()) {
    delete node.weights;
    if (!node.matrix) {
      node.translation = nodes[id].position.toArray();
      node.rotation = nodes[id].quaternion.toArray();
      node.scale = nodes[id].scale.toArray();
    }
  }
  for (const mesh of doc.meshes) {
    delete mesh.weights;
    if (mesh.extras) delete mesh.extras.targetNames;
    for (const p of mesh.primitives) delete p.targets;
  }
  const [raw, solved] = doc.animations = ['Input','Contact'].map(name => ({ name, samplers: [], channels: [] }));
  const writer = recorder(r,options,true), frames = [];
  for (let i = 0; i <= Math.round(2.4*fps); i++) {
    const t = i/fps;
    const strength = MathUtils.smoothstep(Math.min(t,2.4-t),0,1);
    const { states, outputs } = cloth.update({ strength, apply: false });
    frames.push(frame(states,t,strength));
    writer.record(raw,outputs,'input',t);
    writer.record(solved,outputs,'contact',t);
  }
  const { bytes, targetCount } = writer.finish();
  if (!targetCount) throw Error('No moving render vertices');
  const { camera, focus, height, rear } = setup;
  return { bytes, report: { title, pose, fps, camera, focus, height, rear, targetCount, frames } };
}
