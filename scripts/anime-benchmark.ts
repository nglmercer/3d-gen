/** Compare complete GLBs on the same skeleton, wardrobe and clips. Requires the local assets and Chromium. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { readCharacterSettings } from '../src/app/character-file';
import { buildHuman } from '../src/core/human';
import { triangleCount } from '../src/core/mesh';
import type { HumanParams } from '../src/core/params';
import { DEFAULT_EXPORT, planExport, runExport } from '../src/export';
import { nodeLibrary } from './node-assets';
import type { FrameReport } from './anime-frames';

const out = resolve('out/anime-benchmark');
mkdirSync(out, { recursive: true });
const lib = await nodeLibrary();
const p = readCharacterSettings(readFileSync('examples/anime/aster.params.json', 'utf8'), lib.catalog);
const clips = ['idle', 'walk', 'run', 'wave'];
const variants: Record<string, Partial<HumanParams>> = {
  original: {},
  light: { animeHairDetail: 'light' },
  crop: { animeHair: 'crop' },
  'crop-light': { animeHair: 'crop', animeHairDetail: 'light' },
  windswept: { animeHair: 'windswept' },
  'windswept-light': { animeHair: 'windswept', animeHairDetail: 'light' },
};
const names = Object.keys(variants);
const rows = names.map((cut) => ({ cut, hairTriangles: 0, triangles: 0, bytes: 0, buildMs: [] as number[] }));
const median = (samples: number[]) => [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)];
let skeleton: string[] = [];
let animations: string[] = [];

// One export per variant warms the asset and atlas caches. Time just buildHuman on the next three passes.
for (let pass = 0; pass < 4; pass++) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[(i + 2 * pass) % rows.length];
    const params = { ...p, ...variants[row.cut] };
    const start = performance.now();
    const ch = await buildHuman(lib, params);
    const elapsed = performance.now() - start;
    if (pass) {
      row.buildMs.push(+elapsed.toFixed(2));
      continue;
    }
    const m = ch.mesh;
    row.triangles = triangleCount(m);
    row.hairTriangles = m.groups.find((g) => m.materials[g.material].name === 'Camellia hair')!.indices.length / 3;
    const { data } = await runExport(lib, ch, planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips }));
    const header = new DataView(data.buffer, data.byteOffset);
    const doc = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + header.getUint32(12, true))));
    const bones: string[] = doc.skins[0].joints.map((j: number) => doc.nodes[j].name);
    const actions: string[] = doc.animations.map((a: { name: string }) => a.name);
    if (!skeleton.length) {
      skeleton = bones;
      animations = actions;
    }
    assert.deepEqual(bones, skeleton);
    assert.deepEqual(actions, animations);
    assert.equal(actions.length, clips.length);
    row.bytes = data.length;
    writeFileSync(join(out, row.cut + '.glb'), data);
    console.log(row.cut, row.triangles, 'triangles,', row.bytes, 'bytes');
  }
}

// Bundle the small Three.js timing page separately from the app. Serve only the benchmark files on loopback.
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  cacheDir: join(out, 'cache'),
  build: {
    lib: { entry: resolve('scripts/anime-frames.ts'), formats: ['es'], fileName: () => 'frames.js' },
    outDir: out,
    emptyOutDir: false,
  },
});
const token = '/' + randomUUID();
const files = new Map(names.map((name) => ['/' + name + '.glb', name + '.glb']));
files.set('/frames.js', 'frames.js');
const page = `<script type="module">
  import { measure } from '/frames.js';
  const report = await measure(${JSON.stringify(names)}).catch(e => ({error: String(e)}));
  await fetch('${token}', {method:'POST', body:JSON.stringify(report)});
</script>`;
const profile = mkdtempSync(join(tmpdir(), 'ara-anime-'));
const frames = await new Promise<FrameReport>((done, fail) => {
  const server = createServer((req, res) => {
    const file = files.get(req.url ?? '');
    if (req.url === '/') res.writeHead(200, { 'Content-Type': 'text/html' }).end(page);
    else if (file) res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'model/gltf-binary' }).end(readFileSync(join(out, file)));
    else if (req.method === 'POST' && req.url === token) {
      let body = '';
      req.on('data', (chunk) => { body += chunk; if (body.length > 65536) req.destroy(); });
      req.on('end', () => {
        res.end();
        try {
          const report = JSON.parse(body);
          if (report.error) throw Error(report.error);
          done(report);
        } catch (error) { fail(error); }
      });
    } else res.writeHead(404).end();
  });
  server.on('error', fail);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const chrome = spawn(process.env.CHROME || 'chromium', [
      '--headless=new', '--mute-audio', '--no-first-run', '--disable-background-networking',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--user-data-dir=' + profile,
      'http://127.0.0.1:' + address.port,
    ], { stdio: ['ignore', 'ignore', 'inherit'] });
    const timer = setTimeout(() => {
      close();
      fail(Error('Chromium benchmark timed out'));
    }, 300000);
    chrome.on('error', fail);
    chrome.on('exit', (code) => fail(Error('Chromium exited before reporting frames, code ' + code)));
    const close = () => {
      clearTimeout(timer);
      server.close();
      chrome.kill();
    };
    // Clean up the one-use profile only after the child releases it.
    chrome.on('close', () => rmSync(profile, { recursive: true, force: true, maxRetries: 5 }));
    server.on('request', (_req, res) => {
      if (_req.url === token) res.once('finish', close);
    });
    chrome.on('error', close);
    chrome.on('exit', close);
  });
});
assert.deepEqual(Object.keys(frames.samples).sort(), [...names].sort());
const summary = rows.map(({ cut, buildMs, ...size }) => {
  const samples = frames.samples[cut];
  assert.equal(samples.length, 3);
  assert.ok(samples.every((s) => s.frames > 0 && s.triangles === size.triangles));
  return { cut, ...size, buildMs: median(buildMs), loadMs: median(samples.map((s) => s.loadMs)), fps: median(samples.map((s) => s.fps)) };
});
const result = { rig: p.rig, detail: p.detail, joints: skeleton.length, animations, cpu: cpus()[0].model, node: process.version, summary, rows, frames };
writeFileSync(join(out, 'results.json'), JSON.stringify(result, null, 2) + '\n');
console.log(frames.renderer);
console.table(summary);
