/** Five warm iterations. Report end-to-end and per-phase medians for each recipe separately. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createKernel, exportScene, generateScene, metrics, sceneId, type RecipeInput } from '../src/generator';

const file = new URL('../public/scene-kernel.wasm', import.meta.url);
const kernels = [await createKernel()];
if (existsSync(file)) kernels.push(await createKernel(readFileSync(file)));
const inputs: RecipeInput[] = [
  { kind: 'villa' }, { kind: 'villa', cutaway: true }, { kind: 'villa', detail: 'draft' },
  { kind: 'coupe' }, { kind: 'coupe', detail: 'draft' },
];
const median = (values: number[]) => +values.sort((a, b) => a-b)[2].toFixed(2);
for (const input of inputs) {
  const series = kernels.map(() => ({ generate: [] as number[], export: [] as number[], total: [] as number[] }));
  let digest: string | undefined;
  for (let run = 0; run <= 5; run++) {
    for (let j = 0; j < kernels.length; j++) {
      const i = (j + run) % kernels.length, start = performance.now();
      const scene = generateScene(input, kernels[i]);
      const ready = performance.now();
      const bytes = exportScene(scene);
      const end = performance.now();
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      if (digest === undefined) {
        digest = sha256;
        console.log(JSON.stringify({ id: sceneId(scene.recipe), ...metrics(scene), bytes: bytes.length, sha256 }));
      }
      assert.equal(digest, sha256);
      if (run) {
        series[i].generate.push(ready - start);
        series[i].export.push(end - ready);
        series[i].total.push(end - start);
      }
    }
  }
  for (const [i, { generate, export: encode, total }] of series.entries())
    console.log(kernels[i].backend, 'median ms (5 warm)', { generate: median(generate), export: median(encode), total: median(total) });
}
