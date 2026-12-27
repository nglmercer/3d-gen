import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

// Eight-bit sRGB throughout. Exclude the antialiased contour from colour
// measurements, but keep the entire frame when checking where the ink went.
const threshold = 12;
const rgb = (data, index) => Array.from(data.subarray(3 * index, 3 * index + 3));
const delta = (a, b, i = 0) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));

export async function compare({ settings, stamps, dst, here, input, marked, checks }) {
  const { angles, height, panel } = settings;
  const width = panel * angles.length;
  async function pixels(name) {
    const { data, info } = await sharp(dst(name + '.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [width, height, 3]);
    return data;
  }
  const three = JSON.parse(readFileSync(dst('three.json')));
  const blender = JSON.parse(readFileSync(dst('blender.json')));
  const mask = await pixels('three-mask');
  const inside = [];
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
    const i = y * width + x;
    if (mask[i * 3] < 255) continue;
    let valid = true;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      if (mask[3 * (i + dy * width + dx)] < 255) valid = false;
    if (valid) inside.push(i * 3);
  }
  assert.ok(inside.length > 50000);
  const result = { input, marked, settings, checks, stamps, players: { three, blender }, interiorPixels: inside.length, threshold };
  const original = {};
  for (const [name, report] of Object.entries(result.players)) {
    const base = await pixels(name + '-base'), on = await pixels(name + '-on'), off = await pixels(name + '-off');
    original[name] = base;
    const lights = { maxDressDelta: 0, highlights: 0, maxHighlightDelta: 0, pixelsChangingOutsideDress: 0 };
    for (const i of inside) {
      const d = delta(on, off, i);
      lights.maxDressDelta = Math.max(lights.maxDressDelta, d);
      if (Math.min(on[i], on[i + 1], on[i + 2]) >= 200) {
        lights.highlights++;
        lights.maxHighlightDelta = Math.max(lights.maxHighlightDelta, d);
      }
    }
    const views = angles.map((angle, view) => ({
      angle, outside: 0, maxOutsideDelta: 0,
      marks: stamps.map((stamp, n) => {
        const [x, y] = three.bounds[view][n].centre;
        const i = Math.floor(y) * width + Math.floor(x);
        return { name: stamp.name, pixels: 0, before: rgb(base, i), after: rgb(on, i) };
      }),
    }));
    for (let i = 0; i < width * height; i++) {
      if (!mask[i * 3] && delta(on, off, i * 3) > threshold) lights.pixelsChangingOutsideDress++;
      const d = delta(on, base, i * 3);
      if (!d) continue;
      const x = i % width, y = Math.floor(i / width), view = Math.floor(x / panel);
      // The 3 px safety margin includes rasterization and mipmap filtering.
      const n = three.bounds[view].findIndex(({ box: [l, t, r, b] }) => x >= l - 3 && y >= t - 3 && x <= r + 3 && y <= b + 3);
      const row = views[view];
      if (n < 0) {
        row.maxOutsideDelta = Math.max(row.maxOutsideDelta, d);
        if (d > threshold) row.outside++;
      } else if (d > threshold) row.marks[n].pixels++;
    }
    assert.ok(lights.pixelsChangingOutsideDress > 100, 'No response to lights outside garment');
    assert.ok(lights.highlights > 100 && lights.maxDressDelta <= 2, 'Lighting changed the unlit material');
    for (const row of views) {
      assert.equal(row.outside, 0, name + ' ink appeared outside projected area at ' + row.angle);
      row.marks.forEach((m, n) => {
        if (row.angle === 180) assert.equal(m.pixels, 0, 'Ink unexpectedly visible from behind');
        if (row.angle <= 40 || (row.angle === 90 && n === 1)) {
          assert.ok(m.pixels > 20, name + ' missing ' + m.name + ' ink at ' + row.angle);
          m.atlasBeforeDelta = delta(m.before, stamps[n].before);
          m.atlasAfterDelta = delta(m.after, stamps[n].rgb);
          assert.ok(m.atlasBeforeDelta <= threshold && m.atlasAfterDelta <= threshold,
            name + ' pixel colour does not match the atlas');
        } else {
          delete m.before;
          delete m.after;
        }
      });
    }
    Object.assign(report, { lights, views });
    console.log(name, 'lights', lights, 'outside', views.map((x) => x.outside));
  }
  const errors = inside.map((i) => delta(original.three, original.blender, i)).sort((a, b) => a - b);
  const q = (p) => errors[Math.floor((errors.length - 1) * p)];
  result.baseColorDelta = { median: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
  // Spatial filtering can disagree at thin trim and steep folds. Compare
  // all surface pixels above and also report flat patches in both players.
  const flat = inside.filter((i) => {
    for (const data of Object.values(original)) {
      for (const d of [-3, 3, -3 * width, 3 * width]) {
        if (Math.max(...[0, 1, 2].map((k) => Math.abs(data[i + k] - data[i + d + k]))) > 6) return false;
      }
    }
    return true;
  });
  const flatErrors = flat.map((i) => delta(original.three, original.blender, i)).sort((a, b) => a - b);
  result.flatDelta = { pixels: flat.length, p95: flatErrors[Math.floor((flat.length - 1) * 0.95)] };
  console.log('sRGB', result.baseColorDelta, 'on flat patches', result.flatDelta);
  assert.ok(result.baseColorDelta.median <= 3);
  assert.ok(flat.length > 10000 && result.flatDelta.p95 <= 6);
  for (const player of ['three', 'blender']) {
    await sharp(dst(player + '-on.png')).removeAlpha().png({ compressionLevel: 9 })
      .toFile(resolve(here, 'marcas-' + player + '.png'));
  }
  await detail(dst, here, panel);
  writeFileSync(resolve(here, 'marcas.json'), JSON.stringify(result, null, 2) + '\n');
}

// Comparison sheet. Only the labels are drawn, the crop pixels come directly
// from the regular glTF loader and the Blender import at the same scale.
async function detail(dst, here, panel) {
  const width = 1248, height = 812;
  const items = [], labels = [];
  for (const [n, name] of ['three-base', 'three-on', 'blender-base', 'blender-on'].entries()) {
    const left = 12 + n * 304 + (n >= 2 ? 8 : 0);
    const player = n < 2 ? 'Three.js' : 'Blender', state = n % 2 ? 'Marcas' : 'Original';
    labels.push(`<text x="${left + 150}" y="31">${player} · ${state}</text>`);
    for (let i = 0; i < 2; i++) {
      const input = await sharp(dst(name + '.png')).extract({ left: i * panel + 54, top: 151, width: 300, height: 376 })
        .removeAlpha().png().toBuffer();
      items.push({ input, left, top: 46 + i * 380 });
    }
  }
  const title = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="46">
    <g text-anchor="middle" fill="#f0f3f8" font-size="18" font-weight="600" font-family="DejaVu Sans, sans-serif">
      ${labels.join('')}
    </g></svg>`);
  await sharp({ create: { width, height, channels: 3, background: '#252438' } })
    .composite([...items, { input: title, left: 0, top: 0 }]).removeAlpha().png()
    .toFile(resolve(here, 'marcas-detalle.png'));
}
