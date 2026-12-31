// Run from the repository root with node --import tsx --test examples/atelier/src/stockings.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import validator from 'gltf-validator';
import { decodePack, encodePack } from '../../../src/core/pack.ts';
import { registerPack, unregisterPack } from '../../../src/core/packs/index.ts';
import { readCharacterSettings } from '../../../src/app/character-file.ts';
import { buildHuman } from '../../../src/core/human.ts';
import { triangleCount } from '../../../src/core/mesh.ts';
import { DEFAULT_EXPORT, planExport, runExport } from '../../../src/export/index.ts';
import { readGLB } from '../../../packages/secondary-motion/binary.mjs';
import './referencia.mts';
import { makeStockings } from './stockings.mjs';
import { stockingPalette } from './stocking-palette.mjs';
import { rebuildStockings, referenceBody, restPositions, replaceTile, sourceFile } from './stocking-pack.mjs';
import { helperQuads, sha256 as sha, stockingLibrary } from './stocking-data.mjs';

const source = await readFile(sourceFile, 'utf8');
const footwear = pack => pack.garments.find(g => g.id === 'botines');
const decode = shoes => decodePack(Uint8Array.from(Buffer.from(shoes.mesh, 'base64')));
const pixels = texture => sharp(Buffer.from(texture, 'base64')).raw().toBuffer();
const original = footwear(JSON.parse(source));
let loading;
const library = () => loading ??= stockingLibrary();

test('restores the complete MakeHuman helper and matches the independently built base', async () => {
  assert.throws(() => helperQuads('g helper-tights\nf 1 2 3', 3), /Invalid helper/);
  assert.throws(() => helperQuads('g helper-tights\nf 1 2 3 5', 4), /Invalid helper/);
  assert.throws(() => helperQuads('g body\nf 1 2 3 4', 4), /2,650/);
  const { meta, arrays } = (await library()).base;
  assert.equal(arrays.tights.length, 10600);
  assert.equal(sha(encodePack(meta, arrays)), '8c2dbe9e0bc8f619ad625df8ce298fe73a864dfeda49855f17b2ac5cda65ead2');
});

test('rejects invalid quads and handles a flat colour chart', async () => {
  assert.throws(() => makeStockings([], [], []), /indexed quads/);
  assert.throws(() => makeStockings([0, 0, 0], [7], [0, 1, 2, 3]), /Invalid body/);
  assert.throws(() => makeStockings([0, NaN, 0], [7], [0, 0, 0, 0]), /finite/);
  assert.throws(() => makeStockings([0, 0, 0], [1], [0, 0, 0, 0]), /no leg/);
  const solid = stockingPalette([[.2, .4, .6]], [0, 0, 0]);
  assert.deepEqual([...solid.uvs], [6.5 / 8, 1 - 5.5 / 8]);
  assert.ok(solid.rgb.every((v, i) => v === [51, 102, 153][i % 3]));
  await assert.rejects(replaceTile(original.texture, solid.rgb, 'blue'), /six-digit/);
  await assert.rejects(rebuildStockings({ base: { arrays: {} } }, source), /helper-tights/);
});

test('regenerates Camelia panel 46, including shared cut points, UVs and all colours', async () => {
  const body = referenceBody(await library());
  const copy = body.coords.slice();
  const m = makeStockings(body.coords, body.regions, body.faceVerts);
  assert.deepEqual(body.coords, copy);
  const { arrays: a } = decode(original);
  assert.equal(m.positions.length, 9909 * 3);
  assert.equal(m.faceSizes.length, 9850);
  assert.equal(m.faceVerts.length, 39232);
  // The inverse fit can change the sign of a rounded zero at the centre seam.
  const expected = restPositions(a, body, 23864, 9909);
  assert.ok(m.positions.every((v, i) => v === expected[i]));
  assert.deepEqual(m.faceSizes, a.faceSizes.subarray(24154));
  assert.deepEqual(m.faceVerts, a.faceVerts.slice(95144).map(i => i - 23864));
  const { uvs, faceUVs, rgb } = stockingPalette(m.colours, m.faceVerts, m.sourceCorners);
  assert.equal(uvs.length, 678 * 2);
  assert.deepEqual(uvs, a.uvs.subarray(3553 * 2));
  assert.deepEqual(faceUVs, a.faceUVs.slice(95144).map(i => i - 3553));
  const png = await pixels(original.texture);
  const tinted = await pixels(await replaceTile(original.texture, rgb, 'ff0080'));
  let changes = 0;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const tile = x >= 384 && x < 448 && y >= 320 && y < 384;
    const offset = 3 * (y * 512 + x);
    for (let d = 0; d < 3; d++) {
      const i = offset + d;
      if (tile) assert.equal(rgb[3 * ((y - 320) * 64 + x - 384) + d], png[i]);
      assert.equal(tinted[i], tile ? Math.round(png[i] * [255, 0, 128][d] / 255) : png[i]);
      if (tinted[i] !== png[i]) changes++;
    }
  }
  assert.ok(changes > 0);
});

test('rebuilds deleted stocking data, refits the footwear and exports both recipes', async t => {
  const lib = await library();
  const pack = JSON.parse(source), shoes = footwear(pack);
  const { meta, arrays } = decode(shoes);
  // Remove the complete source panel and the old coverage mask. Copying
  // existing weights, texture or topology cannot satisfy this fixture.
  for (const key of ['refs', 'weights', 'offsets']) arrays[key] = arrays[key].slice(0, 23864 * 3);
  arrays.faceSizes = arrays.faceSizes.slice(0, 24154);
  arrays.faceVerts = arrays.faceVerts.slice(0, 95144);
  arrays.faceUVs = arrays.faceUVs.slice(0, 95144);
  arrays.uvs = arrays.uvs.slice(0, 3553 * 2);
  arrays.deleteVerts = new Uint32Array();
  shoes.mesh = Buffer.from(encodePack({ ...meta, vertexCount: 23864 }, arrays)).toString('base64');
  shoes.texture = await replaceTile(shoes.texture, new Uint8Array(64 * 64 * 3));
  const result = await rebuildStockings(lib, JSON.stringify(pack));
  assert.equal(sha(result), sha(source));
  assert.equal(sha(result), '33f4be71d22e7a1665ec02d6c15253ec9d0339fec73c97b36ccadb06d9fe4b43');
  assert.deepEqual(registerPack(result).garments, ['aster/uniforme', 'aster/botines']);
  t.after(() => unregisterPack('aster'));
  for (const [name, count] of [['Atelier', 355030], ['Lirio', 304942]]) {
    await t.test(name, async () => {
      const recipe = await readFile(new URL('../modelo/' + name + '.params.json', import.meta.url), 'utf8');
      const ch = await buildHuman(lib, readCharacterSettings(recipe, lib.catalog));
      assert.equal(triangleCount(ch.mesh), count);
      assert.equal(ch.rig.bones.length, 89);
      assert.equal(ch.mesh.morphs.names.length, 34);
      const { weights, joints } = ch.mesh;
      for (let i = 0; i < weights.length; i += 4) {
        let sum = 0;
        for (let k = i; k < i + 4; k++) {
          assert.ok(joints[k] < 89 && weights[k] >= 0 && weights[k] <= 1);
          sum += weights[k];
        }
        assert.ok(Math.abs(sum - 1) < 1e-5);
      }
      const clips = ['idle', 'walk', 'run', 'wave', 'reference'];
      const plan = planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips });
      const { data } = await runExport(lib, ch, plan);
      const { doc } = readGLB(data);
      assert.deepEqual(doc.animations.map(clip => clip.name.toLowerCase()), clips);
      const { issues } = await validator.validateBytes(data, { uri: name + '.glb' });
      assert.equal(issues.numErrors, 0);
      assert.ok(issues.messages.every(m => m.severity > 1 || m.code === 'MESH_PRIMITIVE_GENERATED_TANGENT_SPACE'));
      console.log(name, data.length, 'bytes,', issues.numWarnings, 'warnings, SHA256', sha(data));
      const report = new URL(`../comprobaciones/${name}.glb.validation.json`, import.meta.url);
      assert.equal(sha(data), JSON.parse(await readFile(report, 'utf8')).sha256);
    });
  }
});
