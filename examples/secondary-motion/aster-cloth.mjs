import { Triangle, Vector3 } from 'three';

// Camelia's skirt atlas has 22 pleats of 19 columns each, with the first
// column duplicated at the UV cut. Rows 57–61 turn back inside the hem.
const pleats = 22, stride = 19, width = 2 * pleats;
const rows = [0, 5, 10, 15, 20, 24, 28, 32, 35, 44, 56];
const at = (row, col) => row * width + (col + width) % width;

function skirt(mesh) {
  const { uv } = mesh.geometry.attributes;
  const grid = new Map(), indices = [];
  // All the primitives share the position and UV buffers. Only visit the
  // dress indices and include the lining, seams, tails and embroidery.
  for (const i of new Set(mesh.geometry.index.array)) {
    const u = uv.getX(i), v = uv.getY(i);
    const x = Math.floor(16 * u), y = Math.floor(16 * v);
    const panel = y >= 12 && x < 8 ? 82 : x + 16 * y;
    if (panel < 82 || panel > 132) continue;
    indices.push(i);
    if (panel !== 82) continue;
    if (!grid.has(v)) grid.set(v, []);
    grid.get(v).push(i);
  }
  const levels = [...grid.keys()].sort((a, b) => a - b);
  if (levels.length !== 62 || levels.some(v => grid.get(v).length !== pleats * stride + 1))
    throw Error('Expected the Camelia pleated skirt UV layout.');
  const anchors = [], triangles = [], inverseMass = [];
  for (const [row, level] of rows.entries()) {
    const ring = grid.get(levels[level]).sort((a, b) => uv.getX(a) - uv.getX(b));
    for (let col = 0; col < width; col++) {
      // One valley and one ridge per pleat. Close the last quad over the UV cut.
      anchors.push(ring[Math.floor(col / 2) * stride + (col % 2) * 10]);
      inverseMass.push(Math.min(1, row / 3));
      if (row === 0) continue;
      const a = at(row, col), b = at(row, col + 1);
      triangles.push(a - width, a, b, a - width, b, b - width);
    }
  }
  return { anchors, triangles, inverseMass, indices };
}

// Project once onto a cylinder through the middle of the rest skirt. This
// preserves height and angle, so the lining follows the same pleat even
// where a neighbouring valley is closer in 3D. UV copies get equal weights.
function bind(mesh, indices, anchors, triangles) {
  const { position } = mesh.geometry.attributes;
  function project(i) {
    const x = position.getX(i), z = position.getZ(i) - 0.03;
    const scale = 0.16 / Math.hypot(x, z);
    return new Vector3(x * scale, position.getY(i), z * scale);
  }
  const points = anchors.map(project);
  const faces = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const ids = triangles.slice(i, i + 3);
    const tri = new Triangle(...ids.map(id => points[id]));
    const center = tri.getMidpoint(new Vector3());
    const radius = Math.max(...ids.map(id => points[id].distanceTo(center)));
    faces.push({ tri, ids, center, radius });
  }
  const q = new Vector3(), bary = new Vector3();
  const weights = indices.map(index => {
    const p = project(index);
    let best = Infinity, closest;
    for (const face of faces) {
      if (face.center.distanceToSquared(p) >= (best + face.radius) ** 2) continue;
      const distance = face.tri.closestPointToPoint(p, q).distanceTo(p);
      if (distance < best) {
        best = distance;
        closest = face;
        face.tri.getBarycoord(q, bary);
      }
    }
    const values = bary.toArray().map(v => Math.max(v, 0));
    const total = values[0] + values[1] + values[2];
    return closest.ids.map((id, k) => [id, values[k] / total]).filter(([, w]) => w > 0);
  });
  return { mesh, indices, weights };
}

// A controlled pinch for the contact test. Draw the valleys of one rear
// pleat to a 2 mm gap, letting its ridge rise as the base narrows.
function stress(xyz, amount) {
  const left = 16;
  for (let row = 5; row < rows.length; row++) {
    const t = Math.min(1, (row - 4) / 4);
    const strength = amount * t * t * (3 - 2 * t);
    const point = col => new Vector3().fromArray(xyz, 3 * at(row, col));
    const a = point(left), b = point(left + 2), tip = point(left + 1);
    const mid = a.clone().lerp(b, 0.5);
    const side = (a.distanceTo(tip) + b.distanceTo(tip)) / 2;
    const outward = tip.clone().sub(mid).normalize();
    const span = b.clone().sub(a);
    span.setLength(span.length() / 2 - 0.001);
    for (let step = 0; step < 4; step++) {
      const shift = strength * (1 - step / 4);
      const l = left - step, r = left + 2 + step;
      point(l).addScaledVector(span, shift).toArray(xyz, 3 * at(row, l));
      point(r).addScaledVector(span, -shift).toArray(xyz, 3 * at(row, r));
    }
    const lift = 0.75 * (side - mid.distanceTo(tip));
    tip.addScaledVector(outward, lift * strength).toArray(xyz, 3 * at(row, left + 1));
  }
}

export function clothAdapter(root) {
  let mesh;
  root.traverse(node => {
    if (node.isSkinnedMesh && node.material.name === 'Dress') mesh = node;
  });
  if (!mesh?.geometry.index || !mesh.geometry.attributes.uv) throw Error('Expected an indexed Dress mesh with UVs.');
  const { anchors, triangles, inverseMass, indices } = skirt(mesh);
  const bindings = [bind(mesh, indices, anchors, triangles)];
  const point = new Vector3();
  function sample() {
    const xyz = new Float64Array(anchors.length * 3);
    for (const [i, index] of anchors.entries())
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).toArray(xyz, 3 * i);
    return xyz;
  }
  return {
    patches: [{ name: 'Pleated skirt', triangles, inverseMass, thickness: 0.0135, sample, bindings, stress }],
    focus: [0.13, 0.93, -0.128],
    camera: [0.8, -0.65, -1],
    height: 0.26,
  };
}
