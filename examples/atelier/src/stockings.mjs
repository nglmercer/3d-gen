// Camelia stockings from medias_ara.py (MIT). The female Ara reference
// stands on 55 mm heels. Work in mm until the OBJ boundary.
import { stockingColour } from './stocking-colour.mjs';

const sub = (a, b) => a.map((v, d) => v - b[d]);
const move = (p, delta, k) => p.map((v, d) => v + k * delta[d]);
const unit = (p) => {
  const length = Math.max(1e-8, Math.hypot(...p));
  return p.map((v) => v / length);
};

function interpolate(y, knots, values) {
  if (y <= knots[0]) return values[0];
  for (let i = 1; i < knots.length; i++) {
    if (y <= knots[i]) {
      const t = (y - knots[i - 1]) / (knots[i] - knots[i - 1]);
      return values[i - 1] + t * (values[i] - values[i - 1]);
    }
  }
  return values.at(-1);
}

// Match moldes.mts precision. Preserve the pelvic bridge between both legs.
function legQuads(coords, regions, faceVerts) {
  if (!faceVerts.length || faceVerts.length % 4 || coords.length !== 3 * regions.length)
    throw Error('Expected a region and xyz for each vertex, and indexed quads.');
  let floor = Infinity;
  for (const v of faceVerts) {
    if (!Number.isInteger(v) || v < 0 || v >= regions.length) throw Error('Invalid body vertex.');
    floor = Math.min(floor, coords[3 * v + 1]);
  }
  const points = Array.from(regions, (_, i) => [0, 1, 2].map((d) => {
    const x = coords[3 * i + d] - (d === 1 ? floor : 0);
    if (!Number.isFinite(x)) throw Error('Expected finite body coordinates.');
    return Number((x / 10).toFixed(6)) * 1000;
  }));
  const selected = Array.from(regions, (r, i) => r === 7 || r === 8 ||
    ([2, 3, 9].includes(r) && points[i][1] > 80 && points[i][1] < 900));
  const faces = [];
  for (let i = 0; i < faceVerts.length; i += 4) {
    const quad = Array.from(faceVerts.slice(i, i + 4));
    if (quad.every((v) => selected[v])) faces.push(quad);
  }
  if (!faces.length) throw Error('Body has no leg quads.');
  return { points, faces };
}

// A shared edge gets one set of new indices, even for oppositely wound quads.
function subdivide(body) {
  const ids = new Map(), points = [], faces = [];
  for (const [a, b, c, d] of body.faces) {
    const tile = [];
    for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
      const weights = [[a, (3-u)*(3-v)], [b, u*(3-v)], [c, u*v], [d, (3-u)*v]]
        .filter(([, w]) => w).sort(([i], [j]) => i - j);
      const key = weights.join(',');
      if (!ids.has(key)) {
        ids.set(key, points.length);
        points.push([0, 1, 2].map((k) =>
          weights.reduce((sum, [i, w]) => sum + body.points[i][k] * w, 0) / 9));
      }
      tile.push(ids.get(key));
    }
    for (const row of [0, 4, 8]) for (let i = row; i < row + 3; i++)
      faces.push([tile[i], tile[i + 1], tile[i + 5], tile[i + 4]]);
  }
  return { points, faces };
}

function wrap({ points, faces }) {
  const adjacent = points.map(() => []);
  for (const f of faces) for (let i = 0; i < 4; i++) adjacent[f[i]].push(f[(i + 1) % 4]);
  const mean = (p, i) => [0, 1, 2].map((d) =>
    adjacent[i].reduce((sum, j) => sum + p[j][d], 0) / adjacent[i].length);
  let smoothed = points;
  for (let pass = 0; pass < 3; pass++)
    smoothed = smoothed.map((p, i) => move(p, sub(mean(smoothed, i), p), .55));
  const surface = points.map((p, i) => {
    const delta = sub(smoothed[i], p);
    return move(p, delta, 1 / Math.max(1, Math.hypot(...delta) / .94));
  });
  let normals = points.map(() => [0, 0, 0]);
  for (const face of faces) {
    const [a, b, c, d] = face.map((i) => surface[i]);
    const [x, y, z] = sub(c, a), [u, v, w] = sub(d, b);
    const normal = unit([y*w - z*v, z*u - x*w, x*v - y*u]);
    for (const i of face) for (let k = 0; k < 3; k++) normals[i][k] += normal[k];
  }
  for (let pass = 0; pass < 2; pass++) normals = normals.map((n, i) => move(n, mean(normals, i), 1));
  return surface.map((p, i) => {
    const x = Math.abs(p[0]), y = p[1], n = unit(normals[i]);
    // Tuck into the boots and blend the upper inside seam into a lower bridge.
    const clearance = interpolate(y, [160, 200, 230, 310, 475, 550, 725, 824],
      [1.8, 2, 2.5, 2.6, 2.85, 2.75, 2.9, 2.7]) +
      2 * Math.exp(-(((y - 762) / 10) ** 2) - ((x - 49) / 18) ** 2);
    const cloth = move(p, n, clearance);
    const centre = interpolate(x, [23, 39], [1, 0]) * interpolate(y, [765, 790], [0, 1]);
    const bridge = move(points[i], [.45 * n[0], .35 * n[1] - 2.3, .35 * n[2]], 1);
    return move(cloth, sub(bridge, cloth), centre);
  });
}

// Neighbouring faces must share the new point at every cut to avoid tears.
function clip(points, faces, height, side) {
  const cuts = new Map(), result = [];
  for (const face of faces) {
    const out = [];
    let a = face.at(-1);
    for (const b of face) {
      const da = side * (points[a][1] - height), db = side * (points[b][1] - height);
      if (da * db < 0) {
        const key = a < b ? a + ',' + b : b + ',' + a;
        if (!cuts.has(key)) {
          cuts.set(key, points.length);
          points.push(move(points[a], sub(points[b], points[a]), da / (da - db)));
        }
        out.push(cuts.get(key));
      }
      if (db >= 0) out.push(b);
      a = b;
    }
    if (out.length >= 3) result.push(out);
  }
  return result;
}

/**
 * Input is the morphed, arched body in MakeHuman decimetres, its region ids
 * and the visible body quad indices. Return Ara coordinates in metres and
 * unquantised sRGB per point. Inputs stay untouched.
 */
export function makeStockings(coords, regions, faceVerts) {
  const grid = subdivide(legQuads(coords, regions, faceVerts));
  const points = wrap(grid);
  const faces = clip(points, clip(points, grid.faces, 160, 1), 824, -1);
  if (!faces.length) throw Error('No stockings in the expected height range.');
  const used = [...new Set(faces.flat())].sort((a, b) => a - b);
  const index = new Map(used.map((v, i) => [v, i]));
  const sizes = [], corners = [], sourceCorners = [];
  for (const f of faces) {
    const ids = f.map((i) => index.get(i));
    sourceCorners.push(...ids);
    if (f.length <= 4) {
      sizes.push(f.length);
      corners.push(...ids);
    } else {
      // Match the OBJ importer's triangulation for clipped pentagons.
      for (let i = 1; i + 1 < ids.length; i++) {
        sizes.push(3);
        corners.push(ids[0], ids[i], ids[i + 1]);
      }
    }
  }
  // Blender used float32 before writing six decimal places in patron.py.
  const metres = (v) => Number(Math.fround(v / 1000).toFixed(6));
  return {
    positions: Float32Array.from(used.flatMap((i) => points[i].map(metres))),
    colours: used.map((i) => stockingColour(...points[i])),
    faceSizes: Uint8Array.from(sizes),
    faceVerts: Uint32Array.from(corners),
    sourceCorners: Uint32Array.from(sourceCorners),
  };
}
