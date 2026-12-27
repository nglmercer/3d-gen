// Shared measurements on the skinned render mesh, independent of simulation.
import assert from 'node:assert/strict';
import { Matrix4, Triangle, Vector3 } from 'three';
import { hoodPanels } from '../packages/secondary-motion/live-hoodie.mjs';

const mm = x => +(x * 1000).toFixed(4);
const worldPoint = (mesh, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);

// Signed +Z clearance to the actual skinned garment triangles in chest
// space. Collect the front surface, ink hull, folds and stitching once per
// pose. Bucket triangles by height so this stays cheap on a CPU.
function frontSurface(layers, chestInverse, rear = false) {
  const bins = new Map(), bin = y => Math.floor(y / 0.01);
  for (const mesh of layers) {
    const { index, attributes } = mesh.geometry;
    const points = Array.from({ length: attributes.position.count }, (_, i) =>
      worldPoint(mesh, i).applyMatrix4(chestInverse).multiplyScalar(rear ? -1 : 1));
    const ids = index.array;
    for (let i = 0; i < ids.length; i += 3) {
      const a = points[ids[i]], b = points[ids[i + 1]], c = points[ids[i + 2]];
      if (Math.max(a.z, b.z, c.z) <= 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - a.x, ey = c.y - a.y;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-12) continue;
      const tri = { a, b, c, dx, dy, ex, ey, det };
      for (let k = bin(Math.min(a.y, b.y, c.y)); k <= bin(Math.max(a.y, b.y, c.y)); k++) {
        if (!bins.has(k)) bins.set(k, []);
        bins.get(k).push(tri);
      }
    }
  }
  return point => {
    let gap = Infinity;
    for (const { a, b, c, dx, dy, ex, ey, det } of bins.get(bin(point.y)) ?? []) {
      const x = point.x - a.x, y = point.y - a.y;
      const l = (x * ey - y * ex) / det, m = (y * dx - x * dy) / det;
      if (l >= 0 && m >= 0 && l + m <= 1) {
        gap = Math.min(gap, point.z - (a.z * (1 - l - m) + b.z * l + c.z * m));
      }
    }
    assert(Number.isFinite(gap), 'Sample outside tested garment surface');
    return gap;
  };
}

// Direct, unsigned distance between the turned hem and non-adjacent upper
// fabric. Use render vertices and the original indexed triangles on BOTH
// sides of the centre seam. Exclude the hinge, inset lining and embroidery.
function foldDistance(halves) {
  const v = new Vector3(), tips = [], faces = [];
  for (const mesh of halves) {
    const index = mesh.geometry.index.array;
    const point = new Map();
    const { top, bottom } = hoodPanels(mesh);
    for (const band of [top, bottom]) {
      for (let r = band === top ? Math.floor((band.height - 1) / 2) : 1; r < band.height; r++) {
        for (let j = 0; j <= 6; j++) {
          const i = band.base + (r + 1) * band.width - 1 - j, p = worldPoint(mesh, i);
          if (band === bottom && r >= band.height - 2 && j <= 4) tips.push(p);
          if (band === top || r < bottom.height - 3) point.set(i, p);
        }
      }
    }
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      if (!point.has(a) || !point.has(b) || !point.has(c)) continue;
      faces.push(new Triangle(point.get(a), point.get(b), point.get(c)));
    }
  }
  let d2 = Infinity;
  for (const p of tips) for (const tri of faces) {
    d2 = Math.min(d2, tri.closestPointToPoint(p, v).distanceToSquared(p));
  }
  assert(Number.isFinite(d2) && tips.length === 20);
  return Math.sqrt(d2);
}

export function instruments(scene) {
  const get = n => scene.getObjectByName(n);
  const garment = [get('Pullover'), get('Pullover_Ink')];
  const hood = [get('Hood_L'), get('Hood_R')];
  const cords = ['L', 'R'].map(side => ['', '_Ink'].map(suffix => {
    const mesh = get('Drawcord_' + side + suffix), p = mesh.geometry.attributes.position;
    // Ignore the fixed short section sewn into the neckline.
    const id = get('Drawcord_' + side + '_Ink');
    const attr = id.geometry.attributes.position, index = id.geometry.index.array;
    const width = Math.max(index[1], index[2]);
    const ids = Array.from({ length: p.count }, (_, i) => i)
      .filter(i => p.getY(i) < attr.getY(width * 4));
    return { mesh, ids };
  }));
  return () => {
    const inv = new Matrix4().copy(get('upperChest').matrixWorld).invert();
    const clearance = frontSurface(garment, inv);
    return () => {
      let chest = Infinity, count = 0;
      const lateral = [Infinity, Infinity];
      for (const [side, layers] of cords.entries()) for (const { mesh, ids } of layers) {
        for (const i of ids) {
          const p = worldPoint(mesh, i).applyMatrix4(inv);
          chest = Math.min(chest, clearance(p));
          lateral[side] = Math.min(lateral[side], side ? -p.x : p.x);
          count++;
        }
      }
      assert(count > 0);
      return { chest, lateral: lateral[0] + lateral[1], fold: foldDistance(hood), count };
    };
  };
}

export function metrics() {
  const min = { chest: Infinity, lateral: Infinity, fold: Infinity }, at = {};
  let count = 0;
  return {
    add(data, frame) {
      for (const key in min) if (data[key] < min[key]) {
        min[key] = data[key];
        at[key] = frame;
      }
      count += data.count;
    },
    result() {
      return { cordVerticesTested: count, minChestMm: mm(min.chest), minLateralMm: mm(min.lateral),
        minFoldMm: mm(min.fold), minAtFrame: at };
    },
  };
}

// The rear hem of the hood lies over the pullover. Reverse all three axes
// to project it against the back surface along the opposite chest normal.
export function hoodBack(scene) {
  const get = n => scene.getObjectByName(n);
  const garment = [get('Pullover'), get('Pullover_Ink')];
  const samples = ['L', 'R'].flatMap(side => {
    const mesh = get('Hood_' + side), { bottom } = hoodPanels(mesh);
    const list = [];
    for (let r = 1; r < bottom.height; r++) {
      for (let j = 0; j < 8; j++) list.push([mesh, bottom.base + (r + 1) * bottom.width - 1 - j]);
    }
    return list;
  });
  return () => {
    const inv = new Matrix4().copy(get('upperChest').matrixWorld).invert();
    const gap = frontSurface(garment, inv, true);
    let min = Infinity;
    for (const [mesh, i] of samples) min = Math.min(min, gap(worldPoint(mesh, i).applyMatrix4(inv).negate()));
    return { min, count: samples.length };
  };
}
