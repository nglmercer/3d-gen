/** Run after vite build --config packages/cli/vite.config.ts. Never downloads character data. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), dist = join(root, 'packages/cli/dist');
const cli = join(dist, 'cli.js'), wasm = join(dist, 'scene-kernel.wasm');
assert.ok(existsSync(cli), 'Build the CLI first with npx vite build --config packages/cli/vite.config.ts');
const work = mkdtempSync(join(tmpdir(), 'ara3d-scene-'));
const assets = resolve(process.env.ARA3D_DATA || join(root, 'public/assets'));

function run(args: string[], failure?: RegExp, data = assets) {
  const result = spawnSync(process.execPath, args, {
    cwd: args[0] === '--import' ? root : work, encoding: 'utf8',
    env: { ...process.env, ARA3D_TELEMETRY: '0', ARA3D_DATA: data },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, failure ? 1 : 0, args.join(' ') + '\n' + result.stderr);
  if (failure) assert.match(result.stderr, failure);
  return result.stdout;
}

try {
  const source = ['--import', 'tsx', 'scripts/scene-cli.ts'];
  assert.match(run([cli, '--help']), /ara3d scene/);
  assert.match(run([cli, 'scene', '--help']), /^ara3d scene/);
  for (const entry of [source, [cli, 'scene']]) {
    run([...entry, 'coupe', '--wheelbase', '1'], /wheelbase must be a number between 2.45 and 2.85/);
  }
  run([cli, 'scene', 'actor', '--backend='], /Actor accepts/);
  run([cli, 'scene', 'wheel', '--clips='], /Surface examples accept/);
  run([cli, 'scene', 'entrance', '--seed='], /uint32 surface seed/);
  run([...source, 'actor', '--out', join(work, 'missing.glb')], /Missing local actor data.*ARA3D_DATA.*setup-assets/, join(work, 'absent'));
  const recipe = join(work, 'touring.json');
  writeFileSync(recipe, JSON.stringify({ kind: 'coupe', seed: 13, detail: 'draft', paint: '#176467', wheelbase: 2.72 }));
  const reference = join(work, 'reference.glb');
  run([...source, recipe, '--stage', '--out', reference, '--backend', 'ts']);
  const bytes = readFileSync(reference);
  const report = JSON.parse(run([cli, 'scene', recipe, '--stage']));
  assert.equal(report.backend, existsSync(wasm) ? 'wasm' : 'ts');
  assert.equal(report.output, 'out/coupe.glb');
  assert.ok(report.fitsStage && readFileSync(join(work, report.output)).equals(bytes));
  if (existsSync(wasm)) {
    assert.ok(readFileSync(wasm).equals(readFileSync(join(root, 'public/scene-kernel.wasm'))));
    assert.match(readFileSync(join(dist, 'third-party/SCENE-KERNEL-MIT.txt'), 'utf8'), /MIT License/);
  }

  // Exercise a plain install, regardless of whether the checkout has built the optional Rust kernel.
  writeFileSync(join(work, 'package.json'), '{"type":"module"}');
  for (const file of readdirSync(dist)) if (/\.m?js$/.test(file)) copyFileSync(join(dist, file), join(work, file));
  const portable = [join(work, 'cli.js'), 'scene', recipe];
  run([...portable, '--backend', 'wasm'], /scene-kernel.wasm/);
  const target = join(work, 'out/coupe.glb');
  writeFileSync(target, 'keep');
  run(portable, /EEXIST/);
  assert.equal(readFileSync(target, 'utf8'), 'keep');
  assert.equal(JSON.parse(run([...portable, '--force'])).backend, 'ts');
  assert.ok(readFileSync(target).equals(bytes));

  run([cli, 'scene', 'villa', '--cutaway', '--detail', 'draft', '--stage']);
  const checked = JSON.parse(run([cli, 'set', 'check', 'out/villa.glb', '--json']));
  assert.equal(checked.set.kind, 'ara-studio-set');
  if (existsSync(join(assets, 'catalog.json'))) {
    const actor = JSON.parse(run([cli, 'scene', 'actor', '--clips', 'idle,walk', '--stage']));
    assert.deepEqual(actor.clips, ['idle', 'walk']);
    assert.ok(actor.bones && actor.morphs && actor.fitsStage);
    const local = join(work, 'local-actor.glb');
    run([...source, 'actor', '--out', local, '--stage']);
    assert.ok(readFileSync(join(work, actor.output)).equals(readFileSync(local)));
  }
  console.log('Scene CLI, source parity, optional kernel, overwrite protection and set import passed');
} finally {
  rmSync(work, { recursive: true, force: true });
}
