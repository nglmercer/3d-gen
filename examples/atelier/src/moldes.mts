import { nodeLibrary } from '../../../scripts/node-assets';
import { applyTargets, targetWeights } from '../../../src/core/morph';
import { archFeet } from '../../../src/core/garments/heels';
import { referenceBodyObj } from '../../../src/core/packs/fit-garment';
import { DEFAULT_PARAMS } from '../../../src/core/params';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const dir = resolve(import.meta.dirname, '../pack/molde');
mkdirSync(dir, { recursive: true });
const lib = await nodeLibrary();
const sliders = new Map(lib.catalog.sliders.flatMap((g) => g.sliders.map((s) => [s.id, s] as const)));
for (const heel of [0, 0.055]) {
  const p = { ...DEFAULT_PARAMS, gender: 0 },
    c = applyTargets(lib, targetWeights(p, sliders)),
    r = lib.base.arrays.regions as Uint8Array;
  if (heel) archFeet(c, r, lib.base.meta.joints, heel);
  const f = lib.base.arrays.faceVerts as Uint32Array,
    lo = f.reduce((a, v) => Math.min(a, c[v * 3 + 1]), 1e9);
  const at = (v: number, d: number) => Number(((c[3 * v + d] - (d == 1 ? lo : 0)) / 10).toFixed(6));
  const xyz = Array.from(new Set(f), (v) => [r[v], at(v, 0), at(v, 1), at(v, 2)]);
  const joints = Object.fromEntries(
    Object.entries(lib.base.meta.joints).map(([k, v]) => [
      k,
      [0, 1, 2].map((d) => v.reduce((s, i) => s + at(i, d) / v.length, 0)),
    ]),
  );
  const base = resolve(dir, heel ? 'tacon55' : 'mujer');
  writeFileSync(base + '.obj', referenceBodyObj(lib, 'female', heel));
  writeFileSync(base + '.json', JSON.stringify({ xyz, joints }));
  if (!heel)
    console.log(
      Object.fromEntries(
        Object.entries(joints).filter(([k]) =>
          /^(upperarm01|lowerarm01|wrist|neck01|upperleg01|foot)\.?L?____head/.test(k),
        ),
      ),
      Math.max(...xyz.map((t) => t[2])),
    );
}
