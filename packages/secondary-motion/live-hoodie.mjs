import { Box3, MathUtils, Triangle, Vector3 } from 'three';

const sequence = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => i + a);
const smooth = MathUtils.smoothstep;

// A regular grid, stored row by row with an optional duplicated seam.
// Validate the actual triangle order in either winding. Names alone are
// insufficient because unrelated shirts can have the same material names.
function grid(mesh, base = 0, offset = 0) {
  const index = mesh.geometry.index.array;
  const count = mesh.geometry.attributes.position.count;
  const width = Math.max(index[offset + 1], index[offset + 2]) - base;
  if (!Number.isInteger(width) || width < 5 || width > 129) return;
  const flip = index[offset + 1] !== base + 1;
  let height = 1, at = offset;
  while (index[at] === base + (height - 1) * width) {
    if (height > 64 || base + (height + 1) * width > count) return;
    for (let col = 0; col < width - 1; ++col) {
      const i = base + (height - 1) * width + col;
      const a = i + 1, b = i + width, c = b + 1;
      if (index[at] !== i || index[at + 1] !== (flip ? b : a) || index[at + 2] !== (flip ? a : b) ||
        index[at + 3] !== a || index[at + 4] !== (flip ? b : c) || index[at + 5] !== (flip ? c : b)) return;
      at += 6;
    }
    ++height;
  }
  if (height < 2) return;
  return { width, height, base, end: base + height * width, at };
}

function surface(name, thickness) {
  const inverseMass = [], triangles = [], bindings = [], sources = [];
  const v = new Vector3(), p = new Vector3();
  // A node follows a real skinned vertex, or a point between two vertices
  // of the same section. Never cache a world-space bind position as input.
  function node(mesh, i, mass, j = i, t = 0) {
    inverseMass.push(mass);
    return sources.push({ mesh, i, j, t }) - 1;
  }
  function sample() {
    const xyz = new Float64Array(3 * sources.length);
    for (let k = 0; k < sources.length; k++) {
      const { mesh, i, j, t } = sources[k];
      mesh.getVertexPosition(i, p);
      if (i !== j) p.lerp(mesh.getVertexPosition(j, v), t);
      p.applyMatrix4(mesh.matrixWorld).toArray(xyz, k * 3);
    }
    return xyz;
  }
  // Rows are maps so a panel can narrow at the hem without duplicating
  // nodes or collapsing triangles at the edge.
  function strip(rows) {
    for (let r = 1; r < rows.length; r++) {
      const prev = rows[r - 1], curr = rows[r];
      for (const [col, a] of prev) {
        const b = prev.get(col + 1), c = curr.get(col), d = curr.get(col + 1);
        if (b == null) continue;
        if (c != null) triangles.push(a, b, c);
        if (c != null && d != null) triangles.push(b, d, c);
        if (c == null && d != null) triangles.push(a, b, d);
      }
    }
  }
  function pullover({ mesh, width, height }, rear) {
    // Cover only the upper shirt, from the chest seam behind the two
    // ribbons or from the collar down to the bottom of the hanging hood.
    const n = width - 1, centre = rear ? n / 2 : 0;
    const span = Math.round(n * (rear ? .145 : .105));
    const last = Math.round((height - 1) * (rear ? .46 : .54));
    const first = rear ? 0 : Math.round((height - 1) * .2);
    const rows = sequence(first, last).filter(r => !rear || (r !== 1 && r !== 3));
    strip(rows.map(row => new Map(sequence(centre - span, centre + span).map(col =>
      [col, node(mesh, row * width + (col + n) % n, 0)]))));
  }
  return { node, strip, pullover, patch: { name, thickness, triangles, inverseMass, sample, bindings } };
}

function bindHood(patch, meshes) {
  const xyz = patch.sample();
  const points = patch.inverseMass.map((_, i) => new Vector3().fromArray(xyz, 3 * i));
  const faces = [];
  for (let i = 0; i < patch.triangles.length; i += 3) {
    const ids = patch.triangles.slice(i, i + 3);
    const corners = ids.map(id => points[id]);
    const tri = new Triangle(...corners);
    if (tri.getArea() > 1e-12) faces.push({ ids, tri, box: new Box3().setFromPoints(corners).expandByScalar(.026) });
  }
  const p = new Vector3(), q = new Vector3(), w = new Vector3();
  for (const mesh of meshes) {
    const indices = [], weights = [];
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
      // Attach seams, trim, duplicated panel borders and the return fold to
      // the same outer triangles, with a smooth falloff into the sewn lining.
      let closest = 0.026 ** 2, ids;
      for (const face of faces) {
        if (!face.box.containsPoint(p)) continue;
        const d = face.tri.closestPointToPoint(p, q).distanceToSquared(p);
        if (d >= closest) continue;
        closest = d;
        ids = face.ids;
        face.tri.getBarycoord(q, w);
      }
      if (!ids) continue;
      const fade = smooth(Math.sqrt(closest), 0.009, 0.026);
      const links = ids.map((id, k) => [id, (1 - fade) * w.getComponent(k)]);
      if (!links.some(([id, a]) => a > 0 && patch.inverseMass[id])) continue;
      indices.push(i);
      weights.push(links.filter(([, a]) => a > 0));
    }
    patch.bindings.push({ mesh, indices, weights });
  }
}

export function hoodPanels(mesh) {
  const lining = grid(mesh);
  const top = lining && grid(mesh, lining.end, lining.at);
  const bottom = top && grid(mesh, top.end, top.at);
  if (!bottom || top.width !== bottom.width || top.width < 24 || top.width > 65 ||
      top.height < 6 || top.height > 16 || bottom.height < 4 || bottom.height > 10) return;
  return { top, bottom };
}

// The first band runs from the collar to the rim. Two outer bands hang
// down the back. Skip their coincident boundary row and sew both halves
// together by sharing the centre column. Narrow towards the curved tip.
function hood(left, right, shell, chest) {
  const a = hoodPanels(left), b = hoodPanels(right);
  if (!a || !b || a.top.width !== b.top.width || a.top.height !== b.top.height ||
    a.top.base !== b.top.base || a.bottom.height !== b.bottom.height) return;
  const { top, bottom } = a;
  const { patch, node, strip, pullover } = surface('hood', .0028);
  const width = Math.round((top.width - 1) * .28);
  const first = Math.floor((top.height - 1) / 2);
  const rows = [];
  for (const band of [top, bottom]) {
    for (let r = band === top ? first : 1; r < band.height; ++r) {
      const span = band === top ? width : width - Math.round(r / (band.height - 1) * .55 * width);
      const line = new Map();
      const at = band.base + (r + 1) * band.width - 1;
      const mass = band === top ? smooth(r, first, band.height - 1) : 1;
      const pos = left.geometry.attributes.position, mirror = right.geometry.attributes.position;
      if (Math.abs(pos.getX(at)) > .001 || Math.abs(mirror.getX(at)) > .001 ||
          pos.getZ(at) >= 0 || mirror.getZ(at) >= 0 ||
          pos.getX(at - span) <= 0 || mirror.getX(at - span) >= 0) return;
      for (let col = -span; col <= span; col++)
        line.set(col, node(col > 0 ? right : left, at - Math.abs(col), mass));
      rows.push(line);
    }
  }
  strip(rows);
  bindHood(patch, [left, right]);
  if (patch.bindings.some(binding => !binding.indices.length)) return;
  pullover(shell, true);
  const pivot = new Vector3(), point = new Vector3(), axis = new Vector3();
  const crease = rows.at(-3), end = rows.slice(-2);
  patch.stress = (xyz, amount) => {
    axis.set(1, 0, 0).transformDirection(chest.matrixWorld);
    for (const row of end) for (const [col, id] of row) {
      pivot.fromArray(xyz, 3 * crease.get(col));
      const turn = (1 - smooth(Math.abs(col), 1, (end[0].size - 1) / 2)) * Math.PI * amount;
      point.fromArray(xyz, 3 * id).sub(pivot).applyAxisAngle(axis, turn)
        .add(pivot).toArray(xyz, 3 * id);
    }
  };
  return patch;
}

// The tube and the wider metal tip each have two separate end caps.
// Reduce the cross-section to two rails and reserve room for the hull.
function drawcords(cords, shell, chest) {
  const { patch, node, strip, pullover } = surface('cords', .0064);
  const ribbons = [];
  for (const [side, [fabric, ink]] of cords.entries()) {
    const tube = grid(ink);
    if (!tube || tube.height < 8 || tube.height > 32) return;
    const tip = grid(ink, tube.end + 2 * tube.width, tube.at + 6 * (tube.width - 1));
    if (!tip || tip.height < 5 || tip.height > 16) return;
    const pos = ink.geometry.attributes.position;
    const sections = [];
    for (const band of [tube, tip]) {
      const start = band === tube ? Math.floor((band.height - 1) * .4) : 2;
      for (let r = start; r < band.height - 1; ++r) {
        const base = band.base + band.width * r;
        const quarter = Math.floor((band.width - 1) / 4);
        const i = base + quarter, j = base + band.width - 1 - quarter;
        const diameter = Math.abs(pos.getX(i) - pos.getX(j));
        const x = (pos.getX(i) + pos.getX(j)) / 2, y = pos.getY(i);
        if ((side ? -x : x) < .005 || diameter < .002 || diameter > .04 ||
            sections.length && y >= sections.at(-1).y) return;
        const t = Math.min(.5, (patch.thickness / 2 - .0017) / diameter);
        const mass = smooth(sections.length, 0, 2);
        const ids = [node(ink, i, mass, j, t), node(ink, j, mass, i, t)];
        sections.push({ ids, y, x, radius: diameter / 2 + .001 });
      }
    }
    strip(sections.map(({ ids }) => new Map(ids.entries())));
    ribbons.push(sections);
    for (const mesh of [fabric, ink]) {
      const indices = [], weights = [], p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y >= sections[0].y) continue;
        let k = 1;
        while (k < sections.length - 1 && y < sections[k].y) k++;
        const a = sections[k - 1], b = sections[k];
        const t = Math.min(1, (a.y - y) / (a.y - b.y));
        const links = [];
        for (const [s, influence] of [[a, 1 - t], [b, t]]) {
          const u = smooth(p.getX(i) / s.x, 0.9, 1.1);
          links.push([s.ids[0], u * influence], [s.ids[1], (1 - u) * influence]);
        }
        indices.push(i);
        weights.push(links);
      }
      if (!indices.length) return;
      patch.bindings.push({ mesh, indices, weights });
    }
  }
  pullover(shell, false);
  // The metal tips are thicker than the woven strings. Their two rails
  // alone can pass at different depths after the free ends swing together.
  // Fit their full lateral envelopes in the animated chest frame before
  // the triangle solve. Split the overlap without pulling on the eyelets.
  const axis = new Vector3(), centre = new Vector3(), tmp = new Vector3();
  const rows = [], shift = new Float64Array(patch.inverseMass.length);
  for (const sections of ribbons) for (const s of sections) for (const id of s.ids) rows[id] = s;
  patch.project = xyz => {
    axis.set(1, 0, 0).transformDirection(chest.matrixWorld);
    const limits = [Infinity, Infinity];
    for (const [i, sections] of ribbons.entries()) {
      const sign = i ? -1 : 1;
      for (const s of sections) {
        const [a, b] = s.ids;
        centre.fromArray(xyz, 3 * a).lerp(tmp.fromArray(xyz, 3 * b), .5);
        s.edge = centre.dot(axis) * sign - s.radius;
        limits[i] = Math.min(s.edge, limits[i]);
      }
    }
    if (limits[0] + limits[1] > .02) return;
    // The tipped end cap can overhang the last rail, especially under
    // torsion. Project its actual skinned hull and use each section's
    // worst supported point. Only pay for this near possible contact.
    const base = patch.sample();
    for (const [i, sections] of ribbons.entries()) {
      const sign = i ? -1 : 1;
      for (const s of sections) for (const id of s.ids) {
        shift[id] = tmp.fromArray(xyz, 3 * id).sub(centre.fromArray(base, 3 * id)).dot(axis);
      }
      for (const binding of patch.bindings.slice(2*i, 2*i + 2)) {
        const { mesh, indices, weights } = binding;
        for (let k = 0; k < indices.length; ++k) {
          let x = mesh.getVertexPosition(indices[k], tmp).applyMatrix4(mesh.matrixWorld).dot(axis);
          for (const [id, w] of weights[k]) x += shift[id] * w;
          const edge = x * sign - .001;
          limits[i] = Math.min(limits[i], edge);
          for (const [id, w] of weights[k]) {
            const row = rows[id];
            if (w > 0) row.edge = Math.min(row.edge, edge);
          }
        }
      }
    }
    if (limits[0] + limits[1] >= 0) return;
    const midpoint = MathUtils.clamp((limits[0] - limits[1]) / 2,
      -ribbons[1][0].edge, ribbons[0][0].edge);
    for (const [i, sections] of ribbons.entries()) {
      const sign = i ? -1 : 1;
      const plane = midpoint * sign;
      for (const s of sections) {
        if (s.edge >= plane || !patch.inverseMass[s.ids[0]]) continue;
        for (const id of s.ids) tmp.fromArray(xyz, 3 * id)
          .addScaledVector(axis, (plane - s.edge) * sign).toArray(xyz, 3 * id);
      }
    }
  };
  patch.stress = (xyz, amount) => {
    // Swing both free ends towards each other, then into the chest.
    const rotation = new Vector3(0, 0, 1).transformDirection(chest.matrixWorld);
    const toward = new Vector3(1, 0, 0).transformDirection(chest.matrixWorld);
    const pivot = new Vector3(), v = new Vector3();
    for (const sections of ribbons) {
      const [a, b] = sections[0].ids;
      pivot.fromArray(xyz, 3 * a).lerp(v.fromArray(xyz, 3 * b), 0.5);
      const angle = -Math.sign(sections[0].x) * 0.21 * amount;
      for (const section of sections.slice(1)) {
        for (const id of section.ids) {
          v.fromArray(xyz, 3 * id).sub(pivot).applyAxisAngle(rotation, angle)
            .applyAxisAngle(toward, 0.007 * amount).add(pivot).toArray(xyz, 3 * id);
        }
      }
    }
  };
  return patch;
}

/**
 * Bind regular mirrored hood panels and capped hoodie strings independently.
 * Exclude the sewn return, fixed eyelets and cloth outside the two patches.
 * Unsupported rigs keep their native springs and untouched render geometry.
 */
export function hoodiePatches(scene) {
  const chest = scene.getObjectByName('upperChest');
  if (!chest?.isBone) return [];
  const get = name => {
    const mesh = scene.getObjectByName(name);
    const g = mesh?.geometry, p = g?.attributes?.position;
    if (!mesh?.isSkinnedMesh || !g?.index || !p || p.itemSize !== 3 || p.normalized ||
        !(p.array instanceof Float32Array) || p.isInterleavedBufferAttribute || p.count > 15000 ||
        g.morphAttributes.position?.length && !g.morphTargetsRelative) return;
    return mesh;
  };
  const mesh = get('Pullover_Ink'), shell = mesh && grid(mesh);
  if (!shell || shell.width % 2 !== 1 || shell.width < 25 || shell.height < 16) return [];
  const torso = { ...shell, mesh };
  const left = get('Hood_L'), right = get('Hood_R');
  const pair = ['L', 'R'].map(side => [get('Drawcord_' + side), get('Drawcord_' + side + '_Ink')]);
  const patches = [];
  // Writing one mesh cannot modify another part's pass-through positions.
  const attrs = [mesh, left, right, ...pair.flat()].filter(Boolean).map(m => m.geometry.attributes.position.array);
  if (new Set(attrs).size !== attrs.length) return [];
  if (left && right) patches.push(hood(left, right, torso, chest));
  if (pair.flat().every(Boolean)) patches.push(drawcords(pair, torso, chest));
  return patches.filter(Boolean);
}
