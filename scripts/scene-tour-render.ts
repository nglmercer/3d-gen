/** Silent 720p render of the editable Stage tour. See examples/scene-generator/tour.md. */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { preview: { type: 'boolean' } } });
const input = resolve(positionals[0] ?? 'out/villa-tour.stage.json');
if (positionals.length > 1 || !input.endsWith('.stage.json')) throw Error('Expected a single .stage.json project.');
const bytes = await readFile(input), doc = JSON.parse(bytes.toString());
const scene = doc.scenes?.[0], layer = scene?.layers?.[0];
if (doc.version !== 1 || doc.scenes?.length !== 1 || scene?.layers?.length !== 1 ||
    layer?.component !== 'Characters' || scene.duration !== 24_000 || layer.props?.actors?.length !== 0 ||
    !Array.isArray(layer.props?.shots) || !Array.isArray(layer.props.objects) ||
    layer.props.objects.filter((o: { kind: string }) => o.kind === 'model').length !== 2) {
  throw Error('Use the single 24-second villa tour created with scripts/scene-tour.ts.');
}
const base = input.slice(0, -'.stage.json'.length);
const film = base + (values.preview ? '-preview.mp4' : '.mp4');
if (existsSync(film)) throw Error('Output exists. Move this file before rendering again: ' + film);
const cache = base + '-frames-' + createHash('sha256').update(bytes).digest('hex').slice(0, 16);
await mkdir(cache, { recursive: true });
const origin = new URL(process.env.STAGE_URL ?? 'http://127.0.0.1:4195').origin;
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw Error('Use the local Stage Vite server.');
const name = (frame: number) => String(frame).padStart(4, '0') + '.jpg';
const fps = 24, frames = 24 * fps, step = values.preview ? fps * 4 : 1;
const list = Array.from({ length: frames / step }, (_, i) => name(i * step));
const width = 1280, height = 720, bitrate = 8_000_000;
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' });
  page.setDefaultTimeout(180_000);
  page.on('pageerror', error => console.error(error.message));
  // Load only the props, never the component source embedded in the document.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/tour.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><canvas></canvas>' });
    if (url.pathname === '/tour.json') return route.fulfill({ json: layer.props });
    if (url.pathname === '/codec.mjs') return route.fulfill({
      contentType: 'text/javascript', path: resolve('node_modules/mediabunny/dist/bundles/mediabunny.min.mjs'),
    });
    const file = url.pathname.slice(1);
    if (list.includes(file)) return route.fulfill({ contentType: 'image/jpeg', path: resolve(cache, file) });
    return route.continue();
  });
  await page.goto(origin + '/tour.html');
  const codec = '/codec.mjs';
  const supported = await page.evaluate(async ({ codec, width, height, bitrate }) => {
    const { canEncodeVideo }: typeof import('mediabunny') = await import(codec);
    return canEncodeVideo('avc', { width, height, bitrate });
  }, { codec, width, height, bitrate });
  if (!supported) throw Error('Choose a Chromium build with H.264 WebCodecs support.');
  console.log('Frame cache', cache);
  const missing = list.filter(file => !existsSync(resolve(cache, file)));
  if (missing.length) {
    const show = await page.evaluateHandle(async ({ module, width, height }) => {
      const { createShow } = await import(module);
      const canvas = document.querySelector('canvas')!;
      const show = await createShow(canvas, await (await fetch('/tour.json')).json());
      show.resize(width, height, 1);
      return { show, canvas };
    }, { module: '/src/rig/scene.ts', width, height });
    for (const file of missing) {
      const frame = parseInt(file, 10);
      const data = await show.evaluate(({ show, canvas }, ms) => {
        show.draw(ms);
        return canvas.toDataURL('image/jpeg', .94).split(',')[1];
      }, frame * 1000 / fps);
      await writeFile(resolve(cache, file), Buffer.from(data, 'base64'), { flag: 'wx' });
      if (frame % fps === 0) console.log('Rendered', frame / fps, 's');
    }
    await show.evaluate(({ show }) => show.dispose());
    await show.dispose();
  }
  // Use the same WebCodecs and Mediabunny stack as Ara Studio. A preview holds each view for four seconds.
  const movie = await page.evaluate(async ({ codec, list, width, height, bitrate, preview, fps }) => {
    const { BufferTarget, CanvasSource, Mp4OutputFormat, Output }: typeof import('mediabunny') = await import(codec);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    const target = new BufferTarget();
    const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
    const source = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 2 });
    const frameRate = preview ? 1 : fps;
    output.addVideoTrack(source, { frameRate });
    await output.start();
    let index = 0;
    for (const file of list) {
      const image = await createImageBitmap(await (await fetch('/' + file)).blob());
      if (image.width !== width || image.height !== height) throw Error('Unexpected frame size in ' + file);
      context.drawImage(image, 0, 0);
      image.close();
      for (let n = preview ? 4 : 1; n > 0; n--) await source.add(index++ / frameRate, 1 / frameRate);
    }
    source.close();
    await output.finalize();
    const reader = new FileReader();
    const done = new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
    });
    reader.readAsDataURL(new Blob([target.buffer!]));
    return done;
  }, { codec, list, width, height, bitrate, preview: values.preview, fps });
  await writeFile(film, Buffer.from(movie, 'base64'), { flag: 'wx' });
  console.log(film);
} finally {
  await browser.close();
}
