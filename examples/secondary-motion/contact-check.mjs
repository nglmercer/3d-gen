import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(new URL('../atelier/visor/package.json',import.meta.url))('playwright');

const dir = process.argv[2];
const { frames } = JSON.parse(await readFile(join(dir,'report.json'),'utf8'));
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, offline: true });
  const errors = [];
  page.on('pageerror', e => { console.error(e.message); errors.push(e.message); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  page.on('console', m => { if (m.type() === 'error') { console.error(m.text().slice(0,250)); errors.push(m.text()); } });
  await page.goto(pathToFileURL(join(dir,'Ver.html')).href, { timeout: 120000 });
  await page.waitForSelector('#message[hidden]',{ state:'attached', timeout:120000 });
  const frame = async () => Number(await page.locator('#seek').inputValue());
  const peak = await frame();
  assert.equal(frames[peak].before, Math.max(...frames.map(f => f.before)));
  assert(peak > 0 && frames[peak].before > 0);
  assert.equal(parseInt(await page.locator('#before').textContent(),10),frames[peak].before);
  assert.equal(parseInt(await page.locator('#after').textContent(),10),frames[peak].after);
  console.log('Loaded at',peak,frames[peak].before,frames[peak].after);
  await page.screenshot({ path: join(dir,'comparison.png') });
  await page.click('#relief');
  await page.screenshot({ path: join(dir,'relief.png') });
  if (await page.isVisible('#reveal')) {
    for (const value of ['true','false']) {
      await page.click('#reveal');
      assert.equal(await page.getAttribute('#reveal','aria-pressed'),value);
    }
  }
  await page.click('#prev');
  assert.equal(await frame(),peak-1);
  await page.click('#peak');
  assert.equal(await frame(),peak);
  await page.click('#relief');
  await page.click('[data-mode="contact"]');
  assert(!await page.isVisible('#input'));
  await page.click('[data-mode="both"]');
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: join(dir,'mobile.png'),fullPage:true });
  assert.deepEqual(errors,[]);
  console.log('OK offline, controls, phone and desktop');
} finally {
  await browser.close();
}
