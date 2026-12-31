// Dedicated low-detail Stage copies. Run with node --import tsx examples/atelier/src/stage-preview.mjs.
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import validator from 'gltf-validator';
import { readGLB } from '../../../packages/secondary-motion/binary.mjs';
import { readCharacterSettings } from '../../../src/app/character-file.ts';
import { registerPack } from '../../../src/core/packs/index.ts';
import { triangleCount } from '../../../src/core/mesh.ts';
import { glbBuffer } from '../../../src/export/glb-buffer.ts';
import { generateActor } from '../../../src/generator/actor.ts';
import { STAGE_LIMIT } from '../../../src/generator/glb.ts';
import { outputRoot, sha256, stockingLibrary } from './stocking-data.mjs';
import { sourceFile } from './stocking-pack.mjs';

// Keep every positive influence and put the rounding residual on the strongest one.
// The glTF normalized integer weights for each vertex must sum to exactly 65535.
function skin(weights) {
  const q = Uint16Array.from(weights, w => w === 0 ? 0 : Math.max(1, Math.round(w * 65535)));
  for (let i = 0; i < q.length; i += 4) {
    let largest = i, sum = 0;
    for (let j = i; j < i + 4; j++) {
      if (weights[j] > weights[largest]) largest = j;
      sum += q[j];
    }
    q[largest] += 65535 - sum;
  }
  assert.ok(q.every((w, i) => (w > 0) === (weights[i] > 0) && Math.abs(w / 65535 - weights[i]) < .00005));
  return q;
}

/** Repack Ara's shared vertex arrays as plain glTF 2.0, keeping the skeleton and animation views intact. */
export async function compactPreview(glb) {
  const { doc, data } = readGLB(glb);
  const views = doc.bufferViews.map(v => data.subarray(v.byteOffset, v.byteOffset + v.byteLength));
  const access = doc.accessors;
  function array(id, Type) {
    const v = views[access[id].bufferView];
    return new Type(v.buffer, v.byteOffset, v.byteLength / Type.BYTES_PER_ELEMENT);
  }
  function store(id, a, type, count, extra = {}) {
    id ??= access.length;
    const view = access[id]?.bufferView ?? views.length;
    views[view] = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    doc.bufferViews[view] = { target: type === 'SCALAR' ? 34963 : 34962 };
    const componentType = a instanceof Float32Array ? 5126 : a instanceof Uint16Array ? 5123 : 5121;
    access[id] = { bufferView: view, componentType, type, count, ...extra };
    return id;
  }

  const mesh = doc.meshes[0], { attributes: ids, targets } = mesh.primitives[0];
  assert.deepEqual(mesh.primitives.map(p => doc.materials[p.material].name),
    ['Skin', 'Camellia face', 'Camellia hair', 'Shoes', 'Dress', 'Briefs', 'Gloves']);
  for (const p of mesh.primitives) {
    assert.deepEqual(p.attributes, ids);
    assert.deepEqual(p.targets, targets);
    assert.equal(access[p.indices].componentType, 5125);
  }
  const xyz = array(ids.POSITION, Float32Array), normal = array(ids.NORMAL, Float32Array);
  const uv = array(ids.TEXCOORD_0, Float32Array), joints = array(ids.JOINTS_0, Uint16Array);
  const weights = skin(array(ids.WEIGHTS_0, Float32Array));
  assert.ok(joints.every(i => i < doc.skins[0].joints.length) && doc.skins[0].joints.length === 89);

  // Four contiguous ranges allow 16-bit local indices. Split the dress at a triangle boundary.
  // Duplicate only the overlapping vertices. No triangles are removed or reordered.
  const groups = mesh.primitives.map(p => ({ ...p, faces: array(p.indices, Uint32Array) }));
  const dress = groups[4], minimum = dress.faces.reduce((a, b) => Math.min(a, b));
  const split = 3 * Math.floor(dress.faces.findIndex(i => i - minimum >= 65535) / 3);
  assert.ok(split > 0);
  const regions = [groups.slice(0, 4), [{ ...dress, faces: dress.faces.subarray(0, split) }],
    [{ ...dress, indices: undefined, faces: dress.faces.subarray(split) }], groups.slice(5)];
  mesh.primitives = [];
  for (const region of regions) {
    const lo = Math.min(...region.map(p => p.faces.reduce((a, b) => Math.min(a, b))));
    const hi = Math.max(...region.map(p => p.faces.reduce((a, b) => Math.max(a, b)))) + 1;
    const count = hi - lo;
    assert.ok(count <= 65535);
    const previous = lo === 0 ? ids : {};
    const position = xyz.subarray(lo * 3, hi * 3), tex = uv.subarray(lo * 2, hi * 2);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    position.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
    const attributes = {
      POSITION: store(previous.POSITION, position, 'VEC3', count, { min, max }),
      JOINTS_0: store(previous.JOINTS_0, Uint8Array.from(joints.subarray(lo * 4, hi * 4)), 'VEC4', count),
      WEIGHTS_0: store(previous.WEIGHTS_0, weights.subarray(lo * 4, hi * 4), 'VEC4', count, { normalized: true }),
    };
    // The painted panels are explicitly unlit. The two lit materials need normals and repeating UVs.
    if (region.every(p => doc.materials[p.material].extensions?.KHR_materials_unlit)) {
      assert.ok(tex.every(x => x >= 0 && x <= 1));
      attributes.TEXCOORD_0 = store(previous.TEXCOORD_0, Uint16Array.from(tex, x => Math.round(x * 65535)), 'VEC2', count, { normalized: true });
    } else {
      attributes.TEXCOORD_0 = store(undefined, tex, 'VEC2', count);
      attributes.NORMAL = store(ids.NORMAL, normal.subarray(lo * 3, hi * 3), 'VEC3', count);
    }
    // The only nonzero sparse deltas are in the first range. Other parts use implicit zeros.
    let shapes = targets;
    if (lo === 0) {
      for (const t of targets) {
        const a = access[t.POSITION], indices = a.sparse?.indices;
        assert.ok(a.bufferView == null && indices?.componentType === 5125);
        const v = views[indices.bufferView];
        assert.ok(new Uint32Array(v.buffer, v.byteOffset, a.sparse.count).every(i => i < count));
        a.count = count;
      }
    } else {
      const zero = access.push({ type: 'VEC3', componentType: 5126, count, min: [0, 0, 0], max: [0, 0, 0] }) - 1;
      shapes = targets.map(() => ({ POSITION: zero }));
    }
    for (const p of region) {
      const indices = store(p.indices, Uint16Array.from(p.faces, i => i - lo), 'SCALAR', p.faces.length);
      mesh.primitives.push({ material: p.material, attributes, indices, targets: shapes });
    }
  }
  for (const img of doc.images) {
    const side = img.name.endsWith('_n.png') ? 256 : 1024;
    const image = sharp(views[img.bufferView]);
    if ((await image.metadata()).width > side)
      views[img.bufferView] = await image.resize(side).png({ compressionLevel: 9 }).toBuffer();
  }
  const output = glbBuffer();
  views.forEach((v, i) => output.addView(v, doc.bufferViews[i].target));
  return output.finish({ ...doc, buffers: [{ byteLength: output.byteLength }], bufferViews: output.bufferViews });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lib = await stockingLibrary();
  registerPack(await readFile(sourceFile, 'utf8'));
  await mkdir(outputRoot, { recursive: true });
  for (const name of ['Atelier', 'Lirio']) {
    const recipe = await readFile(new URL(`../modelo/${name}.params.json`, import.meta.url), 'utf8');
    const params = readCharacterSettings(recipe, lib.catalog);
    const { character, glb } = await generateActor(lib, { ...params, detail: 'low' }, ['idle', 'walk']);
    const bytes = await compactPreview(glb);
    const { doc } = readGLB(bytes);
    const { issues, info } = await validator.validateBytes(bytes);
    assert.ok(bytes.length <= STAGE_LIMIT, `${name} is over 8 MiB at ${bytes.length} bytes`);
    assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.slice(0, 5)));
    assert.ok(issues.messages.every(m => m.severity > 1 || m.code === 'MESH_PRIMITIVE_GENERATED_TANGENT_SPACE'));
    assert.equal(info.totalTriangleCount, triangleCount(character.mesh));
    assert.deepEqual(doc.meshes[0].extras.targetNames, character.mesh.morphs.names);
    assert.equal(doc.meshes[0].weights.length, 34);
    assert.deepEqual(doc.animations.map(c => c.name), ['Idle', 'Walk']);
    const path = join(outputRoot, name.toLowerCase() + '.glb');
    try {
      await writeFile(path, bytes, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (!(await readFile(path)).equals(bytes)) throw Error(`Move the existing ${path} before generating a different preview.`);
    }
    console.log(path, bytes.length, 'bytes', info.totalTriangleCount, 'triangles', issues.numWarnings, 'warnings', sha256(bytes));
  }
}
