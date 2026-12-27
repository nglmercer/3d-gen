/** node --import tsx scripts/anime-portrait-check.ts
 * The Soft + Windswept camellia in local head space. No assets, body, renderer or GLB needed.
 * Test the petal surfaces, not the pin stem which is embedded in the hair by design.
 */
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import sharp from 'sharp';
import { Box3, Ray, Triangle, Vector3 } from 'three';
import { AssetLibrary } from '../src/core/assets';
import { faceShapeNames } from '../src/core/face';
import { head as buildHead } from '../src/core/looks/anime';
import { drawFace, faceShape } from '../src/core/looks/anime/face';
import { drawHair } from '../src/core/looks/anime/hair';
import { drawOrnament } from '../src/core/looks/anime/ornament';
import { swatch } from '../src/core/looks/anime/paint';
import { surface, type Surface } from '../src/core/looks/anime/surface';
import { DEFAULT_PARAMS } from '../src/core/params';

// All three cuts can change the hair half of the atlas, never the Soft face or its morphs.
const lib = new AssetLibrary({ read: async path => assert.fail('Unexpected asset request: ' + path) });
async function portrait(animeHair: 'bob' | 'crop' | 'windswept') {
  const params = { ...DEFAULT_PARAMS, animeFace: 'soft', animeHair, eyes: 'bluegreen', faceShapes: true } as const;
  const { parts } = buildHead(lib, params, key => [0, key === 'head____tail' ? 374 : 0, 0], 0, faceShapeNames(true), []);
  const [mesh, material] = parts[0];
  const texture = await sharp(await lib.texture(material.map!)).extract({ left: 0, top: 0, width: 512, height: 832 }).raw().toBuffer();
  return { mesh, texture };
}
const soft = await portrait('windswept');
for (const cut of ['bob', 'crop'] as const) {
  const other = await portrait(cut);
  assert(isDeepStrictEqual(other.mesh, soft.mesh), 'Soft mesh or morphs changed for ' + cut);
  assert(other.texture.equals(soft.texture), 'Soft facial texture changed for ' + cut);
}
console.log('Soft geometry, morphs and facial atlas match across all three cuts.');

type Face = { tri: Triangle; box: Box3 };
const [left, row] = swatch('petal', 0);
const [right] = swatch('petal', 1);

function triangles(s: Surface, petalsOnly = false) {
  const m = s.finish();
  const out: Face[] = [];
  const point = (i: number) => new Vector3().fromArray(m.positions, 3 * m.faceVerts[i]);
  for (let i = 0; i < m.faceVerts.length; i += 4) {
    const k = 2 * m.faceUVs[i];
    const u = 1024 * m.uvs[k], v = 1024 * (1 - m.uvs[k + 1]);
    if (petalsOnly && (u < left || u > right || v !== row)) continue;
    // Match the quad diagonal used by MeshAssembler.
    const a = point(i), b = point(i + 1), c = point(i + 2), d = point(i + 3);
    for (const tri of [new Triangle(a, b, c), new Triangle(a, c, d)])
      out.push({ tri, box: new Box3().setFromPoints([tri.a, tri.b, tri.c]) });
  }
  return out;
}

const ray = new Ray(), hit = new Vector3();
function crosses(a: Vector3, b: Vector3, t: Triangle) {
  ray.origin.copy(a);
  ray.direction.subVectors(b, a).normalize();
  return !!ray.intersectTriangle(t.a, t.b, t.c, false, hit) && a.distanceToSquared(hit) <= a.distanceToSquared(b);
}
function edges(a: Triangle, b: Triangle) {
  return crosses(a.a, a.b, b) || crosses(a.a, a.c, b) || crosses(a.b, a.c, b);
}
function contacts(petals: Face[], other: Face[]) {
  // Check only nearby triangles. This tests crossings, not the distance between parallel surfaces.
  const bounds = new Box3();
  for (const p of petals) bounds.union(p.box);
  const nearby = other.filter(t => bounds.intersectsBox(t.box));
  let count = 0;
  for (const a of petals) for (const b of nearby)
    if (a.box.intersectsBox(b.box) && (edges(a.tri, b.tri) || edges(b.tri, a.tri))) count++;
  return count;
}

// Positive control for the intersection test, including edge order and both windings.
const sample = new Triangle(new Vector3(), new Vector3(2, 0, 0), new Vector3(0, 2, 0));
const through = new Triangle(new Vector3(1, .2, 1), new Vector3(1, .2, -1), new Vector3(3, .2, 1));
assert(edges(through, sample));
assert(edges(sample, through));

for (const [low, light] of [[false, false], [false, true], [true, true]]) {
  const blank = () => surface([0, 0, 0], 1, -1, [], [], false);
  const head = surface([0, 0, 0], 1, -1, [], [], false, faceShape({}, true));
  const hair = blank(), flower = blank();
  drawFace(head, low, true, true);
  drawHair(hair, light, 'windswept', true, true);
  drawOrnament(flower, low, 'windswept', true);
  const petals = triangles(flower, true);
  assert.equal(petals.length, 11 * 2 * (low ? 7 : 12) ** 2);
  const hairCrossings = contacts(petals, triangles(hair));
  const faceCrossings = contacts(petals, triangles(head));
  console.log({ low, light, petals: petals.length, hairCrossings, faceCrossings });
  assert.equal(hairCrossings, 0);
  assert.equal(faceCrossings, 0);
}
