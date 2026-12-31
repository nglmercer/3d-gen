/**
 * Optional Stage Engine integration check, tested with RemakeLive/stage-engine c34c5c1.
 * In extensions/stage-characters run bun install --frozen-lockfile, then
 * node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4195
 * Generate villa, coupe and actor with npm run generate:scene -- <kind> --stage.
 * Run node --import tsx scripts/scene-stage-check.ts [GLB directory] with optional STAGE_URL, CHROME and SHOTS.
 * Set STAGE_EXAMPLES=1 to also check interior, touring, entrance and wheel GLBs.
 * Set STAGE_EXAMPLES=atelier to check only the dedicated Atelier/Lirio previews.
 */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const url = process.env.STAGE_URL ?? 'http://127.0.0.1:4195/?view=scene';
const inputs = process.argv[2] ?? fileURLToPath(new URL('../out/', import.meta.url));
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });

// Imported objects start at [0, 0, 4] in the empty Stage scene.
const views = process.env.STAGE_EXAMPLES === 'atelier' ? [
  { kind: 'atelier', from: [.65, 1.2, 6.75], to: [0, .9, 4] },
  { kind: 'lirio', from: [.65, 1.2, 6.75], to: [0, .9, 4] },
] : [
  { kind: 'villa', from: [11, 13, 29], to: [0, 2.15, 6] },
  { kind: 'coupe', from: [-3.6, 1.8, 7.6], to: [0, .7, 4.3] },
  { kind: 'actor', from: [.65, 1.2, 6.75], to: [0, .9, 4] },
];

if (process.env.STAGE_EXAMPLES === '1') views.push(
  { kind: 'interior', from: [7, 21, 25], to: [0, 1.8, 6] },
  { kind: 'touring', from: [4.2, 1.7, 7], to: [0, .7, 4.3] },
  { kind: 'entrance', from: [1.4, 2, 8.4], to: [0, 1.55, 4] },
  { kind: 'wheel', from: [1.1, .56, 4.7], to: [0, .34, 4] },
);

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ locale: 'es-PE', viewport: { width: 1600, height: 960 } });
  page.setDefaultTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const preview = page.getByLabel('Vista previa 3D');
  async function ready() {
    await page.locator('main[aria-busy="false"]').waitFor();
    assert.deepEqual(await page.getByRole('main').getByRole('alert').allTextContents(), []);
    assert.deepEqual(errors, []);
  }
  async function empty() {
    await button('Ejemplos').click();
    await button('Escena vacía').click();
    await ready();
  }
  async function coordinate(name: string, value: number) {
    const field = page.getByRole('spinbutton', { name, exact: true });
    if (Number(await field.inputValue()) === value) return;
    await field.fill(String(value));
    await field.press('Tab');
  }
  async function frame() {
    // Sample the rendered canvas independently of inspector selections and UI overlays.
    const encoded = await preview.evaluate(async (canvas: HTMLCanvasElement) => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const small = document.createElement('canvas');
      small.width = 256;
      small.height = 144;
      const ctx = small.getContext('2d')!;
      ctx.drawImage(canvas, 0, 0, small.width, small.height);
      // Avoid serializing 147,456 individual numbers over the browser transport.
      const rgba = ctx.getImageData(0, 0, small.width, small.height).data;
      let bytes = '';
      for (let i = 0; i < rgba.length; i += 16384) bytes += String.fromCharCode(...rgba.subarray(i, i + 16384));
      return btoa(bytes);
    });
    return Buffer.from(encoded, 'base64');
  }
  function changed(a: Buffer, b: Buffer) {
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]) > 30) count++;
    }
    return count / (a.length / 4);
  }
  async function modelReady(name: string) {
    const model = button(name);
    await model.or(page.getByRole('status')).first().waitFor();
    assert.ok(await model.isVisible(), `${name} import failed: ${await page.getByRole('status').allTextContents()}`);
    await ready();
  }
  async function save(name: string, bytes: Buffer) {
    const pending = page.waitForEvent('download');
    await button('Exportar Stage').click();
    const download = await pending;
    const buffer = await readFile(await download.path());
    const objects = JSON.parse(buffer.toString()).scenes[0].layers[0].props.objects;
    assert.equal(objects.length, 1);
    assert.equal(objects[0].kind, 'model');
    assert.equal(objects[0].name, name);
    assert.ok(Buffer.from(objects[0].glb, 'base64').equals(bytes), `${name} changed in the Stage document`);
    return { name: download.suggestedFilename(), mimeType: 'application/json', buffer };
  }

  await page.goto(url);
  await ready();
  for (const { kind, from, to } of views) {
    const name = `${kind}.glb`;
    const bytes = await readFile(join(inputs, name));
    await empty();
    for (const [label, vector] of [['Cámara', from], ['Objetivo', to]] as const) {
      for (const [i, value] of vector.entries()) await coordinate(`${label} ${'XYZ'[i]}`, value);
    }
    const baseline = await frame();
    await button('Añadir objeto').click();
    await page.getByLabel('Importar GLB').setInputFiles({ name, mimeType: 'model/gltf-binary', buffer: bytes });
    await modelReady(name);
    // The villa's local origin sits at its walkable floor. Expose the pool above Stage's ground plane.
    if (kind === 'villa' || kind === 'interior') {
      await coordinate('Posición Y', 1.5);
      await button(name).click();
    }
    const rendered = await frame();
    const coverage = changed(baseline, rendered);
    assert.ok(coverage > .01, `${name} changed only ${coverage * 100}% of the empty preview`);
    if (shots) await page.screenshot({ path: join(shots, `stage-${kind}.png`) });
    const saved = await save(name, bytes);

    // Clear the editor first so failed imports cannot pass by reusing the old scene or autosave.
    await empty();
    await button(name).waitFor({ state: 'detached' });
    await page.getByLabel('Abrir documento').setInputFiles(saved);
    await modelReady(name);
    const drift = changed(rendered, await frame());
    assert.ok(drift < .005, `${name} preview changed after reopening by ${drift * 100}%`);
    await save(name, bytes);
    console.log(`Stage OK · ${name} · ${bytes.length} bytes preserved · ${(coverage * 100).toFixed(1)}% preview changed · ${(drift * 100).toFixed(2)}% reload difference`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
