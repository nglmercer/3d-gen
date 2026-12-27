/** Check the saved evidence offline, without the generated work/ directory or Blender. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const v2 = process.argv.includes('--v2');
const draft = v2 && process.argv.includes('--draft');
const here = resolve(import.meta.dirname, draft ? 'work/v2' : v2 ? 'v2' : '.');
const file = (name) => readFile(resolve(here, name));
const digest = async (name) => createHash('sha256').update(await file(name)).digest('hex');
const report = JSON.parse(await file('report.json'));
assert.equal(await digest('samples.csv'), report.samplesSHA256);
assert.equal(report.targets.length, 34);
assert.deepEqual(report.clips, ['Idle', 'Walk', 'Run', 'Wave', ...(v2 ? ['Reference'] : [])]);
const rows = (await file('samples.csv')).toString().trimEnd().split('\n').slice(1);
assert.equal(rows.length, v2 ? 2 * 3 * 57 : 6 * 3 * 56 + 4 * (56 + 22));
const shots = new Set();
for (const result of Object.values(report.cases)) {
  for (const error of Object.values(result.parity)) {
    assert(Math.max(error.panelMaxMm, error.jointsMaxMm) < report.toleranceMM);
  }
  for (const [name, hash] of Object.entries(result.screenshots)) {
    assert.equal(await digest('shots/' + name), hash, name);
    shots.add(name);
  }
}
if (v2) {
  const original = JSON.parse(await file(resolve(import.meta.dirname, 'report.json')));
  const source = (path) => resolve(import.meta.dirname, '..', path);
  assert.equal(shots.size, 18);
  assert.equal(report.inventory.v1.packSHA256, original.packSHA256);
  assert.deepEqual(report.targets, original.targets);
  const [control, matched, ...releases] = report.files;
  assert.equal(await digest('comparison.md'), report.comparisonSHA256);
  assert.equal(await digest('run.csv'), report.runSHA256);
  const run = (await file('run.csv')).toString().trimEnd().split('\n').slice(1);
  assert.equal(run.length, 88);
  for (const model of report.files) {
    const inventory = model.key === 'Control' ? report.inventory.v1 : report.inventory.v2;
    assert.equal(Object.values(model.bytesByType).reduce((a, b) => a + b, 0), model.glbBytes);
    assert.equal(model.bytesByType.atlas, inventory.atlasBytes);
    const items = run.filter(r => r.startsWith(model.key + ',three,Run,'));
    assert.deepEqual(items.map(r => Number(r.split(',')[3])), Array.from({ length: 22 }, (_, i) => i));
    if (releases.includes(model)) assert(items.every(row => rows.includes(row)));
  }
  const { rotationFingerprint, v1Fingerprint } = await import('./fingerprint.mjs');
  assert.equal(control.publishedSHA256, original.cases.dressA.sha256);
  assert.equal(control.rotationSHA256, v1Fingerprint);
  const rawControl = resolve(import.meta.dirname, 'work/v2/Control.glb');
  if (process.argv.includes('--with-models')) {
    const bytes = await readFile(rawControl);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), control.sha256);
    assert.equal(rotationFingerprint(bytes), v1Fingerprint);
  }
  assert.equal(control.recipeSHA256, matched.recipeSHA256);
  assert.deepEqual(control.clips, matched.clips);
  assert.equal(control.loops.Walk.samples, 33);
  assert.equal(await digest('feedback.json'), report.feedbackSHA256);
  const feedback = JSON.parse(await file('feedback.json'));
  assert.deepEqual(Object.keys(feedback).sort(), releases.map(m => m.key).sort());
  for (const model of [matched, ...releases]) {
    assert.equal(model.loops.Walk.samples, 34);
    assert.equal(model.loops.Walk.endSeconds, Math.fround(1.075));
    assert.equal(model.loops.Run.samples, 23);
    for (const { hemJoints, maxDegrees, maxHemDegrees } of Object.values(model.loops)) {
      assert.equal(hemJoints, 16);
      assert(maxDegrees < 0.001 && maxHemDegrees < 0.001);
    }
  }
  // A fresh clone can audit the saved evidence before building local GLBs.
  // The release command always requires both freshly built files.
  const local = process.argv.includes('--with-models') || releases.some(m => existsSync(source('modelo/' + m.key + '.glb')));
  for (const model of releases) {
    assert.equal(model.sha256, report.cases[model.key].sha256);
    assert.equal(model.recipeSHA256, await digest(source('modelo/' + model.key + '.params.json')));
    const glb = source('modelo/' + model.key + '.glb');
    if (!draft && local) assert.equal(model.sha256, await digest(glb));
    assert.deepEqual(model.clips, report.clips);
    assert.equal(model.skinJoints, report.cases[model.key].bones);
    const probe = feedback[model.key];
    assert.equal(probe.sha256, model.sha256);
    assert.equal(probe.packSHA256, report.inventory.v2.packSHA256);
    assert.equal(probe.method, 'WebGL2 transform feedback');
    assert.equal(probe.panelVertices, model.panelVertices);
    assert.equal(probe.outerTriangles, report.cases[model.key].triangles);
    assert(probe.testedTriangles >= probe.outerTriangles);
    const runFrames = draft ? [12, 21] : Array.from({length: 22}, (_, i) => i);
    assert.deepEqual(probe.traces.map(row => [row.clip, row.frame]),
      [['Idle', 10], ['Wave', 15], ['Walk', 0], ['Walk', 8], ['Walk', 24], ...runFrames.map(f => ['Run', f]), ['Reference', 0]]);
    assert(probe.liningVertices > 1000 && probe.upperRingVertices > 180);
    for (const row of probe.traces) {
      const errors = [row.skinMaxMm, row.clothMaxMm];
      if (!draft) errors.push(row.rawTraceMaxMm, row.builderTraceMaxMm, row.threeTraceMaxMm,
        Math.abs(row.threeFinalTraceMaxMm - row.movementMaxMm));
      assert(errors.every(mm => mm >= 0 && mm < report.toleranceMM), model.key + ' shader readback at ' + row.frame);
      assert(row.maxAllMm + 0.0001 >= row.movementMaxMm);
      for (const stage of ['before', 'after']) {
        const result = row.layers[stage];
        assert(result.minMm >= 0 && result.minMm <= result.medianMm && Number.isFinite(result.signedMinMm));
        assert(Number.isInteger(result.pairs) && result.pairs >= 0);
        assert(result.under02mm >= 0 && result.under02mm <= probe.liningVertices);
        if (!draft) {
          // Match the two 0.2 mm limits used by the separate full layer study.
          const tag = [model.key, row.clip, row.frame, stage].join(' ');
          assert(result.signedMinMm > 0.2 && result.minMm > 0.2, tag + ' lining clearance');
          assert.equal(result.under02mm, 0, tag + ' lining points near shell');
          assert.equal(result.pairs, 0, tag + ' lining/shell triangle contacts');
          assert.equal(result.shellSelfPairs, 0, tag + ' outer self-crossings');
          assert.equal(result.liningSelfPairs, 0, tag + ' lining self-crossings');
        }
      }
      if (!draft) {
        const tag = [model.key, row.clip, row.frame].join(' ');
        assert.deepEqual(row.contacts, {}, tag + ' contacts outside Dress');
        assert.equal(row.turnedOver90, 0, tag + ' flipped triangles');
        assert.equal(row.fellBelowAreaCutoff, 0, tag + ' collapsed triangles');
      }
      for (const part of Object.values(row.contacts)) {
        assert.equal(part.before + part.new - part.removed, part.after);
        assert(part.outerAfter <= part.after);
      }
    }
  }
  assert.equal(report.inventory.v2.packSHA256, await digest(source('pack/Aster.ara-pack.json')));
  assert(report.inventory.v2.remaining >= 0);
  for (const player of ['three', 'blender']) {
    const { loads } = report.imports[player];
    assert.equal(loads.length, 20);
    for (const model of report.files) {
      const subset = loads.filter((s) => s.key === model.key);
      assert.equal(subset.length, 5);
      assert(subset.every((s) => s.sha256 === model.sha256 && s.loadMs > 0));
    }
  }
  console.log(shots.size, 'images,', rows.length, 'poses,', run.length, 'plain GLB rows,',
    Object.values(feedback).reduce((n, probe) => n + probe.traces.length, 0), 'shader readbacks, 40 imports including warm-ups');
  process.exit(0);
}
assert.equal(shots.size, 47);
const { chromium } = createRequire(resolve(here, '../visor/package.json'))('playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/^https?:/, (r) => { errors.push(r.request().url()); return r.abort(); });
  await page.goto(pathToFileURL(resolve(here, 'gallery.html')).href);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 840 });
    for (const piece of ['dress', 'skirt', 'trousers']) for (const body of ['A', 'B']) for (const frame of ['12', '21']) {
      const names = await page.evaluate(async (choice) => {
        for (const [name, value] of Object.entries(choice)) document.forms[0].elements.namedItem(name).value = value;
        document.forms[0].dispatchEvent(new Event('change'));
        if (document.body.scrollWidth > innerWidth) throw Error('Horizontal overflow');
        return Promise.all([...document.images].map(async (image) => {
          await image.decode();
          if (image.naturalWidth !== 400 || image.naturalHeight !== 560) throw Error('Unexpected image size');
          return image.src.split('/').at(-1);
        }));
      }, { piece, body, frame });
      assert.equal(names.length, piece === 'trousers' ? 3 : 4);
      for (const name of names) assert(shots.has(name) && name.startsWith(piece + body) && name.endsWith('-' + frame + '.png'));
    }
  }
  assert.deepEqual(errors, []);
  console.log(shots.size, 'images,', rows.length, 'pose records, 24 gallery checks');
} finally {
  await browser.close();
}
