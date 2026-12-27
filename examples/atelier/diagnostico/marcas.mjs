/** Diagnóstico local. Solo se sustituye el PNG de Dress en una copia desechable del GLB. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { compare } from './marcas-medidas.mjs';

const here = import.meta.dirname;
const base = resolve(process.env.ATELIER ?? resolve(here, '..'));
const { panelAt } = await import(pathToFileURL(resolve(base, 'src/panel.mjs')).href);
const visor = createRequire(resolve(base, 'visor/package.json'));
const { chromium } = visor('playwright');
const { build } = visor('esbuild');
const input = resolve(process.argv[2] || resolve(base, 'modelo/Atelier.glb'));
const settings = { angles: [0, 37, 90, 180], clip: 'Reference', frame: 0, height: 1000, panel: 408, span: 1.79, z: 0.84 };
const stamps = [
  { name: 'falda', panel: 82, x: 911, y: 1624, rx: 12, ry: 20, rgb: [0, 221, 168] },
  { name: 'manga', panel: 163, x: 433, y: 1324, rx: 5, ry: 7, rgb: [227, 33, 123] },
];
const hash = (b) => createHash('sha256').update(b).digest('hex');
const round = (x) => +x.toFixed(2);
const align = (n) => (n + 3) & ~3;

function unpack(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.subarray(20, end).toString('utf8'));
  const bin = bytes.subarray(end + 8);
  assert.equal(bytes.readUInt32LE(end), bin.length);
  assert.equal(doc.buffers.length, 1);
  const view = (id) => {
    const v = doc.bufferViews[id], start = v.byteOffset || 0;
    assert(!v.buffer);
    return bin.subarray(start, start + v.byteLength);
  };
  return { doc, bin, view };
}

function replacePng(model, id, png) {
  const doc = structuredClone(model.doc);
  const v = doc.bufferViews[id];
  const start = v.byteOffset || 0;
  const end = start + align(v.byteLength);
  const shift = align(png.length) - align(v.byteLength);
  for (const w of doc.bufferViews) if ((w.byteOffset || 0) >= end) w.byteOffset += shift;
  v.byteLength = png.length;
  doc.buffers[0].byteLength += shift;
  const bin = Buffer.concat([model.bin.subarray(0, start), png, Buffer.alloc(align(png.length) - png.length), model.bin.subarray(end)]);
  const json = Buffer.from(JSON.stringify(doc));
  const size = align(json.length);
  const out = Buffer.alloc(28 + size + bin.length, 32);
  out.write('glTF');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(size, 12);
  out.write('JSON', 16);
  json.copy(out, 20);
  out.writeUInt32LE(bin.length, 20 + size);
  out.write('BIN\0', 24 + size);
  bin.copy(out, 28 + size);
  // Compare every view, including sparse morph deltas, animation channels, skin and indices.
  const check = unpack(out);
  for (const i of doc.bufferViews.keys()) assert.ok(check.view(i).equals(i === id ? png : model.view(i)), 'bufferView ' + i);
  return out;
}

async function paint(model) {
  const { doc, view } = model;
  assert.equal(doc.meshes.length, 1);
  assert.ok(doc.images.every((im) => im.bufferView !== undefined && !im.uri), 'Embedded textures required');
  const mesh = doc.meshes[0];
  const dress = mesh.primitives.find((p) => doc.materials[p.material].name === 'Dress');
  const mat = doc.materials[dress.material];
  const pbr = mat.pbrMetallicRoughness;
  assert.ok(mat.extensions?.KHR_materials_unlit);
  assert.deepEqual(pbr.baseColorFactor, [1, 1, 1, 1]);
  assert.equal(pbr.baseColorTexture.texCoord ?? 0, 0);
  const image = doc.images[doc.textures[pbr.baseColorTexture.index].source];
  assert.equal(image.mimeType, 'image/png');
  const { data, info } = await sharp(view(image.bufferView)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [2048, 2048, 4]);
  // Asymmetric dabs point to increasing U and V. Top-left UV origin, no vertical flip.
  for (const stamp of stamps) {
    const { x, y, rx, ry, rgb } = stamp;
    const centre = (y * info.width + x) * 4;
    stamp.before = Array.from(data.subarray(centre, centre + 3));
    stamp.texels = 0;
    for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) {
      const u = i / rx, v = j / ry;
      if (Math.hypot(u, v) > 0.78 && !(u > 0 && Math.abs(v) <= 1 - u) && !(v > 0 && Math.abs(u) <= 1 - v)) continue;
      assert.equal(panelAt((x + i + 0.5) / info.width, (y + j + 0.5) / info.height), stamp.panel);
      data.set(rgb, 4 * ((y + j) * info.width + x + i));
      stamp.texels++;
    }
  }
  const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  assert.ok((await sharp(png).ensureAlpha().raw().toBuffer()).equals(data), 'PNG is not lossless');
  const targets = mesh.extras.targetNames;
  assert.ok(new Set(targets).size >= 34);
  assert.ok(doc.animations.some((a) => a.name === settings.clip));
  assert.ok(['eyeBlinkLeft', 'eyeBlinkRight', 'jawOpen', 'mouthSmile'].every((n) => targets.includes(n)));
  assert.ok(mesh.primitives.every((p) => p.targets.length === targets.length));
  return {
    glb: replacePng(model, image.bufferView, png),
    checks: { unlit: true, baseColorFactor: pbr.baseColorFactor, atlas: [info.width, info.height], targets,
      clips: doc.animations.map((a) => a.name), unchangedBufferViews: doc.bufferViews.length - 1 },
    dress,
  };
}

// Conservative footprint. Include every triangle whose UV bounding box could
// sample the brush via bilinear filtering. Also find the centre in both axes.
function inspect({ doc, view }, dress, stamp) {
  function read(id, Type, component) {
    const a = doc.accessors[id], bytes = view(a.bufferView);
    assert.equal(a.componentType, component);
    assert.ok(!a.sparse && !doc.bufferViews[a.bufferView].byteStride);
    return new Type(bytes.buffer, bytes.byteOffset + (a.byteOffset || 0), a.count * ({ VEC3: 3, VEC2: 2, SCALAR: 1 })[a.type]);
  }
  const xyz = read(dress.attributes.POSITION, Float32Array, 5126);
  const uv = read(dress.attributes.TEXCOORD_0, Float32Array, 5126);
  const faces = read(dress.indices, Uint32Array, 5125);
  const x = (a) => uv[2 * a] * 2048 - 0.5, y = (a) => uv[2 * a + 1] * 2048 - 0.5;
  const vertices = new Set(), panels = new Set();
  const { x: cx, y: cy, rx, ry } = stamp;
  const probes = [[cx, cy], [cx - rx / 2, cy], [cx + rx / 2, cy], [cx, cy - ry / 2], [cx, cy + ry / 2]];
  const hits = probes.map(() => []);
  let triangles = 0;
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f], b = faces[f + 1], c = faces[f + 2];
    if (Math.min(x(a), x(b), x(c)) > cx + rx + 1 || Math.max(x(a), x(b), x(c)) < cx - rx - 1 ||
        Math.min(y(a), y(b), y(c)) > cy + ry + 1 || Math.max(y(a), y(b), y(c)) < cy - ry - 1) continue;
    triangles++;
    for (const i of [a, b, c]) {
      panels.add(panelAt(uv[2 * i], uv[2 * i + 1]));
      vertices.add(i);
    }
    const u = x(b) - x(a), v = y(b) - y(a), r = x(c) - x(a), s = y(c) - y(a);
    const det = u * s - v * r;
    assert.ok(det);
    probes.forEach(([i, j], index) => {
      const p = ((i - x(a)) * s - (j - y(a)) * r) / det, q = (u * (j - y(a)) - v * (i - x(a))) / det;
      if (p >= 0 && q >= 0 && p + q <= 1) hits[index].push({ ids: [a, b, c], weights: [1 - p - q, p, q] });
    });
  }
  assert.deepEqual([...panels], [stamp.panel], 'Colour reaches another panel');
  const point = ({ ids, weights }) => [0, 1, 2].map((k) => ids.reduce((sum, i, j) => sum + xyz[3 * i + k] * weights[j], 0));
  const distance = (a, b) => Math.hypot(...a.map((v, i) => 1000 * (v - b[i])));
  for (const samples of hits) {
    assert.ok(samples.length, 'Missing UV sample');
    assert.ok(samples.every((h) => distance(point(h), point(samples[0])) < 0.01), 'UV is repeated at another position');
  }
  const [centre, u0, u1, v0, v1] = hits.map((h) => point(h[0]));
  const radius = Math.max(...[...vertices].map((i) => distance(centre, xyz.subarray(3 * i, 3 * i + 3))));
  assert.ok(radius < 65, 'A remote fold samples the brush');
  const uMm = distance(u0, u1), vMm = distance(v0, v1);
  assert.ok(uMm > 3 && vMm > 3, 'Collapsed texture axis');
  const axes = [[u0, u1], [v0, v1]].map(([a, b]) => a.map((v, i) => round((b[i] - v) * 1000)));
  stamp.surface = { panels: [...panels], triangles, vertices: vertices.size, centreMm: centre.map((v) => round(v * 1000)),
    maxRadiusMm: round(radius), deltaUMm: axes[0], deltaVMm: axes[1] };
  if (stamp.panel === 82) {
    // src/atlas.py samples 22 pleats over columns 94..930 (19 intervals of 2 px each).
    const columns = [...vertices].map(x);
    const a = Math.min(...columns), b = Math.max(...columns);
    assert.ok(a > 892 && b < 930, 'Paint reaches a different pleat');
    Object.assign(stamp.surface, { pleat: 22, columns: [round(a), round(b)] });
  }
  return { vertices: [...vertices], centre: hits[0][0] };
}

const original = readFileSync(input), model = unpack(original);
const { glb, checks, dress } = await paint(model);
const regions = stamps.map((s) => inspect(model, dress, s));
const scratch = mkdtempSync(resolve(tmpdir(), 'aster-marcas-'));
const dst = (p) => resolve(scratch, p);

async function three() {
  const js = await build({ entryPoints: [resolve(here, 'marcas-tres.mjs')], bundle: true, write: false, format: 'iife' });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    chromiumSandbox: true,
    args: ['--mute-audio', '--disable-background-networking', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage();
    await page.route(/^https?:/i, (route) => route.abort());
    await page.setContent('<input type="file" multiple>');
    await page.setInputFiles('input', [input, dst('marcado.glb')]);
    await page.addScriptTag({ content: js.outputFiles[0].text });
    const { screens, report } = await page.evaluate((params) => window.checkMarks(params), { settings, regions });
    for (const [name, bytes] of Object.entries(screens)) writeFileSync(dst('three-' + name + '.png'), Buffer.from(bytes, 'base64'));
    writeFileSync(dst('three.json'), JSON.stringify(report));
  } finally {
    await browser.close();
  }
}

function blender(path, name, lights) {
  const { angles, height, panel, span, z, clip, frame } = settings;
  const proc = spawnSync(process.env.BLENDER || 'blender', [
    '-b', '-noaudio', '--factory-startup', '--offline-mode', '--disable-autoexec',
    '-t', process.env.HILOS || '2', '--python-exit-code', '1', '--python', resolve(base, 'src/camaras.py'),
    ...(lights ? ['--python', resolve(here, 'marcas.py')] : []),
    '--', path, 'body', String(span), String(z), String(height), ...angles.map(String),
  ], {
    stdio: 'inherit',
    env: {
      ...process.env, ALSOFT_DRIVERS: 'null', OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1',
      SAMPLES: '8', PANEL_WIDTH: String(panel / height), RENDER_NAME: name, OUTPUT_DIR: scratch,
      CLIPS: angles.map(() => clip + '@' + frame).join(','),
    },
  });
  if (proc.error) throw proc.error;
  assert.equal(proc.status, 0, 'Blender');
}

try {
  writeFileSync(dst('marcado.glb'), glb);
  await three();
  blender(input, 'blender-base', false);
  blender(dst('marcado.glb'), 'blender-on', true);
  assert.ok(readFileSync(input).equals(original));
  await compare({ settings, stamps, dst, here, input: hash(original), marked: hash(glb), checks });
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
