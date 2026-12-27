/**
 * Measure isolated sensitivities of the *actual* fitted Camelia pack in Ara.
 * From the 3d-gen root, run node --import tsx examples/atelier/diagnostico/controles.mts.
 * No OBJ, recipe, export, pose or source data are modified.
 */
import { panelAt } from '../src/panel.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const dir = import.meta.dirname;
const api = (name: string) => import(pathToFileURL(resolve(name + '.ts')).href);
const { nodeLibrary } = await api('scripts/node-assets');
const { buildHuman } = await api('src/core/human');
const { readCharacterSettings } = await api('src/app/character-file');
const { registerPack } = await api('src/core/packs/index');
const { skeletonDefs } = await api('src/core/rig/rig');
const { tailorFigure } = await api('src/core/looks/anime/proportions');
const { archFeet } = await api('src/core/garments/heels');
const { applyTargets, targetWeights } = await api('src/core/morph');
const { REGION } = await api('src/core/garments/body');
const lib = await nodeLibrary();
const packText = readFileSync(resolve(dir, '../pack/Aster.ara-pack.json'), 'utf8');
const recipe = readFileSync(resolve(dir, '../modelo/Atelier.params.json'), 'utf8');
const { pack } = registerPack(packText);
const heel = pack.garments.find((g) => g.id === 'botines').heel;
assert.equal(heel, 0.055);
const sliders = new Map(lib.catalog.sliders.flatMap((g) => g.sliders.map((s) => [s.id, s])));
const torso = 'torso/torso-scale-horiz',
  waist = 'hip/hip-waist';
assert(sliders.has(torso) && sliders.has(waist));
const cases = [
  ['Atelier', {}],
  ['Molde estándar', { animeProportions: 0 }],
  ['Transición', { animeProportions: .5 }],
  ['Torso −1', { modifiers: { [torso]: -1 } }],
  ['Cintura +1', { modifiers: { [waist]: 1 } }],
  ['Proporciones 1', { proportions: 1 }],
  ['Peso 0,25', { weight: 0.25 }],
  ['Conjunto', { modifiers: { [torso]: -1, [waist]: 1 }, proportions: 1, weight: 0.25 }],
] as const;
const round = (x: number) => Number(x.toFixed(3));
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const span = (xs: number[]) => {
  assert(xs.length > 0 && xs.every(Number.isFinite));
  return Math.max(...xs) - Math.min(...xs);
};

// Intersect the full body under the dress, before hidden faces are removed.
// Align the world-space belt to the same feet-on-floor shift used by buildHuman.
function section(p, rig, beltCenter: number) {
  const c = applyTargets(lib, targetWeights(p, sliders));
  const { regions, faceVerts: f } = lib.base.arrays;
  archFeet(c, regions, lib.base.meta.joints, heel);
  if (p.animeProportions) {
    const joint = (name: string) => {
      const ids = lib.base.meta.joints[name];
      return [0,1,2].map(d => ids.reduce((sum, i) => sum + c[3*i+d],0) / ids.length);
    };
    tailorFigure(p.animeProportions, joint, c, []);
  }
  const defs = skeletonDefs(lib, { type: p.rig, face: p.faceBones });
  const shifts = ['LeftUpLeg', 'RightUpLeg', 'LeftArm', 'RightArm'].map((name) => {
    const joint = defs.find((d) => d.name === name).head;
    const ids = lib.base.meta.joints[joint];
    const nativeY = ids.reduce((sum, i) => sum + c[3 * i + 1], 0) / ids.length;
    return rig.bones.find((b) => b.name === name).head[1] * 1000 - nativeY * 100;
  });
  assert(span(shifts) < 0.001, 'Inconsistent body alignment');
  const plane = (beltCenter - shifts[0]) / 100;
  const valid = (i: number) => regions[i] === REGION.torso || regions[i] === REGION.hips;
  const x: number[] = [],
    z: number[] = [];
  for (let f0 = 0; f0 < f.length; f0 += 4)
    for (let e = 0; e < 4; e++) {
      const i = f[f0 + e],
        j = f[f0 + ((e + 1) % 4)];
      if (!valid(i) || !valid(j)) continue;
      const y0 = c[i * 3 + 1],
        y1 = c[j * 3 + 1];
      if (y0 > plane === y1 > plane) continue;
      const t = (plane - y0) / (y1 - y0);
      x.push(100 * (c[i * 3] + t * (c[j * 3] - c[i * 3])));
      z.push(100 * (c[i * 3 + 2] + t * (c[j * 3 + 2] - c[i * 3 + 2])));
    }
  return { torsoMm: round(span(x)), depthMm: round(span(z)) };
}

async function measure(name: string, changes: object) {
  const p = readCharacterSettings(JSON.stringify({ ...JSON.parse(recipe), ...changes }), lib.catalog);
  for (const [key, v] of Object.entries(changes)) {
    if (key === 'modifiers') for (const [id, x] of Object.entries(v)) assert.equal(p.modifiers[id], x);
    else assert.equal(p[key], v);
  }
  const { mesh: m, rig } = await buildHuman(lib, p);
  assert.equal(rig.restPose, 'A');
  const g = m.groups.find((g) => m.materials[g.material].name === 'Dress');
  const ids = Array.from(new Set<number>(g.indices));
  const cell = (i: number) => panelAt(m.uvs[2 * i],1 - m.uvs[2 * i + 1]);
  const coord = (i: number, d = 0) => 1000 * m.positions[3 * i + d];
  const part = (cells: number[]) => ids.filter((i) => cells.includes(cell(i)));
  const width = (is: number[]) => span(is.map((i) => coord(i)));
  const belt = part([133]),
    skirt = part([82]),
    cape = part([34, 35, 36, 42, 43, 44]);
  const by = belt.map((i) => coord(i, 1));
  const beltCenter = (Math.min(...by) + Math.max(...by)) / 2;
  const hem = Math.min(...skirt.map((i) => coord(i, 1)));
  const ys = m.positions.filter((_, i) => i % 3 === 1);
  const height =
    1000 * (ys.reduce((a, b) => Math.max(a, b), -Infinity) - ys.reduce((a, b) => Math.min(a, b), Infinity));
  assert(Number.isFinite(height) && height > 1000 && height < 2500);
  assert(beltCenter > hem && width(belt) < width(skirt));
  return {
    name,
    changes,
    heightMm: round(height),
    ...section(p, rig, beltCenter),
    beltMm: round(width(belt)),
    skirtMm: round(width(skirt)),
    capeMm: round(width(cape)),
    beltPct: round((100 * width(belt)) / height),
    beltFromTopPct: round(100 - (100 * beltCenter) / height),
    skirtFromTopPct: round(100 - (100 * hem) / height),
    skirtToBelt: round(width(skirt) / width(belt)),
  };
}
const samples = [];
for (const [name, settings] of cases) {
  samples.push(await measure(name, settings));
  console.log(samples.at(-1));
}
// Compare independently decoded glTF surfaces against the in-memory build.
const base = JSON.parse(readFileSync(resolve(dir, 'patron.json'), 'utf8')).dimensiones_mm.glb_reposo;
for (const [measured, key] of [[samples[0].beltMm, 'cinturon'], [samples[0].skirtMm, 'falda_exterior'],
  [samples[0].capeMm, 'capa_con_ribete_y_forro']] as const)
  assert(Math.abs(measured - base[key].ancho) < .05, 'Rebuild patron.json and check UV selection for ' + key);
assert(samples[0].beltMm < samples[2].beltMm && samples[2].beltMm < samples[1].beltMm);
const result = { recipeSHA256: hash(recipe), packSHA256: hash(packText), pose: 'bind / A', samples };
const dst = resolve(dir, 'controles.json');
const text = JSON.stringify(result, null, 2) + '\n';
if (process.argv.includes('--check')) assert.equal(readFileSync(dst, 'utf8'), text);
else writeFileSync(dst, text);
