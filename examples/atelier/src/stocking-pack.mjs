// Node adapter for the checked-in Aster pattern. TypeScript imports use tsx.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { outputRoot, sha256, stockingLibrary } from './stocking-data.mjs';
import { archFeet } from '../../../src/core/garments/heels.ts';
import { encodePNG } from '../../../src/core/garments/textures.ts';
import { targetWeights, applyTargets } from '../../../src/core/morph.ts';
import { DEFAULT_PARAMS } from '../../../src/core/params.ts';
import { decodePack } from '../../../src/core/pack.ts';
import { encodeGarment, fitGarment } from '../../../src/core/packs/fit-garment.ts';
import { makeStockings } from './stockings.mjs';
import { stockingPalette } from './stocking-palette.mjs';

export const sourceFile = new URL('../pack/Aster.ara-pack.json', import.meta.url);

// The original boots occupy parts 0–45. Part 46 is regenerated from scratch.
// These are prefix lengths, independent of the new stocking topology.
const boots = { vertices: 23864, corners: 95144, faces: 24154, uvs: 3553 };
const size = 512;

export function referenceBody(lib) {
  const sliders = new Map(lib.catalog.sliders.flatMap(g => g.sliders.map(s => [s.id, s])));
  const coords = applyTargets(lib, targetWeights({ ...DEFAULT_PARAMS, gender: 0 }, sliders));
  const { regions, faceVerts } = lib.base.arrays;
  archFeet(coords, regions, lib.base.meta.joints, .055);
  const floor = faceVerts.reduce((min, i) => Math.min(min, coords[3 * i + 1]), Infinity);
  return { coords, regions, faceVerts, floor };
}

// Invert the stored triangle binding at the exact reference pose. The OBJ
// stored positions to the nearest micrometre, so drop float32 fitting noise.
export function restPositions(arrays, body, first, count) {
  const { refs, weights, offsets } = arrays;
  return Float32Array.from({ length: count * 3 }, (_, i) => {
    const d = i % 3, p = first * 3 + i - d;
    let x = offsets[p + d];
    for (let k = 0; k < 3; k++) x += weights[p + k] * body.coords[3 * refs[p + k] + d];
    return Number(((x - (d === 1 ? body.floor : 0)) / 10).toFixed(6));
  });
}

function join(prefix, suffix, offset = 0) {
  const result = new prefix.constructor(prefix.length + suffix.length);
  result.set(prefix);
  for (let i = 0; i < suffix.length; i++) result[prefix.length + i] = suffix[i] + offset;
  return result;
}

function withBoots(a, body, mesh, palette) {
  const fv = a.faceVerts.subarray(0, boots.corners), ft = a.faceUVs.subarray(0, boots.corners);
  const fs = a.faceSizes.subarray(0, boots.faces);
  if (fs.reduce((s, n) => s + n, 0) !== boots.corners ||
      fv.some(v => v >= boots.vertices) || ft.some(t => t >= boots.uvs) ||
      fv.reduce((max, v) => Math.max(max, v), -1) !== boots.vertices - 1 ||
      ft.reduce((max, t) => Math.max(max, t), -1) !== boots.uvs - 1)
    throw Error('Unrecognised Camelia boot layout. Check the part boundaries before rebuilding.');
  return {
    positions: join(restPositions(a, body, 0, boots.vertices), mesh.positions),
    faceSizes: join(fs, mesh.faceSizes),
    faceVerts: join(fv, mesh.faceVerts, boots.vertices),
    faceUVs: join(ft, palette.faceUVs, boots.uvs),
    uvs: join(a.uvs.subarray(0, boots.uvs * 2), palette.uvs),
  };
}

export async function replaceTile(texture, rgb, tint = 'ffffff') {
  if (!/^[a-f0-9]{6}$/i.test(tint)) throw Error('Use a six-digit RGB tint such as ffc8a0.');
  const scale = tint.match(/../g).map(s => parseInt(s, 16) / 255);
  const { data, info } = await sharp(Buffer.from(texture, 'base64')).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== size || info.height !== size || info.channels !== 4 || rgb.length !== 64 * 64 * 3)
    throw Error('Expected a 512 px Camelia atlas and a 64 px RGB tile.');
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const p = 4 * ((320 + y) * size + 384 + x);
    for (let d = 0; d < 3; d++) data[p + d] = Math.round(rgb[3 * (y * 64 + x) + d] * scale[d]);
  }
  return Buffer.from(encodePNG(size, size, data, false, 9)).toString('base64');
}

/** Keep Camelia's boots and dress. Rebuild the stockings and refit the joined footwear. */
export async function rebuildStockings(lib, source, tint = 'ffffff') {
  const pack = JSON.parse(source);
  const shoes = pack.garments?.find(g => g.id === 'botines');
  if (pack.id !== 'aster' || shoes?.slot !== 'feet' || shoes.heel !== .055)
    throw Error('Expected Camelia boots with 55 mm heels.');
  if (!lib.base.arrays.tights?.length)
    throw Error('Missing helper-tights. Use stockingLibrary() to supply the garment helper.');
  const { arrays } = decodePack(Uint8Array.from(Buffer.from(shoes.mesh, 'base64')));
  const body = referenceBody(lib);
  const mesh = makeStockings(body.coords, body.regions, body.faceVerts);
  const palette = stockingPalette(mesh.colours, mesh.faceVerts, mesh.sourceCorners);
  const combined = withBoots(arrays, body, mesh, palette);
  shoes.texture = await replaceTile(shoes.texture, palette.rgb, tint);
  const fitted = fitGarment(lib, combined, { body: 'female', slot: 'feet', heel: .055 });
  shoes.mesh = Buffer.from(encodeGarment(shoes.id, fitted)).toString('base64');
  return JSON.stringify(pack);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [path = resolve(outputRoot, 'atelier', 'Aster.ara-pack.json'), tint = 'ffffff', ...extra] = process.argv.slice(2);
  const output = resolve(path);
  if (!output.startsWith(outputRoot + sep) || !output.endsWith('.ara-pack.json') || extra.length || !/^[a-f0-9]{6}$/i.test(tint))
    throw Error('Usage: node --import tsx examples/atelier/src/stocking-pack.mjs [out/Aster.ara-pack.json [RRGGBB]]');
  const source = await readFile(sourceFile, 'utf8');
  const result = await rebuildStockings(await stockingLibrary(), source, tint);
  if (tint.toLowerCase() === 'ffffff' && result !== source)
    throw Error('Rebuilt pack differs from the original Camelia reference.');
  await mkdir(dirname(output), { recursive: true });
  try {
    await writeFile(output, result, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (await readFile(output, 'utf8') !== result) throw Error(`Choose a new output path. ${output} contains a different pack.`);
  }
  console.log(output, Buffer.byteLength(result), 'bytes, SHA-256', sha256(result));
}
