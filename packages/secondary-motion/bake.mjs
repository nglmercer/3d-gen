import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { compileProfile } from './profile.mjs';
import { createMotion } from './runtime.mjs';
import { readGLB, writeGLB } from './binary.mjs';

// Ask GLTFLoader to evaluate only the transforms. Substituting stable keys for
// names also handles punctuation and repeated names outside the spring rig.
// No texture decoders, network requests, geometry copies or DOM are needed.
async function driver(doc, data, clip) {
  const children = new Set(doc.nodes.flatMap(n => n.children ?? []));
  const roots = doc.nodes.map((_, i) => i).filter(i => !children.has(i));
  const nodes = doc.nodes.map(({ translation, rotation, scale, matrix, children }, i) =>
    ({ name: 'node_' + i, translation, rotation, scale, matrix, children }));
  const channels = clip.channels.filter(c => ['translation', 'rotation', 'scale'].includes(c.target.path));
  if (!channels.length) throw Error('No transform tracks in ' + clip.name);
  const proxy = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: roots }], nodes,
    buffers: [{ byteLength: doc.buffers[0].byteLength }],
    accessors: doc.accessors, bufferViews: doc.bufferViews,
    animations: [{ samplers: clip.samplers, channels }],
  };
  const { scene, animations } = await new GLTFLoader().parseAsync(writeGLB(proxy, data).buffer, '');
  const objects = [];
  scene.traverse(o => {
    if (o.name.startsWith('node_')) objects[Number(o.name.slice(5))] = o;
  });
  const tracks = animations[0].tracks.map(track => {
    const [id, field] = track.name.split('.');
    const object = objects[Number(id.slice(5))];
    const interp = track.createInterpolant();
    return time => object[field].fromArray(interp.evaluate(time));
  });
  return {
    objects, duration: animations[0].duration,
    sample(t) {
      for (const apply of tracks) apply(t);
      scene.updateMatrixWorld(true);
    },
  };
}

// Keep the original channels, morph targets, UVs, skin weights and indices.
// Append one shared clock and a quaternion channel per driven joint per take.
export async function bakeGLB(input, profile, { clips, loop = false, hz = 60 } = {}) {
  const { doc, data } = readGLB(input);
  if (doc.extensions?.VRMC_vrm || doc.extensions?.VRMC_springBone) throw Error('Bake a plain animated GLB');
  if (!Number.isInteger(hz) || hz < 20 || hz > 240) throw Error('Expected 20 to 240 Hz');
  const ext = compileProfile(doc, profile);
  const solved = new Set(ext.springs.flatMap(s => s.joints.map(j => j.node)));
  const selected = (doc.animations ?? []).filter(c => !clips || clips.includes(c.name));
  if (!selected.length || (clips && clips.some(name => !selected.some(c => c.name === name))))
    throw Error('Expected an animated GLB with matching clips');
  const blocks = [];
  let size = data.length;
  function append(values, type) {
    if (!values.every(Number.isFinite)) throw Error('Non-finite animation sample');
    const bufferView = doc.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: values.byteLength }) - 1;
    size += values.byteLength;
    blocks.push(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
    const scalar = type === 'SCALAR';
    const a = { bufferView, type, componentType: 5126, count: values.length / (scalar ? 1 : 4) };
    if (scalar) Object.assign(a, { min: [values[0]], max: [values.at(-1)] });
    return doc.accessors.push(a) - 1;
  }
  for (const clip of selected) {
    if (clip.channels.some(({ target }) => solved.has(target.node))) {
      throw Error('Conflicting spring track in ' + clip.name);
    }
    const { objects, sample, duration } = await driver(doc, data, clip);
    if (!Number.isFinite(duration) || duration <= 0) throw Error('Invalid clip duration');
    const count = Math.max(1, Math.round(duration * hz)), dt = duration / count;
    if (count > 1000000 || count * solved.size > 10000000) throw Error('Bake a shorter clip or fewer joints');
    const times = Float32Array.from({ length: count + 1 }, (_, i) => i * dt);
    const sim = createMotion(objects, ext);
    const tracks = Array.from(sim.driven, ([node, obj]) => ({ node, obj, values: new Float32Array(4 * times.length) }));
    sample(0);
    sim.reset();
    // Settle gravity before a one-shot, or run two lead-in cycles for a loop.
    const warm = loop ? 2 * count : hz;
    for (let i = 1; i <= warm; i++) {
      if (loop) sample((i % count) * dt);
      sim.step(dt);
    }
    for (let i = 0; i <= count; i++) {
      if (i) {
        sample(times[i]);
        sim.step(dt);
      }
      for (const { obj, values } of tracks) obj.quaternion.toArray(values, 4 * i);
    }
    sim.dispose();
    const inputId = append(times, 'SCALAR');
    for (const { node, values } of tracks) {
      if (loop) values.set(values.subarray(0, 4), 4 * count);
      const output = append(values, 'VEC4');
      const sampler = clip.samplers.push({ input: inputId, output, interpolation: 'LINEAR' }) - 1;
      clip.channels.push({ sampler, target: { node, path: 'rotation' } });
    }
  }
  doc.buffers[0].byteLength = size;
  return writeGLB(doc, data, blocks);
}
