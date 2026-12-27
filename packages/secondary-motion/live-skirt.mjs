import { Matrix4, Quaternion, Triangle, Vector3 } from 'three';

// Camelia's skirt atlas has 22 pleats of 19 columns each, with the first
// column duplicated at the UV cut. Rows 57–61 turn back inside the hem.
const pleats = 22, stride = 19, width = 2 * pleats;
// In live VRM the first eight rows are sewn into the belt. Begin the
// proxy at its lower seam so the pleat clearance does not inflate the waist.
const previewRows = [8, 14, 20, 28, 35, 56];
const bakeRows = [0, 5, 10, 15, 20, 24, 28, 32, 35, 44, 56];
const at = (row, col) => row * width + (col + width) % width;

function skirt(mesh, rows) {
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
    return null;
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
// pleat to a 2 mm gap, letting the ridge rise as the base narrows.
function pinch(xyz, amount, rows) {
  const left = 16, live = rows === previewRows;
  for (let row = live ? 3 : 5; row < rows.length; row++) {
    const t = Math.min(1, live ? (rows[row] - 20) / 15 : (row - 4) / 4);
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

// The VRM has independent spring ribs. During large thigh lifts the native
// solver can put neighbouring ribs on opposite sides of the same leg. Couple
// their render rotations into a continuous fan before resolving local folds.
// The untouched transforms are restored before the next spring integration.
function fan(mesh) {
  const { skeleton, geometry } = mesh, { position, uv, skinIndex, skinWeight } = geometry.attributes;
  const bones = skeleton.bones;
  const index = name => bones.findIndex(b => b.name === name);
  const ribs = Array.from({ length: 16 }, (_, i) => index('Hem' + String(i + 1).padStart(2, '0')));
  const hips = index('Hips'), spine = index('Spine');
  const legs = ['Left','Right'].map(side => [index(side + 'UpLeg'), index(side + 'Leg')]);
  if ([hips, spine, ...ribs, ...legs.flat()].includes(-1) ||
      ribs.some(i => bones[i].parent !== bones[hips]) ||
      !skinIndex || !skinWeight || skinIndex.isInterleavedBufferAttribute || skinWeight.isInterleavedBufferAttribute)
    return null;

  // Reuse one alternate set of attributes. The waist remains torso-bound,
  // the pleats, trim and lining share a continuous blend around the seam.
  const indices = skinIndex.clone(), weights = skinWeight.clone();
  const smooth = n => n <= 0 ? 0 : n >= 1 ? 1 : n * n * (3 - 2 * n);
  for (const i of new Set(geometry.index.array)) {
    const u = Math.floor(16 * uv.getX(i)), v = Math.floor(16 * uv.getY(i));
    const panel = v >= 12 && u < 8 ? 82 : u + 16 * v;
    const y = position.getY(i);
    if (panel < 82 || panel > 151 || y < .8 || y > 1.157) continue;
    const hem = smooth((1.107 - y) / .115);
    const torso = Math.min(1, Math.max(0, (y - 1.036) / .26)) * (1 - hem);
    const a = (Math.atan2(position.getX(i), position.getZ(i) - .025) * 8 / Math.PI + 16) % 16;
    const id = Math.floor(a), t = a - id;
    indices.setXYZW(i, hips, spine, ribs[id], ribs[(id + 1) % 16]);
    weights.setXYZW(i, 1 - hem - torso, torso, hem * (1 - t), hem * t);
  }
  const bind = id => skeleton.boneInverses[id].clone().invert();
  const root = bind(hips), toRest = new Matrix4();
  const fromRoot = root.clone().invert(), basis = new Quaternion().setFromRotationMatrix(fromRoot);
  const state = ribs.map((id, i) => {
    const angle = Math.PI * i / 8;
    const rest = fromRoot.clone().multiply(bind(id));
    return {
      bone: bones[id], sine: Math.sin(angle), cosine: Math.cos(angle),
      bindQ: new Quaternion().setFromRotationMatrix(rest), bindP: new Vector3().setFromMatrixPosition(rest),
      q: new Quaternion(), p: new Vector3(),
    };
  });
  const axis = new Vector3(1, 0, 0).applyQuaternion(basis);
  const tmp = new Vector3(), v = new Vector3(), q = new Quaternion();
  let active = false;
  function sync(bone) {
    // three-vrm owns the local matrices of the spring joints.
    bone.updateMatrix();
    bone.updateMatrixWorld(true);
  }
  function restore() {
    if (!active) return;
    geometry.setAttribute('skinIndex', skinIndex);
    geometry.setAttribute('skinWeight', skinWeight);
    for (const s of state) {
      s.bone.position.copy(s.p);
      s.bone.quaternion.copy(s.q);
      sync(s.bone);
    }
    active = false;
  }
  function prepare() {
    restore();
    toRest.copy(bones[hips].matrixWorld).invert().premultiply(root);
    let front = 0, back = 0;
    for (const [upper, knee] of legs) {
      tmp.setFromMatrixPosition(bones[knee].matrixWorld)
        .sub(v.setFromMatrixPosition(bones[upper].matrixWorld)).transformDirection(toRest);
      const pitch = Math.atan2(tmp.z, -tmp.y) - .05;
      // Ramp in from the resting pitch. A hard forward dead zone lets
      // the returning thigh cut through the lining before it is vertical.
      const clearance = .07 * smooth(pitch / .34);
      front = Math.max(front, pitch - clearance);
      back = Math.max(back, -pitch - .07);
    }
    geometry.setAttribute('skinIndex', indices);
    geometry.setAttribute('skinWeight', weights);
    active = true;
    // A fast leg can leave a native spring on the wrong side even after
    // the leg returns to vertical. Relax only the excess deflection then.
    let bend = Math.max(front, back);
    for (const s of state) bend = Math.max(bend, s.bone.quaternion.angleTo(s.bindQ) - .04);
    const blend = .92 * smooth(bend / .24);
    for (const s of state) {
      const { bone, cosine, sine } = s;
      s.p.copy(bone.position);
      s.q.copy(bone.quaternion);
      const f = front * Math.min(1, Math.max(0, .3 + cosine));
      const b = back * Math.min(1, Math.max(0, .3 - cosine));
      q.setFromAxisAngle(axis, .91 * (b - f)).multiply(s.bindQ);
      bone.quaternion.slerp(q, blend);
      bone.position.copy(s.bindP).add(v.set(.042 * sine * front, .030 * f, .053 * f).applyQuaternion(basis));
      sync(bone);
    }
  }
  return { prepare, restore };
}

// Identify the pleat atlas by its actual UV lattice. A material name alone
// cannot prove the required topology. Leave unmatched rigs untouched.
export function skirtPatches(root, { baked = false } = {}) {
  const rows = baked ? bakeRows : previewRows;
  let mesh, grid;
  root.traverse(node => {
    if (mesh || !node.isSkinnedMesh || node.material?.name !== 'Dress') return;
    const { attributes, index, morphAttributes, morphTargetsRelative } = node.geometry;
    const p = attributes.position;
    if (!index || !attributes.uv || !p || !(p.array instanceof Float32Array) ||
        p.normalized || p.isInterleavedBufferAttribute ||
        (morphAttributes.position?.length && !morphTargetsRelative)) return;
    grid = skirt(node, rows);
    if (grid) mesh = node;
  });
  if (!mesh) return [];
  const { indices, anchors, triangles, inverseMass } = grid;
  const bindings = [bind(mesh, indices, anchors, triangles)];
  const point = new Vector3();
  function sample() {
    const xyz = new Float64Array(anchors.length * 3);
    for (const [i, index] of anchors.entries())
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).toArray(xyz, 3 * i);
    return xyz;
  }
  const hooks = baked ? null : fan(mesh);
  const stress = (xyz, amount) => pinch(xyz, amount, rows);
  return [{ ...hooks, name: 'Pleated skirt', triangles, inverseMass, thickness: baked ? 0.0135 : 0.017, sample, bindings, stress }];
}
