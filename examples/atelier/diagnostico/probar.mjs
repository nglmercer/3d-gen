// Requires the Playwright installed by the viewer. No server, no requests.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const dir = import.meta.dirname;
const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', { paths: [resolve(dir, '../visor'), resolve(dir, '../../kit')] }),
);
const data = JSON.parse(readFileSync(resolve(dir, 'medidas.json'), 'utf8'));
for (const b of data.boards) {
  const signature = createHash('sha256')
    .update(readFileSync(resolve(dir, b.file)))
    .digest('hex');
  assert.equal(signature, b.sha256, 'Re-run medir.mjs after replacing a sheet');
}
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  const page = await browser.newPage();
  page.on('request', (r) => {
    if (/^https?:/i.test(r.url())) errors.push(r.url());
  });
  await page.route(/^https?:/i, (r) => r.abort());
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(r.url()));
  await page.goto(pathToFileURL(resolve(dir, 'Comparar.html')).href);
  await page.waitForSelector('#metrics button');
  assert.deepEqual(await page.evaluate(() => window.asterBoards), data.boards);
  const shot = async (label) => {
    if (process.env.ASTER_SHOTS)
      await page.screenshot({
        path: resolve(process.env.ASTER_SHOTS, 'estudio-' + label + '.png'),
        fullPage: true,
      });
  };
  const fits = async () =>
    assert.deepEqual(
      await page.evaluate(() => {
        const bad = [];
        if (document.documentElement.scrollWidth > window.innerWidth + 1) bad.push('document');
        for (const el of document.querySelectorAll('button,figcaption,.tools,.labels,nav,#blend')) {
          if (!el.hidden && el.clientWidth && el.scrollWidth > el.clientWidth + 2)
            bad.push(el.textContent.trim());
        }
        for (const el of document.images) if (!el.complete || el.naturalWidth < 1400) bad.push(el.src);
        return bad;
      }),
      [],
    );
  for (const [width, height] of [
    [1365, 860],
    [965, 712],
    [768, 930],
    [390, 840],
    [320, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator('[data-view=frente]').click();
    await page.locator('[data-metric=hemToBelt]').click();
    await fits();
    if (width === 1365 || width === 390 || width === 320) await shot(width);
    for (const view of ['frente', 'tresCuartos', 'perfil', 'espalda']) {
      await page.locator(`[data-view="` + view + '"]').click();
      const count = await page.locator('#metrics button:visible').count();
      assert.equal(count, ['frente', 'espalda'].includes(view) ? 8 : 2);
      if (width === 1365 || width === 320)
        for (const el of await page.locator('#metrics button:visible').all()) {
          await el.click();
          assert.equal(await el.getAttribute('aria-pressed'), 'true');
          assert.equal(
            await page.locator('#n1').textContent(),
            await el.locator('span').last().textContent(),
          );
          assert((await page.locator('.paper path').count()) >= 4);
        }
      await fits();
    }
    await page.locator('[data-view=frente]').click();
    await page.locator('[data-metric=gapFromTopPct]').click();
    await page.locator('#over').click();
    await page.locator('#alpha').fill('35');
    assert.equal(await page.locator('#opacity').textContent(), '35 %');
    const rects = await page
      .locator('.paper')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    assert.equal(rects[0].x, rects[1].x);
    assert.equal(rects[0].y, rects[1].y);
    await fits();
    if (width === 1365 || width === 390) await shot(width + '-overlay');
    await page.uncheck('#guides');
    assert.equal(await page.locator('.paper path').count(), 0);
    await page.check('#guides');
    await page.locator('#diff').click();
    for (const [key, scores] of Object.entries(data.iou)) {
      await page.locator('[data-view="'+key+'"]').click();
      assert.equal(await page.locator('#summary').textContent(), 'Silueta compartida  ·  '+
        (100*scores.full).toFixed(1).replace('.',',') + ' %');
      const area = await page.locator('#silhouette').evaluate(el=>{
        const px = el.getContext('2d').getImageData(0,20,500,1000).data;
        let union = 0, shared = 0;
        for (let i=0; i<px.length; i+=4) {
          if (px[i] !== 250) union++;
          if (px[i] === 54) shared++;
        }
        return +(shared/union).toFixed(5);
      });
      assert.equal(area,scores.full);
      await fits();
      if ((width===1365 || width===320) && key==='frente') await shot(width+'-mapa');
    }
    await page.locator('#pair').click();
    assert(await page.locator('#blend').isHidden());
    await page.locator('summary').click();
    await fits();
    await page.locator('summary').click();
  }

  const pattern = JSON.parse(readFileSync(resolve(dir, 'patron.json'), 'utf8'));
  await page.locator('a[href="Cortes.html"]').click();
  await page.waitForSelector('#closest[d]:not([d=""])');
  const cuts = await page.evaluate(() => window.asterCuts);
  assert.equal(cuts.skirt.length, 15);
  const stageKeys = ['obj', 'glb_reposo', 'glb_idle_10'];
  for (const [i, stage] of stageKeys.entries()) {
    const planes = cuts.skirt.filter((c) => c.stage === stage);
    const ref = pattern.cortes_falda_enagua[[0, 2, 3][i]];
    assert.deepEqual(
      planes.map((p) => p.hits.length / 2),
      ref.cruces,
    );
    assert.deepEqual(planes.map((p) => p.gap), ref.separacion_mm);
    assert.ok(planes.every((p) => p.gap > .2 && !p.hits.length && p.pair.length === 4));
    assert.deepEqual(
      planes.map((p) => p.y),
      ref.y,
    );
  }
  for (const [width, height] of [
    [1365, 860],
    [965, 712],
    [768, 930],
    [390, 840],
    [320, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator('[data-zone=skirt]').click();
    await page.locator('[data-stage=obj]').click();
    await page.locator('#levels button').nth(3).click();
    await fits();
    if ([1365, 390, 320].includes(width)) await shot('cuts-' + width);
    if (width === 1365)
      for (const stage of stageKeys) {
        await page.locator('[data-stage="' + stage + '"]').click();
        const list = cuts.skirt.filter((c) => c.stage === stage);
        for (const [n, cut] of list.entries()) {
          await page.locator('#levels button').nth(n).click();
          assert.equal(await page.locator('#hits circle').count(), cut.hits.length / 2);
          for (const key of ['inner', 'outer']) {
            const bounds = await page.locator('#' + key + 'Path').evaluate((path) => {
              const b = path.getBBox(),
                v = path.ownerSVGElement.viewBox.baseVal;
              return (
                b.x >= v.x && b.y >= v.y && b.x + b.width <= v.x + v.width && b.y + b.height <= v.y + v.height
              );
            });
            assert(bounds, stage + ' plane ' + n + ' omits a contour');
          }
        }
      }
    await page.locator('#focus').click();
    assert.equal(await page.locator('#hits circle').count(), 0);
    assert.equal(await page.locator('#stepper').isHidden(), true);
    assert.equal(await page.locator('#zoom').textContent(), 'Detalle ×10');
    const lineLength = await page.locator('#closest').evaluate((p) => p.getTotalLength());
    const section = await page.evaluate(() => {
      const stage = document.querySelector('[data-stage][aria-pressed=true]').dataset.stage;
      return window.asterCuts.skirt.filter(c=>c.stage===stage)[Array.from(document.querySelectorAll('#levels button')).findIndex(b=>b.getAttribute('aria-pressed')==='true')];
    });
    assert(Math.abs(lineLength-section.gap)<.02);
    await fits();
    if (width === 1365) await shot('zoom-' + width);
    await page.locator('[data-zone=waist]').click();
    assert(await page.locator('#lens').isHidden());
    assert.equal(await page.locator('#innerWidth').textContent(), '234,36 mm');
    assert.equal(await page.locator('#outerWidth').textContent(), '279,32 mm');
    await fits();
    if (width === 1365 || width === 390) await shot('waist-' + width);
    await page.locator('[data-zone=neck]').click();
    const collarWidth = (key) => {
      const x = cuts.neck.find(c=>c.stage===key).outer.filter((_,i)=>!(i%2));
      const width = (Math.max(...x)-Math.min(...x))/100;
      assert(Math.abs(width-pattern.seccion_cuello_mm[key].gola.ancho)<.02);
      return width.toFixed(2).replace('.',',')+' mm';
    };
    assert.equal(await page.locator('#outerWidth').textContent(), collarWidth('glb_reposo'));
    await page.locator('[data-stage=glb_idle_10]').click();
    assert.equal(await page.locator('#outerWidth').textContent(), collarWidth('glb_idle_10'));
    await fits();
  }
  await page.locator('a[href="Comparar.html"]').click();
  await page.waitForSelector('#metrics button');
  console.log(
    'OK. 15 cuts checked against the 3D audit, minimum gap zoom, waist, neck, angles, desktop and mobile.',
  );
  await page.locator('a[href="Informe.html"]').click();
  assert.equal(await page.locator('aside a').count(), 8);
  assert.equal(await page.locator('article img').count(), 2);
  await page.evaluate(() =>
    Promise.all(
      Array.from(document.images, (el) => {
        el.loading = 'eager';
        return el.decode();
      }),
    ),
  );
  for (const width of [1365, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    assert(
      await page.evaluate(() =>
        Array.from(document.querySelectorAll('aside a')).every((el) => document.querySelector(el.hash)),
      ),
    );
  }
  const links = await page
    .locator('a[href],img[src],link[href]')
    .evaluateAll((all) => all.map((el) => el.href || el.src));
  for (const href of links)
    if (href.startsWith('file:')) {
      const url = new URL(href);
      url.hash = '';
      assert(readFileSync(url).length > 0, 'Missing local file');
    }
  const face = JSON.parse(readFileSync(resolve(dir, 'rasgos.json'), 'utf8'));
  await page.locator('a[href="Rasgos.html"]').click();
  for (const width of [1365, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    for (const set of [0, 1]) {
      await page.check('input[name=s][value="'+set+'"]');
      for (const view of [0,1,2,3]) {
        await page.check('input[name=v][value="'+view+'"]');
        const active = page.locator('section:visible');
        assert.equal(await active.count(),1);
        assert.equal(await active.getAttribute('class'),'s'+set+' v'+view);
        const pair=face.boards.slice(2*set,2*set+2);
        assert.deepEqual(await active.locator('svg image').evaluateAll(els=>els.map(i=>i.getAttribute('href'))),
          pair.map(b=>'../'+b.file));
        assert.equal(await active.locator('svg g:visible').count(),2);
        assert((await active.locator('tbody tr').count())>1);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
        if(view===0 && width===1365 && set===0) await shot('rostro');
      }
    }
    await page.uncheck('#marks');
    assert.equal(await page.locator('section:visible svg g:visible').count(),0);
    await page.check('#marks');
  }
  assert.deepEqual(errors, []);
  console.log(
    'OK. Two source hashes, four views, all available measurements, overlay, guides and responsive widths 1365, 965, 768, 390, 320. Offline.',
  );
} finally {
  await browser.close();
}
