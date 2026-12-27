// Requires the optional Playwright install under examples/atelier/visor.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(new URL('../atelier/visor/package.json', import.meta.url));
const { chromium } = require('playwright');
const dir = resolve(process.argv[2] ?? 'out/motion');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 1350, height: 860 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  await page.goto(pathToFileURL(join(dir, 'Laboratorio.html')).href);
  await page.waitForSelector('#message[hidden]', { state: 'attached' });
  const measures = () => page.locator('#measures dd').allTextContents();
  const frame = () => page.locator('#seek').inputValue();
  const initial = await measures();
  assert.equal(initial.length, 5);
  assert(initial.every(n => parseFloat(n.replace(',', '.')) > 0.1));
  await page.screenshot({ path: join(dir, 'comparison.png') });
  await page.click('#close');
  await page.click('#tips');
  await page.click('[data-angle="35"]');
  await page.click('#next');
  assert.equal(await frame(), '40');
  await page.click('#prev');
  assert.deepEqual(await measures(), initial);
  for (const mode of ['rigid', 'dynamic', 'both']) {
    await page.click('[data-mode=' + mode + ']');
    for (const id of ['rigid', 'dynamic']) assert.equal(await page.isVisible('#' + id), mode === 'both' || id === mode);
  }
  await page.click('#reset');
  assert.equal(await frame(), '0');
  assert((await measures()).every(n => n === '0,0 cm'));
  await page.click('#play');
  await page.waitForFunction(() => Number(document.querySelector('#seek').value) > 0);
  await page.click('#play');
  await page.click('#reset');
  for (const [id, file] of [['vrm', 'mannequin.vrm'], ['glb', 'turn.glb'], ['profile', 'profile.json']]) {
    const next = page.waitForEvent('download');
    await page.click('#' + id);
    const download = await next;
    assert.equal(download.suggestedFilename(), file);
    assert((await readFile(await download.path())).equals(await readFile(join(dir, file))));
  }
  // An invalid profile leaves the current scene usable. Rebinding the same
  // file should produce the same motion and preserve all download options.
  const local = page.locator('#file');
  await local.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await page.waitForSelector('#status[data-error]');
  assert.equal((await measures()).length, 5);
  await local.setInputFiles(join(dir, 'mannequin.vrm'));
  await page.waitForSelector('#example:visible');
  assert.deepEqual(await measures(), initial);
  assert(!await page.isVisible('#glb'));
  await local.setInputFiles(join(dir, 'profile.json'));
  await page.waitForSelector('#profile:visible');
  assert.deepEqual(await measures(), initial);
  await page.click('#example');
  await page.waitForSelector('#glb:visible');
  await page.setViewportSize({ width: 393, height: 840 });
  await page.screenshot({ path: join(dir, 'mobile.png'), fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('Offline VRM comparison, fixed steps, controls, download bytes and mobile width passed.');
} finally {
  await browser.close();
}
