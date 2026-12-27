import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const sharp = createRequire(resolve('package.json'))('sharp');
const dir = import.meta.dirname;
export async function board(file, threshold = 22) {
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
// In the second board the Reference clip keeps hands outside the front and rear outlines.
// Oblique views can hide the belt behind a sleeve. Do not infer its width.
export const views = ['frente', 'tresCuartos', 'perfil', 'espalda'];
export const plans = [
  [
    { bounds: [0, 410], axis: 221, belt: 316, cape: [240, 259], hem: [481, 502], gap: [519, 535] },
    { bounds: [410, 780], axis: 573, central: true, hem: [481, 502] },
    { bounds: [780, 1064], axis: 923, hem: [491, 511] },
    { bounds: [1064, 1536], axis: 1290, belt: 316, cape: [240, 259], hem: [481, 502], gap: [519, 535] },
  ],
  [
    { bounds: [0, 473], axis: 237, belt: 375, cape: [271, 310], hem: [546, 579], gap: [578, 640] },
    { bounds: [473, 947], axis: 710, central: true, hem: [546, 579] },
    { bounds: [947, 1420], axis: 1183, hem: [550, 583] },
    { bounds: [1420, 1893], axis: 1656, belt: 375, cape: [271, 310], hem: [546, 579], gap: [578, 640] },
  ],
];
export function measure(b, plan) {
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
  if (!(H > b.h * .77 && H < b.h * .992)) throw Error('Check panel boundaries, background and crown');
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
  // A single horizontal translation per complete figure. Cropping differs across
  // the four drawings. Keep the hand-checked centre only for finding the belt and hem.
  let mass = 0, moment = 0;
  for (let y = first; y < end; y++) for (const [a, b2] of b.runs(y, left, right, 1)) {
    mass += b2-a;
    moment += (b2-a)*(a+b2)/2;
  }
  return { axis: round(moment/mass), searchAxis: axis, bounds: plan.bounds, first, end, H, head, cape, belt, hem, gap, stats };
}

// Compare the visible silhouette after the same crown-to-sole registration as
// Comparar.html. Preserve the aspect ratio and align the centre of each entire mask.
// No per-region translations, perspective compensation or excluded limbs.
export function agreement(rasters, boards, selection = views, capture) {
  const sections = [['head', 0, 150], ['jacket', 150, 320], ['skirtAndArms', 320, 530],
    ['legs', 530, 870], ['boots', 870, 1000], ['full', 0, 1000]];
  const result = {};
  for (const view of selection) {
    const masks = boards.map((b, i) => {
      const { H, axis, first, bounds } = b.views[view];
      const mask = new Uint8Array(500 * 1000);
      for (let row = 0; row < 1000; row++) {
        const y = first + Math.floor(H * (row + .5) / 1000);
        const col = (x) => Math.max(0, Math.min(500, 250 + Math.round((x-axis)*1000/H)));
        for (const [a,z] of rasters[i].runs(y, ...bounds, 1)) mask.fill(1, 500 * row + col(a), 500 * row + col(z));
      }
      return mask;
    });
    const scores = {};
    for (const [name, lo, hi] of sections) {
      let intersection = 0, union = 0;
      for (let k = 500*lo; k < 500*hi; k++) {
        intersection += masks[0][k] & masks[1][k];
        union += masks[0][k] | masks[1][k];
      }
      if (!union) throw Error('Empty mask in ' + view + ' ' + name);
      scores[name] = Number((intersection / union).toFixed(5));
    }
    if (capture) capture(view, masks, scores);
    result[view] = scores;
  }
  return result;
}
