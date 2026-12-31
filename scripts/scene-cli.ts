import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { createKernel, exportScene, generateScene, metrics, parseRecipe, STAGE_LIMIT } from '../src/generator';

const usage = `npm run generate:scene -- <villa|coupe|actor|entrance|wheel|recipe.json> [options]
  --out FILE.glb        Destination (default out/<kind>.glb). Add --force to overwrite.
  --stage               Require the Stage 3D limit of 8 MiB
  --backend ts|wasm     Default WASM if built, otherwise TS (villa and coupe)
  --seed N              Integer 0..4294967295
  --detail draft|fine   Default fine
  --bays 2..5 --cutaway Villa only
  --paint '#rrggbb' --wheelbase 2.45..2.85  Coupe only
  --clips idle,walk     Actor only. Needs public/assets from setup-assets.`;

async function run() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean' }, force: { type: 'boolean' }, stage: { type: 'boolean' },
    out: { type: 'string' }, backend: { type: 'string' }, clips: { type: 'string' },
    seed: { type: 'string' }, detail: { type: 'string' }, bays: { type: 'string' },
    cutaway: { type: 'boolean' }, paint: { type: 'string' }, wheelbase: { type: 'string' },
  } });
  if (values.help) return console.log(usage);
  if (positionals.length !== 1) throw Error(usage);
  const [source] = positionals;
  const { out, backend, clips, force, stage, ...overrides } = values;
  let bytes: Uint8Array, kind: string, report: object;
  if (source === 'actor') {
    if (backend || Object.keys(overrides).length) throw Error('Actor accepts --clips, --out, --stage and --force only');
    const { generateActor } = await import('../src/generator/actor');
    const { nodeLibrary } = await import('./node-assets');
    const actor = await generateActor(await nodeLibrary(), {}, clips?.split(','));
    bytes = actor.glb;
    kind = source;
    report = { bones: actor.character.rig.bones.length, morphs: actor.character.mesh.morphs?.names.length, clips: [...actor.clips.keys()] };
  } else if (source === 'entrance' || source === 'wheel') {
    if (backend || clips || Object.keys(overrides).some(key => key !== 'seed'))
      throw Error('Surface examples accept --seed, --out, --stage and --force only');
    const { generateDetail, samples } = await import('../src/generator/details');
    const { checkDetail } = await import('../src/core/props/detail-cost');
    const seed = overrides.seed === undefined ? 714 : Number(overrides.seed);
    bytes = generateDetail(source, seed);
    kind = source;
    report = { kind, seed, backend: 'ts', ...checkDetail(bytes.slice().buffer, samples[source].budget) };
  } else {
    if (clips !== undefined) throw Error('--clips needs actor');
    const file = source.endsWith('.json');
    if (file && Object.keys(overrides).length) throw Error('Put all scene settings in the recipe file');
    const input = file ? JSON.parse(await readFile(source, 'utf8')) : {
      kind: source,
      ...Object.fromEntries(Object.entries(overrides).map(([key, value]) =>
        [key, ['bays', 'seed', 'wheelbase'].includes(key) && typeof value === 'string' && value.trim() ? Number(value) : value])),
    };
    const recipe = parseRecipe(input);
    const url = new URL('../public/scene-kernel.wasm', import.meta.url);
    if (backend !== undefined && backend !== 'ts' && backend !== 'wasm') throw Error('Expected backend ts or wasm');
    if (backend === 'wasm' && !existsSync(url)) throw Error('Build the kernel first with npm run build:scene-kernel');
    const kernel = await createKernel(backend !== 'ts' && existsSync(url) ? await readFile(url) : undefined);
    const scene = generateScene(recipe, kernel);
    bytes = exportScene(scene);
    kind = recipe.kind;
    report = { recipe, backend: kernel.backend, ...metrics(scene) };
  }
  if (stage && bytes.byteLength > STAGE_LIMIT) throw Error('Over the Stage 3D limit of 8 MiB. Choose draft detail or fewer clips.');
  const output = out ?? `out/${kind}.glb`;
  if (!/\.glb$/i.test(output)) throw Error('Expected --out ending in .glb');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, bytes, { flag: force ? 'w' : 'wx' });
  console.log(JSON.stringify({ ...report, output, bytes: bytes.byteLength, fitsStage: bytes.byteLength <= STAGE_LIMIT }));
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
