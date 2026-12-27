// The exporter splits a lock along both edges of its UV strip. Weld those
// seams for classification only, so both faces get identical weights. The
// cap and ornament use other parts of the atlas in anime/paint.ts.
const stripLeft = 526,
  stripRight = 1010,
  paletteTop = 832;

function islands(position, texcoord, indices) {
  const parent = new Map(),
    seams = new Map();
  const root = (i) => {
    let k = i;
    while (parent.get(k) !== k) k = parent.get(k);
    parent.set(i, k);
    return k;
  };
  const join = (i, j) => parent.set(root(i), root(j));
  for (const i of indices) {
    if (parent.has(i)) continue;
    parent.set(i, i);
    const u = texcoord[2 * i] * 1024;
    if ((u === stripLeft || u === stripRight) && texcoord[2 * i + 1] * 1024 < paletteTop) {
      const key = position.subarray(3 * i, 3 * i + 3).join(',');
      if (seams.has(key)) join(i, seams.get(key));
      else seams.set(key, i);
    }
  }
  for (let k = 0; k < indices.length; k += 3) {
    join(indices[k], indices[k + 1]);
    join(indices[k], indices[k + 2]);
  }
  const parts = new Map();
  for (const i of parent.keys()) {
    const key = root(i);
    if (!parts.has(key)) parts.set(key, { ids: [], minU: 1024, maxU: 0, minV: 1024 });
    const a = parts.get(key);
    a.ids.push(i);
    a.minU = Math.min(a.minU, 1024 * texcoord[2 * i]);
    a.maxU = Math.max(a.maxU, 1024 * texcoord[2 * i]);
    a.minV = Math.min(a.minV, 1024 * texcoord[2 * i + 1]);
  }
  return Array.from(parts.values());
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const unit = (v) => {
  const length = Math.hypot(...v);
  return v.map((x) => x / length);
};
const radians = (deg) => (deg * Math.PI) / 180;
const average = (list, k) => list.reduce((total, p) => total + p[k], 0) / list.length;

// Reconstruct the drawing coordinates of anime/ornament.ts (Y down from
// the crown). Only the two studs carry both gold and shine. Their centres
// are at (+/-120,319,52) and the front edge of each stud reaches Z=57.
function drawing(position, parts) {
  const studs = parts.filter((a) => a.minV === 880 && a.minU < 640 && a.maxU >= 896);
  if (studs.length !== 2) throw new Error('Expected the two Camellia earring studs');
  const ids = studs.flatMap((a) => a.ids);
  const midpoint = (k) => {
    const values = ids.map((i) => position[3 * i + k]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  const x0 = midpoint(0),
    y0 = midpoint(1);
  const s = Math.abs(studs[0].ids.reduce((sum, i) => sum + position[3 * i] - x0, 0)) / (120 * studs[0].ids.length);
  const z0 = Math.max(...ids.map((i) => position[3 * i + 2])) - 57 * s;
  return {
    scale: s,
    studs,
    point: (i) => [
      (position[3 * i] - x0) / s,
      319 + (y0 - position[3 * i + 1]) / s,
      (position[3 * i + 2] - z0) / s,
    ],
    world: ([x, y, z]) => [x0 + x * s, y0 + (319 - y) * s, z0 + z * s],
  };
}

// Bring the cup back to the pin, keeping the width of its lower petals
// in front view. Turn the outer rim back around the temple.
function cup([x, y, z]) {
  const fit = 7.1 - 2.6 * smooth(28, 95, z);
  const rim = 11 * smooth(164, 194, x) * smooth(111, 168, y);
  return [x - fit + rim, y, z - 0.52 * Math.max(0, x - 149)];
}

// The pin as drawn goes from (72,-30) to (139,13) in XZ. Shorten it
// along its shaft to span (138,9) to (145,14), from hair to petal base.
function pin([x, y, z]) {
  const t = ((x - 72) * 67 + (z + 30) * 43) / (67 ** 2 + 43 ** 2);
  return [x + 66 - 60 * t, y, z + 39 - 38 * t];
}

// Each fit only translates Y. Apply the inverse transpose of the local
// deformation to the normals, accounting for the opposite Y axis in glTF.
function adjust(part, frame, position, normal, deform) {
  for (const i of part.ids) {
    const p = frame.point(i),
      q = deform(p);
    const [a, b, c] = p.map((_, k) => {
      const offset = [...p];
      offset[k] += 0.001;
      const r = deform(offset);
      return [(r[0] - q[0]) * 1000, (r[2] - q[2]) * 1000];
    });
    const nx = normal[3 * i],
      nz = normal[3 * i + 2],
      det = a[0] * c[1] - a[1] * c[0];
    const x = (c[1] * nx - a[1] * nz) / det,
      z = (a[0] * nz - c[0] * nx) / det;
    normal.set(unit([x, normal[3 * i + 1] + b[0] * x + b[1] * z, z]), 3 * i);
    position.set(frame.world(q), 3 * i);
  }
}

/** Fit Atelier's Camellia ornament once in bind pose. Return fractions
 * of the Head weight. The caller appends the bones and splits the skin. */
export function hairGroups({ position, normal, texcoord, indices }) {
  const parts = islands(position, texcoord, indices);
  const frame = drawing(position, parts);
  const groups = [];
  function group(name, pivot, axis, min, max, length, note) {
    const g = {
      name,
      parent: 'Head',
      pivot: frame.world(pivot),
      axis: unit(axis),
      minAngle: radians(min),
      maxAngle: radians(max),
      length: frame.scale * length,
      note,
      vertices: [],
    };
    groups.push(g);
    return g;
  }
  const side = {},
    nape = {},
    temples = {},
    ears = {};
  for (const d of [-1, 1]) {
    const id = d < 0 ? 'R' : 'L';
    side[d] = group(
      'HairSide' + id,
      [d * 162, 265, -26],
      [0.36, 0, d],
      -2,
      d < 0 ? 6 : 3,
      144,
      'Puntas laterales detrás de la oreja'
    );
    nape[d] = group(
      'HairNape' + id,
      [d * 128, 264, -169],
      [0.83, 0, 0.56 * d],
      -2.5,
      5.5,
      148,
      'Laterales de la nuca'
    );
    temples[d] = group(
      'HairTemple' + id,
      [d * 104, 322, 97],
      [-0.58, 0, d * 0.82],
      -3,
      9,
      d < 0 ? 191 : 143,
      'Mechón largo junto a la mandíbula'
    );
    ears[d] = group('GemEar' + id, [d * 120, 319, 52], [-0.15, 0, d], -8, 8, 61, 'Pendiente con perno fijo');
  }
  const back = group('HairNape', [0, 275, -208], [1, 0, 0], -2, 5, 163, 'Puntas centrales de la nuca');
  const sweep = group('HairSweepR', [-137, 176, 138], [-0.52, 0, -0.85], -2, 5, 127, 'Mechones sobre la sien');
  const bangs = group(
    'HairFringe',
    [-27, 172, 209],
    [-1, 0, -0.14],
    -1.5,
    4,
    87,
    'Hebras exteriores del flequillo'
  );

  // Place just the first bead of each cord in the underside of the cup.
  // The two strings swing in parallel planes and the drop stays on its cord.
  const lower = 12;
  const chains = [-1, 1].map((d) => {
    const long = d === 1,
      anchor = [160 + d * 7, 195, 15 - d * 7.5];
    const pivot = cup(anchor);
    pivot[0] += 3;
    pivot[1] += lower;
    const g = group(
      long ? 'GemDrop' : 'GemChain',
      pivot,
      [-0.94, 0, 0.34],
      -3,
      13,
      long ? 256 : 211,
      long ? 'Cadena larga y gota turquesa' : 'Cadena corta de cuentas'
    );
    return { g, dx: pivot[0] - anchor[0], dz: pivot[2] - anchor[2] };
  });

  for (const part of parts) {
    const { ids, minU, maxU, minV } = part;
    const points = ids.map(frame.point);
    if (minV < paletteTop) {
      if (minU !== stripLeft || maxU !== stripRight) continue; // cap
      // Classify whole locks by the last 18 drawing units. The root stays
      // on Head. Exclude the fringe against the face and the pinned locks.
      const low = Math.max(...points.map((v) => v[1]));
      const tip = points.filter((v) => v[1] > low - 18);
      const x = average(tip, 0),
        z = average(tip, 2),
        d = Math.sign(x);
      let g, start;
      if (low > 450 && z > 85) [g, start] = [temples[d], 322];
      else if (low > 300 && z < -102) [g, start] = [Math.abs(x) < 65 ? back : nape[d], 266];
      else if (low > 315 && z < 80) [g, start] = [side[d], 265];
      else if (x < -160 && low > 220) [g, start] = [sweep, 176];
      else if (z > 163 && x < 35 && low > 220 && (x < -42 || low > 262)) [g, start] = [bangs, 172];
      else continue;
      for (const [j, i] of ids.entries()) {
        const w = smooth(start, low, points[j][1]);
        if (w > 0) g.vertices.push([i, w]);
      }
      continue;
    }

    // Constant gold swatches identify the posts (560), pin (535) and
    // thin cords (542). Each bead translates rigidly with its centre.
    if (frame.studs.includes(part) || minU === 560) continue;
    if (minU === 535) {
      adjust(part, frame, position, normal, pin);
      continue;
    }
    const x = average(points, 0),
      y = average(points, 1),
      z = average(points, 2);
    if (y > 285 && Math.abs(x) < 135) {
      const g = ears[Math.sign(x)];
      adjust(part, frame, position, normal, ([x, y, z]) => [x, y, z + 9 * smooth(319, 342, y)]);
      for (const i of ids) g.vertices.push([i, 1]);
    } else if ((minU < 640 || minU > 768) && y > 185) {
      const { g, dx, dz } = chains[z < 17 ? 1 : 0];
      adjust(part, frame, position, normal, ([x, v, z]) => {
        const t = smooth(195, 284, minU === 542 ? v : y);
        return [x + dx * (1 - t), v + lower, z + dz * (1 - t) + 4 * t];
      });
      for (const i of ids) g.vertices.push([i, 1]);
    } else {
      adjust(part, frame, position, normal, cup);
    }
  }
  return groups;
}
