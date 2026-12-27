// Independent check of the actual skinned triangles, including the skirt's
// turned-under hem and its lining. Counts pairs of non-adjacent triangles
// that cross in the live simulation or in the exported comparison clips.
import assert from 'node:assert/strict';
import { Box3, Ray, Vector3 } from 'three';

// A finite segment must pass through a face. Exclude endpoint touches and
// coplanar triangles. Test the three edges of both faces without backface culling.
const ray = new Ray(), hit = new Vector3();
function crosses({ a, b, c }, face) {
  return pierces(a, b, face) || pierces(b, c, face) || pierces(c, a, face);
}
function pierces(start, end, { a, b, c }) {
  ray.origin.copy(start);
  ray.direction.subVectors(end, start);
  return ray.intersectTriangle(a, b, c, false, hit) &&
    hit.distanceToSquared(start) > 1e-18 && hit.distanceToSquared(end) > 1e-18 &&
    hit.distanceToSquared(start) < ray.direction.lengthSq();
}

// Split once in the rest pose. Refit every box after sampling the skin so
// even very large displacements cannot hide a crossing from the traversal.
function tree(faces) {
  const box = new Box3();
  if (faces.length <= 6) return { box, faces };
  for (const f of faces) box.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c);
  const size = box.getSize(new Vector3());
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  const center = f => f.a[axis] + f.b[axis] + f.c[axis];
  faces.sort((a, b) => center(a) - center(b));
  const mid = Math.floor(faces.length / 2);
  return { box, left: tree(faces.slice(0, mid)), right: tree(faces.slice(mid)) };
}

function refit({ box, faces, left, right }) {
  if (!faces) return box.copy(refit(left)).union(refit(right));
  box.makeEmpty();
  for (const f of faces)
    box.union(f.box.makeEmpty().expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c));
  return box;
}

function compare(a, b, counts) {
  if (!a.box.intersectsBox(b.box)) return;
  if (a === b && !a.faces) {
    compare(a.left, a.left, counts);
    compare(a.left, a.right, counts);
    compare(a.right, a.right, counts);
  } else if (!a.faces) {
    compare(a.left, b, counts);
    compare(a.right, b, counts);
  } else if (!b.faces) {
    compare(a, b.left, counts);
    compare(a, b.right, counts);
  } else {
    for (const f of a.faces) for (const g of b.faces) {
      if ((a === b && f.id >= g.id) || !f.box.intersectsBox(g.box)) continue;
      if (f.vertices.includes(g.a) || f.vertices.includes(g.b) || f.vertices.includes(g.c)) continue;
      if (crosses(f, g) || crosses(g, f)) counts[f.layer + g.layer]++;
    }
  }
}

export function skirtSurface(mesh) {
  const { index, attributes: { uv, position } } = mesh.geometry;
  const points = new Map(), welded = new Map(), seams = [], faces = [], totals = [0, 0];
  function vertex(i) {
    if (points.has(i)) return points.get(i);
    // Duplicated seam vertices have identical bind positions.
    const p = new Vector3().fromBufferAttribute(position, i);
    const key = p.toArray().join(',');
    if (welded.has(key)) seams.push([i, welded.get(key)[1]]);
    else welded.set(key, [i, p]);
    points.set(i, welded.get(key)[1]);
    return points.get(i);
  }
  for (let k = 0; k < index.count; k += 3) {
    const i = index.getX(k);
    const x = Math.floor(16 * uv.getX(i)), y = Math.floor(16 * uv.getY(i));
    const panel = y >= 12 && x < 8 ? 82 : x + 16 * y;
    if (panel !== 82 && panel !== 105) continue;
    const a = vertex(i), b = vertex(index.getX(k + 1)), c = vertex(index.getX(k + 2));
    const layer = panel === 82 ? 0 : 1;
    faces.push({ id: k, a, b, c, layer, vertices: [a, b, c], box: new Box3() });
    totals[layer]++;
  }
  assert(totals.every(n => n > 0), 'Missing skirt or lining');
  const root = tree(faces), copy = new Vector3();
  function count() {
    for (const [i, p] of welded.values()) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
      assert(Number.isFinite(p.lengthSq()), 'Invalid skinned vertex');
    }
    for (const [i, p] of seams) {
      mesh.getVertexPosition(i, copy).applyMatrix4(mesh.matrixWorld);
      assert(copy.distanceTo(p) < 1e-7, 'Open UV seam');
    }
    refit(root);
    const counts = [0, 0, 0];
    compare(root, root, counts);
    return counts;
  }
  return { totals, count };
}
