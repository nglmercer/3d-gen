/** Run at the repository root with node --import tsx. No asset downloads or writes to the examples. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = (file) => import(pathToFileURL(resolve(file)).href);
const { readCharacterSettings } = await root('src/app/character-file.ts');
const { buildHuman } = await root('src/core/human.ts');
const { DEFAULT_EXPORT, planExport, runExport } = await root('src/export/index.ts');
const { nodeLibrary } = await root('scripts/node-assets.ts');
const viewer = createRequire(resolve('examples/atelier/visor/package.json'));
const validator = viewer('gltf-validator');
const lib = await nodeLibrary();
const out = resolve('out/estilos');
mkdirSync(out, { recursive: true });
const reports = [];
for (const name of ['Aster', 'Ren']) {
  const recipe = readFileSync(resolve(import.meta.dirname, name + '.params.json'), 'utf8');
  const ch = await buildHuman(lib, readCharacterSettings(recipe, lib.catalog));
  const plan = planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips: ['idle', 'walk', 'run', 'wave'] });
  const { data } = await runExport(lib, ch, plan);
  const file = name + '.glb';
  const bytes = Buffer.from(data);
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  const check = await validator.validateBytes(data, { uri: file, maxIssues: 500 });
  const row = {
    name: file,
    sha256: createHash('sha256').update(data).digest('hex'),
    bytes: data.length,
    rig: doc.skins[0].joints.length,
    targets: doc.meshes[0].extras.targetNames.length,
    clips: doc.animations.map((a) => a.name),
    triangles: doc.meshes[0].primitives.reduce((sum, p) => sum + doc.accessors[p.indices].count / 3, 0),
    validator: check.validatorVersion,
    errors: check.issues.numErrors,
    warnings: check.issues.numWarnings,
  };
  console.log(row);
  assert.equal(row.errors, 0);
  assert.equal(row.targets, 34);
  assert.equal(row.rig, 69);
  assert.deepEqual(row.clips, ['Idle', 'Walk', 'Run', 'Wave']);
  reports.push(row);
  writeFileSync(resolve(out, file), bytes);
}
writeFileSync(resolve(out, 'validation.json'), JSON.stringify(reports, null, 2) + '\n');
