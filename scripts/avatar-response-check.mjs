// node --test scripts/avatar-response-check.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fixture } from '../examples/secondary-motion/fixture.mjs';
import { withSprings } from '../packages/secondary-motion/binary.mjs';

test('VRM response CLI checks actual skinned vertices and detects bad profiles and collisions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'avatar-response-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const profile = JSON.parse(await readFile(new URL('../examples/secondary-motion/profile.json', import.meta.url)));
  const { vrm } = await fixture();
  const model = join(dir, 'fixture.vrm'), path = join(dir, 'zones.json'), out = join(dir, 'out.json');
  const script = fileURLToPath(new URL('./avatar-response.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [script, ...args, model], { encoding: 'utf8' });
  await writeFile(model, withSprings(vrm, profile));
  const auto = run('--out', out);
  assert.equal(auto.status, 0, auto.stderr || auto.stdout);
  const report = JSON.parse(await readFile(out));
  assert.equal(report.ok, true);
  const [result] = report.results;
  assert.equal(result.springs, 5);
  assert.equal(result.joints, 15);
  for (const { name } of profile.chains) {
    const zone = result.zones[name];
    assert.ok(zone.vertices > 0 && zone.gesturePeakMm > 1 && zone.peakRmsMm > 1);
    assert.ok(zone.chainTipsMm[name] > 1 && zone.residualMm < .1);
    assert.ok(zone.collisionChecks > 0);
  }

  async function configured(options) {
    await writeFile(path, JSON.stringify({ 'fixture.vrm': options }));
    return run('--profile', path);
  }
  const missing = await configured({ zones: { hem: { chains: ['absent'] } } });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Missing spring absent/);
  const wrongPin = await configured({ anchors: ['Mannequin'] });
  assert.equal(wrongPin.status, 1);
  assert.match(wrongPin.stderr, /spring weights on fixed anchor/);

  // An impossibly wide body capsule leaves the cords inside its surface.
  profile.colliders[0].radius = .8;
  await writeFile(model, withSprings(vrm, profile));
  const bad = await configured({
    zones: { cords: { mesh: 'Mannequin', chains: ['Left cord', 'Right cord'] } }, maxOverlapMm: .5,
  });
  assert.equal(bad.status, 1);
  const failed = JSON.parse(bad.stdout);
  assert.equal(failed.ok, false);
  assert.ok(failed.results[0].failures.includes('cords: collider penetration'));
  assert.ok(failed.results[0].zones.cords.overlapMm > .5);

  await writeFile(model, vrm);
  const rigid = run();
  assert.equal(rigid.status, 1);
  assert.match(rigid.stderr, /Expected VRM 1.0 with springs/);
});
