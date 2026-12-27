/** Run with node --import tsx scripts/avatar-style-check.ts from the repository root. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzlibSync } from 'fflate';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { isOrnamentUV } from '../packages/secondary-motion/avatar.mjs';
import { buildHuman } from '../src/core/human';
import { DEFAULT_PARAMS } from '../src/core/params';
import { registerPack } from '../src/core/packs';
import { exportCharacter } from '../src/export';
import { avatarStyleSupport, styleAvatar } from '../src/export/avatar-style';
import { nodeLibrary } from './node-assets';

const folder = process.env.AVATAR_INPUT_DIR;
const lib = folder ? undefined : await nodeLibrary();
if (lib) registerPack(readFileSync('examples/head-packs/lantern.ara-pack.json', 'utf8'));

function inspect(glb: Uint8Array) {
  const { doc, data } = readGLB(glb);
  const material = (name: string) => doc.materials.findIndex((m: { name: string }) => m.name === name);
  const hair = doc.meshes[0].primitives.find((p: { material: number }) => p.material === material('Head · Hair'));
  const offset = (id: number) => data.byteOffset + (doc.bufferViews[doc.accessors[id].bufferView].byteOffset ?? 0);
  const coords = (id: number, width: number) => new Float32Array(data.buffer, offset(id), width * doc.accessors[id].count);
  const p = coords(hair.attributes.POSITION, 3);
  const uv = coords(hair.attributes.TEXCOORD_0, 2);
  const index = doc.accessors[hair.indices];
  const indices = index.componentType === 5123
    ? new Uint16Array(data.buffer, offset(hair.indices), index.count)
    : new Uint32Array(data.buffer, offset(hair.indices), index.count);
  const ornament = (i: number) => isOrnamentUV(uv[i * 2], uv[i * 2 + 1]);
  const texture = doc.materials[hair.material].pbrMetallicRoughness.baseColorTexture.index;
  const view = doc.bufferViews[doc.images[doc.textures[texture].source].bufferView];
  const pixels = () => unzlibSync(data.subarray(view.byteOffset + 41, view.byteOffset + view.byteLength - 16));
  const outfit = doc.materials[material('Outfit')];
  const shoes = doc.materials[material('Shoes')];
  return { doc, data, hair, p, uv, indices, ornament, pixels, outfit, shoes };
}

for (const gender of [0, 1]) {
  const sex = gender ? 'male' : 'female';
  const raw = folder
    ? readFileSync(join(folder, 'Dawn-' + sex + '.glb'))
    : (await exportCharacter(lib!, await buildHuman(lib!, {
      ...DEFAULT_PARAMS, gender, headStyle: 'lantern/dawn', rig: 'game', restPose: 'T', animations: false,
    }), 'glb')).data;
  const backup = new Uint8Array(raw);
  const before = inspect(raw);
  assert.ok(Object.values(avatarStyleSupport(raw)).every(Boolean));
  assert.equal(styleAvatar(raw, { fringe: 0, outfitColor: '', accessories: true }), raw);
  assert.throws(() => styleAvatar(raw, { hairColor: 'pink' }), /colour/);
  assert.throws(() => styleAvatar(raw, { volume: NaN }), /control/);
  const edited = inspect(styleAvatar(raw, {
    hairColor: '#dc0a4a', eyeColor: '#3333ff', accessoryColor: '#00ccaa', outfitColor: '#cf8eff',
    sides: .7, fringe: .5, back: .8, volume: .3, sweep: .6,
  }));
  assert.deepEqual(edited.doc.skins, before.doc.skins);
  assert.deepEqual(edited.hair.targets, before.hair.targets);
  assert.equal(edited.hair.targets.length, 34);
  assert.deepEqual(edited.indices, before.indices);
  assert.deepEqual(edited.uv, before.uv);
  assert.deepEqual(edited.shoes, before.shoes);
  assert.notDeepEqual(edited.outfit, before.outfit);
  const vertices = new Set(before.indices);
  const seams = new Map<string, string>();
  for (let i = 0; i < before.p.length; i += 3) {
    const a = before.p.subarray(i, i + 3).join(','), b = edited.p.subarray(i, i + 3).join(',');
    if (!vertices.has(i / 3) || before.ornament(i / 3)) assert.equal(a, b);
    else if (seams.has(a)) assert.equal(b, seams.get(a));
    else seams.set(a, b);
  }
  assert.ok(edited.p.every(Number.isFinite));
  for (const slider of ['fringe', 'sides', 'back', 'sweep', 'volume']) {
    const result = inspect(styleAvatar(raw, { [slider]: .75 }));
    assert.ok(result.p.some((v, i) => Math.abs(v - before.p[i]) > 0.001), slider);
  }
  const hidden = inspect(styleAvatar(raw, { accessories: false }));
  assert.ok(hidden.indices.length < before.indices.length);
  assert.ok(!hidden.indices.some(hidden.ornament));
  const original = before.pixels(), repainted = edited.pixels();
  const block = (buf: Uint8Array, x: number, y: number, width: number) => {
    const start = y * 3073 + x * 3 + 1;
    return buf.subarray(start, start + 3 * width);
  };
  for (const [x, y, width] of [[0, 280, 512], [0, 662, 150], [0, 880, 512]]) {
    assert.deepEqual(block(original, x, y, width), block(repainted, x, y, width));
  }
  for (const [x, y] of [[720, 281], [220, 670], [530, 880]]) {
    assert.notDeepEqual(block(original, x, y, 40), block(repainted, x, y, 40));
  }
  assert.deepEqual(new Uint8Array(raw), backup);
  // An unrelated pack could store its own art in the same UV ranges.
  for (const image of before.doc.images) image.name = 'other.png';
  const unknown = writeGLB(before.doc, before.data);
  assert.equal(avatarStyleSupport(unknown).accessories, false);
  const other = inspect(styleAvatar(unknown, { accessories: false, eyeColor: '#badace' }));
  assert.deepEqual(other.indices, before.indices);
  assert.deepEqual(other.pixels(), original);
  console.log('OK', sex, 'shape, seams, palette, jewellery, garment, 34 morphs and unknown atlas fallback');
}

// Exercise authored vertex paint without distributing an artist's source.
{
  const accessors: object[] = [], bufferViews: object[] = [], values: number[] = [];
  function attr(v: number[], width = 3) {
    const start = values.length * 4;
    values.push(...v);
    bufferViews.push({ buffer: 0, byteOffset: start, byteLength: v.length * 4, byteStride: width * 4 });
    return accessors.push({ bufferView: bufferViews.length - 1, type: 'VEC' + width, count: 3, componentType: 5126 }) - 1;
  }
  const nodes = ['Top', 'Ends', 'Pupil', 'Coat', 'Face'].map((name, mesh) => ({ name, mesh, skin: 0 }));
  const meshes = nodes.map(({ mesh }) => {
    const attributes = {
      POSITION: attr([.02, .1, .15, 0, .2 + mesh * .1, -.12, .2, 0, .05]),
      NORMAL: attr([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      COLOR_0: attr([.03, .02, .01, .7, 0, 0, 0, 1, 1, 1, 1, .6], 4),
    };
    const p = { attributes, material: 0 };
    return { primitives: mesh === 0 ? [p, p] : [p] };
  });
  const data = new Uint8Array(new Float32Array(values).buffer);
  const raw = writeGLB({
    asset: { version: '2.0' }, accessors, bufferViews, buffers: [{ byteLength: data.length }],
    materials: [{ name: 'Paint' }], meshes, nodes, skins: [{ joints: [0] }],
    extensions: { VRMC_springBone: { springs: [{ joints: [{ node: 0 }, { node: 1 }] }] } },
  }, data);
  const profile = { hair: ['Top', 'Ends'], iris: ['Pupil'], outfit: ['Coat'] };
  const { accessories, accessoryColor, ...controls } = avatarStyleSupport(raw, profile);
  assert.ok(!accessories && !accessoryColor && Object.values(controls).every(Boolean));
  assert.equal(styleAvatar(raw, { accessories: false }, profile), raw);
  const original = readGLB(raw);
  const result = readGLB(styleAvatar(raw, {
    hairColor: '#9042d6', eyeColor: '#01fafa', outfitColor: '#771133', fringe: .8, back: .4,
  }, profile));
  for (const key of ['materials', 'nodes', 'meshes', 'skins', 'extensions'])
    assert.deepEqual(result.doc[key], original.doc[key]);
  const field = (src: ReturnType<typeof readGLB>, id: number) => {
    const v = src.doc.bufferViews[id];
    return new Float32Array(src.data.buffer, src.data.byteOffset + v.byteOffset, v.byteLength / 4);
  };
  for (const { mesh } of nodes) {
    const { POSITION, NORMAL, COLOR_0 } = meshes[mesh].primitives[0].attributes;
    const a = field(original, COLOR_0), b = field(result, COLOR_0);
    assert.equal(!a.every((x, i) => x === b[i]), mesh !== 4);
    assert.deepEqual(a.slice(3), b.slice(3)); // alpha, ink and highlights
    if (mesh >= 2) for (const id of [POSITION, NORMAL]) assert.deepEqual(field(original, id), field(result, id));
  }
  assert.notDeepEqual(field(original, 0), field(result, 0));
  assert.deepEqual(field(result, 0).slice(0, 3), field(result, 3).slice(0, 3)); // coincident seam
  const shared = structuredClone(original.doc);
  shared.meshes[4].primitives[0].attributes.COLOR_0 = meshes[3].primitives[0].attributes.COLOR_0;
  shared.nodes[1].skin = 1;
  const unsafe = writeGLB(shared, original.data);
  assert.equal(avatarStyleSupport(unsafe, profile).outfitColor, false);
  assert.equal(avatarStyleSupport(unsafe, profile).back, false);
  assert.equal(styleAvatar(unsafe, { outfitColor: '#770011', back: .6 }, profile), unsafe);
  console.log('OK vertex colours, shared materials, multi-mesh cut, seam, alpha, skin and authored springs');
}
