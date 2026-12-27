/** Prueba de ida y vuelta. node --import tsx examples/atelier/diagnostico/pintura.mjs */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { readGlb, imageBytes, modelCost } from '../../../src/core/glb.ts';
import { MAX_GARMENT_BYTES, registerPack } from '../../../src/core/packs/index.ts';
import { pintar, exporter } from '../src/pintar.mts';

sharp.concurrency(1);
const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const original = read('pack/Aster.ara-pack.json');
const base = JSON.parse(original);
const dress = (pack) => pack.garments.find((g) => g.id === 'uniforme');
const png = (pack) => Buffer.from(dress(pack).texture, 'base64');
const pixels = (image) => sharp(image).removeAlpha().raw().toBuffer();
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const rgb = [0, 221, 168], x = 911, y = 1624; // Falda, panel 82 de marcas.mjs. Origen arriba a la izquierda.
const size = 2048;
const path = mkdtempSync(resolve(tmpdir(), 'ara-pintura-'));
const file = (name) => resolve(path, name);
const input = file('uniforme.png');
const report = { source: hash(original), mark: { x, y, rgb }, models: {} };

function inspect(bytes) {
  const glb = readGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const { json, bin } = glb;
  const getView = (id) => {
    const { byteOffset = 0, byteLength } = json.bufferViews[id];
    return bin.subarray(byteOffset, byteOffset + byteLength);
  };
  const material = json.materials.findIndex(m => m.name === 'Dress');
  const m = json.materials[material];
  assert(m.extensions.KHR_materials_unlit);
  assert.deepEqual(m.pbrMetallicRoughness.baseColorFactor, [1, 1, 1, 1]);
  const index = json.textures[m.pbrMetallicRoughness.baseColorTexture.index].source;
  const texture = imageBytes(glb, index);
  assert.equal(texture.type, 'image/png');
  assert(json.materials.some(m => m.name === 'Camellia hair'));
  const clips = json.animations.map(a => a.name);
  assert.deepEqual([...clips].sort(), ['Idle', 'Reference', 'Run', 'Walk', 'Wave']);
  // Comparar cada bloque binario salvo la imagen del uniforme y los descriptores que cambian de longitud.
  const id = json.images[index].bufferView;
  const signatures = json.bufferViews.map((_, i) => i === id ? null : hash(getView(i)));
  const cost = modelCost(glb);
  const summary = { triangles: cost.triangles, joints: json.skins[0].joints.length,
    shapes: json.meshes[0].extras.targetNames.length, clips, unchangedViews: signatures.length - 1 };
  for (const image of json.images) if (image.name.startsWith('pack_')) delete image.name;
  for (const view of json.bufferViews) delete view.byteOffset;
  delete json.bufferViews[id].byteLength;
  delete json.buffers[0].byteLength;
  return { signatures, json, summary, png: texture.bytes };
}

try {
  const raw = await pixels(png(base));
  writeFileSync(input, png(base));
  const copy = file('copia/Original.ara-pack.json');
  await pintar(input, copy);
  const same = JSON.parse(read(copy));
  assert(raw.equals(await pixels(png(same))));
  report.unchangedPixels = raw.length / 3;
  report.originalRgb = hash(raw);

  // Debe fallar incluso si la única colisión es la última receta. No truncar ni crear las anteriores.
  mkdirSync(file('ocupado'));
  writeFileSync(file('ocupado/Lirio.params.json'), 'conservar');
  await assert.rejects(pintar(input, file('ocupado/Copia.ara-pack.json')), /otra carpeta/);
  assert.deepEqual(readdirSync(file('ocupado')), ['Lirio.params.json']);
  assert.equal(read(file('ocupado/Lirio.params.json')), 'conservar');

  const reject = async (data) => {
    writeFileSync(input, data);
    await assert.rejects(pintar(input, file('no.ara-pack.json')));
  };
  await reject('archivo no válido');
  await reject(png(base).subarray(0, -10));
  await reject(await sharp(png(base)).resize(32).png().toBuffer());
  await reject(await sharp(png(base)).toColourspace('rgb16').png().toBuffer());
  await reject(await sharp(png(base)).ensureAlpha(0.5).png().toBuffer());
  truncateSync(input, MAX_GARMENT_BYTES + 1);
  await assert.rejects(pintar(input, file('no.ara-pack.json')), /bytes/);

  let changed = 0;
  for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) {
    if (Math.abs(i) + Math.abs(j) > 10) continue;
    const start = 3 * ((y + j) * size + x + i);
    if (!raw.subarray(start, start + 3).equals(Buffer.from(rgb))) changed++;
    raw.set(rgb, start);
  }
  assert.equal(changed, 221);
  report.mark.pixels = changed;
  report.editedRgb = hash(raw);
  const rgba = await sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .ensureAlpha().png({ progressive: true, adaptiveFiltering: true }).toBuffer();
  writeFileSync(input, rgba);
  registerPack(original);
  const edited = file('prueba/Pintado.ara-pack.json');
  const { id } = await pintar(input, edited, true);
  const pack = JSON.parse(read(edited));
  assert.notEqual(id, base.id);
  assert.notEqual(id, same.id);
  assert.notEqual(pack.name, base.name);
  assert(raw.equals(await pixels(png(pack))));
  report.id = id;
  report.pngBytes = png(pack).length;
  report.packBytes = Buffer.byteLength(read(edited));
  // Devolver los únicos tres campos editables a sus valores iniciales para comprobar el resto completo.
  pack.id = base.id;
  pack.name = base.name;
  dress(pack).texture = dress(base).texture;
  assert.deepEqual(pack, base);

  const build = await exporter();
  for (const name of ['Atelier', 'Lirio']) {
    const recipe = read('modelo/' + name + '.params.json');
    const next = JSON.parse(read(file('prueba/' + name + '.params.json')));
    assert.deepEqual(next, { ...JSON.parse(recipe), top: id + '/uniforme', shoes: id + '/botines' });
    const before = inspect(await build(original, recipe));
    const after = inspect(readFileSync(file('prueba/' + name + '.glb')));
    assert.deepEqual(before.signatures, after.signatures);
    assert.deepEqual(before.json, after.json);
    assert.equal(hash(await pixels(before.png)), report.originalRgb);
    assert.equal(hash(await pixels(after.png)), report.editedRgb);
    report.models[name] = { cut: next.animeHair, ...after.summary, rgb: report.editedRgb };
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  rmSync(path, { recursive: true, force: true });
}
