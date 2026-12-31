/** Exercise the built worker, GLB preview and downloads. Optional CHROME and SHOTS paths. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'vite';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { readGlb } from '../src/core/glb';
import { parseRecipe, sceneId } from '../src/generator/recipe';

const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const outDir = await mkdtemp(join(tmpdir(), 'ara-scene-'));
const wasm = 'public/scene-kernel.wasm';
async function test() {
  await build({ configFile: 'scripts/scene-vite.ts', logLevel: 'error', build: { outDir } });
  const server = spawn(process.execPath, ['start.mjs'], { cwd: outDir, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const [message] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(30_000) });
    const url = /http:\/\/127\.0\.0\.1:\d+\//.exec(message.toString())![0];
    const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/chromium',
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'] });
    try {
      const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
      page.setDefaultTimeout(120_000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const check = async (id: string, expected: 'Rust / WASM' | 'TypeScript', mobile = false) => {
        await page.waitForFunction(() => {
          const status = document.getElementById('status')!.textContent!;
          return !/^(Preparing|Building)/.test(status);
        });
        assert.deepEqual(errors, []);
        assert.equal(await page.locator('#status').textContent(), '');
        assert.equal(await page.locator('#engine').textContent(), expected);
        assert.equal(await page.locator('#save').isEnabled(), true);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const image = await page.screenshot({ path: shots && join(shots, id + '.png'), fullPage: mobile });
        const region = mobile ? { left: 10, top: 110, width: 360, height: 250 }
          : { left: 110, top: 160, width: 800, height: 560 };
        const raw = await sharp(image).extract(region).removeAlpha().raw().toBuffer();
        let shaded = 0;
        for (let i = 0; i < raw.length; i += 3) if (raw[i] + raw[i+1] + raw[i+2] < 560) shaded++;
        const coverage = shaded / (raw.length / 3);
        assert.ok(coverage > .025, 'No model visible on ' + id);
        console.log(id, expected, await page.locator('#size').textContent(), (coverage * 100).toFixed(1) + '% shaded');
      };
      const download = async (id: string) => {
        const file = page.waitForEvent('download');
        await page.locator('#' + id).click();
        return readFile(await (await file).path());
      };
      const engine = existsSync(wasm) ? 'Rust / WASM' : 'TypeScript';
      await page.goto(url);
      await check('villa', engine);
      const villa = await download('save');
      const recipe = await download('recipe');
      const design = parseRecipe(JSON.parse(recipe.toString()));
      assert.equal(sceneId(design), sceneId(parseRecipe({ kind: 'villa' })));
      assert.deepEqual(readGlb(Uint8Array.from(villa).buffer)?.json.extras?.ara_recipe, design);
      const camera = page.getByRole('combobox', { name: 'Camera view' });
      for (const name of ['Lounge', 'Kitchen', 'Bedroom']) {
        await camera.selectOption(name);
        await check(name.toLowerCase(), engine);
      }
      await page.locator('#cutaway').check();
      await check('interior', engine);
      await page.getByText('Coupé', { exact: true }).click();
      await check('coupe', engine);
      await page.getByRole('button', { name: 'Open doors' }).click();
      await check('doors', engine);
      await page.getByRole('button', { name: 'Close doors' }).click();
      await camera.selectOption('Dashboard');
      await check('dashboard', engine);
      await camera.selectOption('Rear view');
      await check('rear', engine);
      const picker = page.locator('#load');
      await picker.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"kind":"villa","seed":-1}') });
      await page.getByText(/Invalid recipe/).waitFor();
      assert.ok(await page.locator('#save').isDisabled());
      await picker.setInputFiles({ name: 'design.json', mimeType: 'application/json', buffer: recipe });
      await page.getByRole('heading', { name: 'Coastal villa' }).waitFor();
      assert.ok(villa.equals(await download('save')), 'Recipe replay changed the GLB');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.route('**/scene-kernel.wasm', route => route.fulfill({ status: 404 }));
      await page.reload();
      await check('mobile', 'TypeScript', true);
      assert.ok(villa.equals(await download('save')), 'TypeScript fallback changed the GLB');
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  } finally { server.kill(); }
}
try { await test(); } finally { await rm(outDir, { recursive: true, force: true }); }
