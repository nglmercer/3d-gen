import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClothSolver } from './cloth.mjs';

test('compact sweep agrees with scalar contacts across bit boundaries and rapid folds', () => {
  // Two strips and an isolated point crossing their faces. Change the widest
  // axis and create exact ties, with feature counts spanning multiple words.
  for (const width of [7, 8, 9, 16, 17]) {
    const triangles = [], inverseMass = [1];
    for (let sheet = 0; sheet < 2; sheet++) {
      for (let i = 0; i < width; i++) {
        const a = inverseMass.length;
        inverseMass.push(sheet, sheet);
        if (i) triangles.push(a-2, a-1, a, a, a-1, a+1);
      }
    }
    const patch = { inverseMass, triangles, thickness: .006, exclude: [0,1] };
    const scalar = createClothSolver(patch, { iterations: 3 });
    const compact = createClothSolver(patch, { iterations: 3, compact: true });
    let swept = 0;
    for (let frame = 0; frame < 8; frame++) {
      const h = frame % 2 ? -.08 : .08;
      const p = [.12, .04, h];
      for (let sheet = 0; sheet < 2; sheet++) {
        for (let i = 0; i < width; i++) {
          const x = i * .04 + sheet * .002;
          const z = sheet * (h * Math.cos(i * .6) + .001);
          p.push(x, 0, z, x, frame % 3 ? .08 : .8, z);
        }
      }
      const output = compact.solve(p);
      assert.deepEqual(output, scalar.solve(p));
      swept += output.swept;
    }
    assert.ok(swept > 0);
  }
});
