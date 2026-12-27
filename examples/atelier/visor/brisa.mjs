/** Render the actual offline player at fixed clip times. No network or recording device. */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] || join(root, 'renders/brisa'));
const fps = 24;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1290, height: 990 } });
  page.on('pageerror', (e) => console.error(e));
  await page.goto(pathToFileURL(join(root, 'Ver.html')).href + '#modelo');
  await page.waitForSelector('#stage[data-ready]', { timeout: 90000 });
  await page.addStyleTag({
    content: '#stage{width:760px!important;height:920px!important;min-height:0!important}',
  });
  await page.waitForTimeout(390);
  const click = (selector) => page.locator(selector).evaluate((el) => el.click());
  await click('[data-frame=face]');
  await click('[data-clip=Breeze]');
  const frame = async (t) =>
    page
      .evaluate((time) => {
        const seek = document.querySelector('#time');
        seek.value = String(time);
        seek.dispatchEvent(new Event('input'));
        const input = document.querySelector('#scene');
        if (input.width !== 760 || input.height !== 920) throw Error([input.width, input.height]);
        const output = document.createElement('canvas');
        output.width = 720;
        output.height = 800;
        const ctx = output.getContext('2d');
        ctx.fillStyle = '#f8f6f4';
        ctx.fillRect(0, 0, 720, 800);
        ctx.drawImage(input, 20, 60, 720, 800, 0, 0, 720, 800);
        return output.toDataURL('image/png').split(',')[1];
      }, t)
      .then((s) => Buffer.from(s, 'base64'));
  const store = (name, image) => writeFile(join(out, name + '.png'), image);
  await frame(0.05);
  const stage = await page.locator('#scene').boundingBox();
  const pan = async (amount) => {
    const x = stage.x + 360,
      y = stage.y + 380;
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x, y + amount, { steps: 2 });
    await page.mouse.up({ button: 'right' });
  };
  const exposures = [
    [0, 0],
    [37, 54],
    [180, -224],
  ];
  for (const [shot, [angle, offset]] of exposures.entries()) {
    await click('[data-frame=body]');
    await click('[data-frame=face]');
    await click('[data-angle="' + angle + '"]');
    if (offset) await pan(offset);
    const image = await frame(1);
    assert(image.length > 8000);
    await store('control-' + shot, image);
    console.log('Control', shot);
    if (process.argv.includes('--preview')) continue;
    const count = 3 * fps;
    for (let f = 0; f < count; f++) {
      const t = (f + 0.2) / fps + (shot === 1 ? 0.71 : 0);
      await store(String(count * shot + f).padStart(4, '0'), await frame(t));
      if (f % 24 === 0) console.log(shot, f);
    }
  }
} finally {
  await browser.close();
}
