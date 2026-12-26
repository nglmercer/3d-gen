/** Check the saved evidence offline, without the generated work/ directory or Blender. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
  assert.equal(control.sha256, original.cases.dressA.sha256);
  assert.equal(control.recipeSHA256, matched.recipeSHA256);
  assert.deepEqual(control.clips, matched.clips);
  for (const model of releases) {
    assert.equal(model.sha256, report.cases[model.key].sha256);
    assert.equal(model.recipeSHA256, await digest(source('modelo/' + model.key + '.params.json')));
    assert.deepEqual(model.clips, report.clips);
    assert.equal(model.skinJoints, report.cases[model.key].bones);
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
  console.log(shots.size, 'images,', rows.length, 'pose records, 40 timed imports');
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
