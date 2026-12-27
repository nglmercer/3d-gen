/** Drive the actual builder and a separate empty page. All requests must stay on loopback. */
import { createRequire } from 'node:module';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const here = import.meta.dirname;
const v2 = process.argv.includes('--v2');
const feedback = process.argv.includes('--feedback');
const controls = process.argv.includes('--controls');
if (controls && (!v2 || feedback)) throw Error('Use --v2 --controls');
if (feedback && !v2) throw Error('Use --v2 --feedback');
const work = resolve(here, v2 ? 'work/v2' : 'work');
const shots = resolve(v2 ? work : here, 'shots');
const { chromium } = createRequire(resolve(here, '../visor/package.json'))('playwright');
const spec = JSON.parse(await readFile(resolve(work, 'cases.json'), 'utf8'));
const defaults = v2 ? ['builder', 'three', 'cost'] : ['builder', 'three', 'adjusted'];
const modes = controls ? ['three'] : feedback ? ['builder'] : process.env.PLAYERS?.split(',') ?? defaults;
if (modes.some((m) => !defaults.includes(m))) throw Error('Unknown player');
const selected = process.argv.slice(2).filter((arg) => !['--v2', '--feedback', '--controls'].includes(arg));
const cases = spec.cases.filter((item) => !selected.length || selected.includes(item.key));
if (!cases.length) throw Error('Expected a case key, e.g. dressA');
await mkdir(shots, { recursive: true });
const base = '/examples/atelier/players/';
const server = await createServer({
  configFile: false,
  cacheDir: resolve(work, 'vite'),
  logLevel: 'error',
  optimizeDeps: { entries: ['app/index.html', 'examples/atelier/players/playback.js'],
    include: ['three', 'three/examples/jsm/loaders/FBXLoader.js', 'three/examples/jsm/loaders/GLTFLoader.js'] },
  server: {
    host: '127.0.0.1', port: 0, hmr: false, watch: null,
    fs: { allow: [process.cwd(), await realpath('node_modules'), await realpath('public/assets')] },
  },
});
let browser;
try {
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ args: [
    '--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
  ] });
  for (const player of modes) {
    const page = await browser.newPage({ viewport: { width: 1240, height: 800 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('response', (r) => { if (r.status() >= 400) console.warn(r.status(), r.url().slice(0, 160)); });
    page.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 250)); });
    page.on('pageerror', (e) => { console.error(e.message); errors.push(e.message); });
    await page.route(/^https?:/, (r) => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    const url = origin + (player === 'builder' ? '/app/#demo' : base + 'independent.html');
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
    if (player === 'builder') await page.waitForFunction(() => window.ara?.store.current, null, { timeout: 120000 });
    const info = await page.evaluate(async ({ base, player, v2, historical }) => {
      window.study = await import(base + 'playback.js');
      return window.study.prepare(player, v2, historical);
    }, { base, player, v2, historical: spec.historical });
    if (player === 'builder' && info.packSHA256 !== (v2 ? spec.inventory.v2.packSHA256 : spec.packSHA256))
      throw Error('Builder loaded a different garment pack than the fixture generator');
    console.log(player, info);
    if (player === 'cost') {
      const loads = await page.evaluate((files) => window.study.loadCosts(files), spec.files);
      if (errors.length) throw Error(errors.join('\n'));
      await writeFile(resolve(work, 'three-cost.json'), JSON.stringify({ ...info, browser: browser.version(), loads }));
      await page.close();
      continue;
    }
    const compare = v2 && player === 'three' ? spec.controls : [];
    for (const item of [...(controls ? [] : cases), ...compare]) {
      if (player === 'adjusted' && !item.sidecarBytes) continue;
      const { key } = item;
      // Send binary arrays by intercepted POST. There is no server-side write endpoint.
      const path = origin + base + 'receive/' + key;
      const payloads = new Map();
      await page.route(path + '/*', async (route) => {
        const kind = route.request().url().split('/').at(-1);
        payloads.set(kind, route.request().postDataBuffer());
        await route.fulfill({ status: 200, body: 'ok' });
      });
      // After the main captures replay both four-clip controls on the same loader.
      const test = compare.includes(item) ? { ...spec, traceOnly: true,
        clips: spec.files.find(f => f.key === key).clips, frames: spec.frames.filter(([name]) => name === 'Run') } : spec;
      const result = await page.evaluate(async ({ spec, item, path, feedback }) =>
        window.study.measure(spec, item, path, feedback), { spec: test, item, path, feedback });
      if (feedback) {
        const prefix = resolve(work, key + '.feedback.');
        for (const kind of ['indices', 'hang', ...result.traces.map(row => row.clip + row.frame)]) {
          if (!payloads.get(kind)?.length) throw Error('Missing ' + kind);
          await writeFile(prefix + kind, payloads.get(kind));
        }
        await writeFile(prefix + 'json', JSON.stringify({ ...info, browser: browser.version(), sha256: item.sha256, ...result }));
        await page.unroute(path + '/*');
        console.log(key, result.traces.length, 'shader readbacks');
        if (errors.length) throw Error(errors.join('\n'));
        continue;
      }
      const captures = test.traceOnly ? [] : v2 ? ['12', '21', 'reference'] : ['12', '21'];
      for (const kind of [player, ...captures, ...(player === 'builder' ? ['raw'] : [])]) {
        if (!payloads.get(kind)?.length) throw Error('Missing ' + kind);
        const file = captures.includes(kind) ? resolve(shots, [key, player, kind].join('-') + '.png') :
          resolve(work, key + '.' + kind);
        await writeFile(file, payloads.get(kind));
      }
      await page.unroute(path + '/*');
      if (player === 'builder' && item.body === 'A') {
        await page.screenshot({ path: resolve(shots, key + '-editor.png'), timeout: 30000 });
      }
      await writeFile(resolve(work, key + '.' + player + '.json'), JSON.stringify({
        ...info, browser: browser.version(), sha256: item.sha256, ...result,
      }));
      console.log(player, key, result.loadMs, 'ms', test.traceOnly ? '22 trace samples' : result.frameMs.length + ' frames');
      if (errors.length) throw Error(errors.join('\n'));
    }
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
