/** Controlled replay, including fixed-pose holds, measured after the plain and adjusted paths. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { HemProxy } from './proxy.js';

const root = import.meta.dirname;
const work = resolve(root, 'work');
const { build } = createRequire(resolve(root, '../visor/package.json'))('esbuild');
const spec = JSON.parse(await readFile(resolve(work, 'cases.json'), 'utf8'));
const load = async (file) => {
  const data = await readFile(resolve(work, file));
  return new Float32Array(data.buffer, data.byteOffset, data.length / 4);
};
const round = (x) => +x.toFixed(4);
const percentile = (v, p) => round([...v].sort((a, b) => a - b)[Math.ceil(p * v.length) - 1]);
const timing = (v) => ({ medianMs: percentile(v, 0.50), p95Ms: percentile(v, 0.95) });
const displacement = (a, b) => {
  let max = 0;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i] - b[i], y = a[i + 1] - b[i + 1], z = a[i + 2] - b[i + 2];
    max = Math.max(max, x * x + y * y + z * z);
  }
  return round(Math.sqrt(max) * 1000);
};
async function size(file) {
  const output = await build({ entryPoints: [resolve(root, file)], bundle: true, minify: true,
    format: 'esm', target: 'es2022', external: ['three'], write: false });
  const data = output.outputFiles[0].contents;
  return { esmBytes: data.length, gzipBytes: gzipSync(data, { level: 9 }).length };
}
const results = {
  node: process.version,
  adapter: await size('correction.js'),
  proxy: await size('proxy.js'),
  cases: {},
};

for (const item of spec.cases.filter((c) => c.sidecarBytes)) {
  const { key } = item;
  const rest = await load(key + '.rest');
  const input = await load(key + '.adjusted');
  const stride = rest.length + 6 * 3;
  const run = spec.frames.flatMap(([clip], i) => clip === 'Run' ? [input.subarray(i * stride, (i + 1) * stride)] : []);
  assert.equal(run.length, 22);
  const t0 = performance.now();
  const proxy = new HemProxy(rest, item.radii);
  const setupMs = round(performance.now() - t0);
  const sim = [], transfer = [], stops = [];
  const trace = new Float32Array(stride * run.length);
  let last, first, penultimate, seam, repeated;
  const steps = [], sourceSteps = [];
  for (let loop = 0; loop < 9; loop++) {
    for (const [i, frame] of run.entries()) {
      const start = performance.now();
      proxy.step(frame, !loop && !i);
      const mid = performance.now();
      const output = proxy.transfer(frame);
      const end = performance.now();
      if (loop >= 3) {
        sim.push(mid - start);
        transfer.push(end - mid);
      }
      if (loop < 7) continue;
      if (!i) {
        if (loop === 7) first = output.slice();
        else {
          seam = displacement(output, last);
          repeated = displacement(output, first);
        }
      } else if (loop === 8) {
        steps.push(displacement(output, last));
        sourceSteps.push(displacement(frame.subarray(0, rest.length), run[i - 1]));
      }
      if (loop === 8) {
        trace.set(frame, i * stride);
        trace.set(output, i * stride);
      }
      last = output.slice();
    }
  }
  for (const i of [12, 21]) {
    // Stop the input pose abruptly and watch the secondary offsets settle for one second.
    for (const frame of run.slice(0, i + 1)) {
      proxy.step(frame);
      penultimate = proxy.transfer(frame).slice();
    }
    const stopped = penultimate;
    const motion = [];
    for (let k = 0; k < 30; k++) {
      proxy.step(run[i]);
      const current = proxy.transfer(run[i]).slice();
      motion.push(displacement(current, penultimate));
      penultimate = current;
    }
    stops.push({ frame: i, firstStepMm: motion[0], sixthStepMm: motion[5], finalStepMm: motion.at(-1),
      travelAt1sMm: displacement(penultimate, stopped) });
    assert(motion[0] > 0.01 && motion.at(-1) < 0.1);
    // Restore the end-of-loop history before the next stop test.
    for (let j = 0; j < 3; j++) for (const frame of run) proxy.step(frame);
  }
  const index = await readFile(resolve(work, key + '.ids'));
  const ids = new Uint32Array(index.buffer, index.byteOffset, index.length / 4);
  const result = {
    sha256: item.sha256, nodes: proxy.at.length, pinnedVertexIds: [...proxy.at.slice(0, 24)].map((i) => ids[i]),
    setupMs, bindingBytes: proxy.at.byteLength + proxy.map.byteLength + proxy.weights.byteLength,
    samples: sim.length, solver: timing(sim), transfer: timing(transfer),
    total: timing(sim.map((t, i) => t + transfer[i])),
    loop: { firstFrameDriftMm: repeated, seamMm: seam, interiorP95Mm: percentile(steps, 0.95),
      withoutProxySeamMm: displacement(run[0].subarray(0, rest.length), run.at(-1)),
      withoutProxyInteriorP95Mm: percentile(sourceSteps, 0.95) },
    stops,
  };
  assert(repeated < 0.01 && Number.isFinite(seam));
  results.cases[key] = result;
  await writeFile(resolve(work, key + '.proxy'), Buffer.from(trace.buffer));
  console.log(key, result.total, result.loop, result.stops);
}
await writeFile(resolve(work, 'motion.json'), JSON.stringify(results, null, 2) + '\n');
