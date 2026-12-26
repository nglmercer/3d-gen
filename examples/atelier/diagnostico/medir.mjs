// Fixed panels and search bands refer to the two source boards in this example.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const sharp = createRequire(resolve('package.json'))('sharp');
const dir = import.meta.dirname;
const files = ['../referencias/Aster.png', '../modelo/cuatro-vistas.png'];
async function board(file, threshold = 22) {
  const raw = readFileSync(resolve(dir, file));
  const {
    data,
    info: { width: w, height: h, channels },
  } = await sharp(raw).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (channels !== 3) throw Error('Expected RGB');
  const mask = new Uint8Array(w * h);
  const bg = [0, 1, 2].map((ch) => {
    const sample = [];
    for (let y = 0; y < 36; y++) for (let x = 0; x < 36; x++) sample.push(data[3 * (y * w + x) + ch]);
    return sample.sort((a, b) => a - b)[Math.floor(sample.length / 2)];
  });
  for (let i = 0, p = 0; i < mask.length; i++, p += 3) {
    mask[i] =
      Math.max(Math.abs(data[p] - bg[0]), Math.abs(data[p + 1] - bg[1]), Math.abs(data[p + 2] - bg[2])) >
      threshold
        ? 1
        : 0;
  }
  // A segment spans [left,right), in original image coordinates.
  function runs(y, left, right, min = 3) {
    let start = left;
    const ls = [];
    for (let x = left; x <= right; x++) {
      if (x === right || !mask[y * w + x]) {
        if (x - start >= min) ls.push([start, x]);
        start = x + 1;
      }
    }
    return ls;
  }
  return {
    file,
    w,
    h,
    bg,
    threshold,
    sha256: createHash('sha256').update(raw).digest('hex'),
    runs,
    rgb: (x, y) => Array.from(data.subarray((x + y * w) * 3, (x + y * w + 1) * 3)),
  };
}

// Rows were chosen by eye for the belt's centre and search windows. For full-facing
// views the hem centre is the first persistent gap near the axis between the legs.
// A sleeve or a hand hides the belt on the two oblique views. Do not infer its width.
const views = ['frente', 'tresCuartos', 'perfil', 'espalda'];
const plans = [
  [
    { bounds: [0, 410], axis: 221, belt: 316, cape: [240, 259], hem: [481, 502], gap: [519, 535] },
    { bounds: [410, 780], axis: 573, central: true, hem: [481, 502] },
    { bounds: [780, 1064], axis: 923, hem: [491, 511] },
    { bounds: [1064, 1536], axis: 1290, belt: 316, cape: [240, 259], hem: [481, 502], gap: [519, 535] },
  ],
  [
    { bounds: [0, 473], axis: 238, belt: 435, cape: [329, 354], hem: [649, 671], gap: [680, 709] },
    { bounds: [473, 947], axis: 703, central: true, hem: [649, 673] },
    { bounds: [947, 1420], axis: 1172, hem: [661, 684] },
    { bounds: [1420, 1893], axis: 1655, belt: 433, cape: [329, 354], hem: [649, 671], gap: [680, 709] },
  ],
];
function measure(b, plan) {
  const {
    bounds: [left, right],
    axis,
  } = plan;
  function line(y, centerOnly = false) {
    const segments = b.runs(y, left, right);
    if (!segments.length) return null;
    const [l, r] = centerOnly
      ? (segments.find(([a, z]) => a <= axis && z > axis) ?? [])
      : [segments[0][0], segments.at(-1)[1]];
    return l === undefined ? null : { y, left: l, right: r, width: r - l };
  }
  const first = Array.from({ length: b.h }, (_, i) => i).find((y) => line(y));
  let end = b.h;
  while (end && !line(end - 1)) end--;
  const H = end - first;
  if (!(H > 900 && H < 1140)) throw Error('Check panel boundaries, background and crown');
  function widest([lo, hi], central = false) {
    let best = null;
    for (let y = lo; y <= hi; y++) {
      const row = line(y, central);
      if (row && (!best || best.width < row.width)) best = row;
    }
    if (!best) throw Error('No foreground in search band');
    return best;
  }
  const cape = plan.cape ? widest(plan.cape) : null;
  const belt = plan.belt ? line(plan.belt, true) : null;
  if (plan.belt && (!belt || belt.width > H * 0.21))
    throw Error('Belt obscured or merged. Recalibrate manually.');
  const hem = widest(plan.hem, !!belt || plan.central);
  const head = widest([first + 30, first + 132]);
  // Require three consecutive rows with ≥4 px of background within 16 px of axis.
  // Some lining points protrude farther down to the sides.
  function separates(y) {
    const segments = b.runs(y, left, right);
    return segments.some(([a, r], i) => {
      const l = segments[i + 1]?.[0];
      return l - r >= 4 && Math.abs((l + r) / 2 - axis) <= 16;
    });
  }
  let gap = null;
  if (plan.gap) {
    for (let y = plan.gap[0]; y <= plan.gap[1]; y++) {
      if (separates(y) && separates(y + 1) && separates(y + 2)) {
        gap = y;
        break;
      }
    }
    if (gap === null) throw Error('No gap visible at hem');
  }
  const round = (n) => Number(n.toFixed(6));
  const pct = (n) => round((100 * n) / H);
  const stats = { headPct: pct(head.width), hemPct: pct(hem.width) };
  if (belt)
    Object.assign(stats, {
      capePct: pct(cape.width),
      beltPct: pct(belt.width),
      hemToBelt: round(hem.width / belt.width),
      beltFromTopPct: pct(belt.y - first),
      gapFromTopPct: pct(gap - first),
      lengthPct: pct(gap - belt.y),
      visibleBelowPct: pct(end - gap),
    });
  return { axis, bounds: plan.bounds, first, end, H, head, cape, belt, hem, gap, stats };
}

async function scan(threshold) {
  return Promise.all(
    files.map(async (file, i) => {
      const b = await board(file, threshold);
      if (b.w !== [1536, 1893][i] || b.h !== [1024, 1160][i])
        throw Error('Board dimensions changed. Recalibrate windows.');
      return {
        file,
        width: b.w,
        height: b.h,
        sha256: b.sha256,
        bg: b.bg,
        views: Object.fromEntries(plans[i].map((p, j) => [views[j], measure(b, p)])),
      };
    }),
  );
}
const boards = await scan(22);
const thresholds = [14, 22, 32];
const sensitivity = {};
for (const n of thresholds) {
  sensitivity[n] = (n === 22 ? boards : await scan(n)).map((b) =>
    Object.fromEntries(Object.entries(b.views).map(([name, v]) => [name, v.stats])),
  );
}
const evidence = { threshold: 22, boards, sensitivity };
for (const b of boards) {
  console.log(b.file, b.bg);
  console.table(Object.fromEntries(views.map((v) => [v, b.views[v].stats])));
}
const outputs = {
  'medidas.json': JSON.stringify(evidence, null, 2) + '\n',
  'medidas.js':
    '// Generated by medir.mjs from the two image boards. Local file viewer.\n' +
    'window.asterBoards = ' +
    JSON.stringify(boards) +
    ';\n',
};
for (const [path, text] of Object.entries(outputs)) {
  const output = resolve(dir, path);
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== text) throw Error(path + ' is out of date');
  } else writeFileSync(output, text);
}
