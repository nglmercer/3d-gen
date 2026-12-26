/** Check the saved evidence offline, without the generated work/ directory or Blender. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const file = (name) => readFile(resolve(here, name));
const digest = async (name) => createHash('sha256').update(await file(name)).digest('hex');
const { chromium } = createRequire(resolve(here, '../visor/package.json'))('playwright');
const report = JSON.parse(await file('report.json'));
assert.equal(await digest('samples.csv'), report.samplesSHA256);
assert.equal(report.targets.length, 34);
assert.deepEqual(report.clips, ['Idle', 'Walk', 'Run', 'Wave']);
const rows = (await file('samples.csv')).toString().trimEnd().split('\n').slice(1);
assert.equal(rows.length, 6 * 3 * 56 + 4 * (56 + 22));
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
assert.equal(shots.size, 47);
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
