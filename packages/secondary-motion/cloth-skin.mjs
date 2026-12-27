import { Matrix3, Matrix4, Vector3 } from 'three';
import { createClothSolver } from './cloth.mjs';

// A one-to-one adapter for small mesh panels. Use a coarser map with
// barycentric bindings instead on high resolution art or duplicated UV seams.
export function vertexPatch(mesh, { indices, inverseMass, triangles, edges, ...settings }) {
  const point = new Vector3();
  return {
    ...settings, inverseMass, triangles, edges,
    bindings: [{ mesh, indices, weights: Array.from(indices, (_, i) => [[i, 1]]) }],
    sample() {
      const positions = new Float64Array(3 * indices.length);
      for (let i = 0; i < indices.length; i++)
        mesh.getVertexPosition(indices[i], point).applyMatrix4(mesh.matrixWorld).toArray(positions, 3*i);
      return positions;
    },
  };
}

// Invert the blended linear transform, not a blend of inverses. Translation
// drops out for displacement vectors. Cache one matrix per joint per pose
// instead of recomputing the entire skin for three axes at each vertex.
function skinInverse(mesh) {
  const linear = new Matrix3();
  function invert() {
    const det = linear.determinant();
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) throw Error('Singular cloth binding on ' + mesh.name);
    return linear.invert();
  }
  if (!mesh.isSkinnedMesh) {
    linear.setFromMatrix4(mesh.matrixWorld);
    const matrix = invert();
    return () => matrix;
  }
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const { bones, boneInverses } = mesh.skeleton;
  const toWorld = new Matrix4().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
  const cache = [], combined = new Matrix4();
  return vertex => {
    const dst = linear.elements;
    dst.fill(0);
    for (let j = 0; j < 4; j++) {
      const weight = skinWeight.getComponent(vertex, j);
      if (!weight) continue;
      const k = skinIndex.getComponent(vertex, j);
      if (!cache[k]) {
        combined.multiplyMatrices(toWorld, bones[k].matrixWorld).multiply(boneInverses[k]).multiply(mesh.bindMatrix);
        cache[k] = new Matrix3().setFromMatrix4(combined).elements;
      }
      const m = cache[k];
      for (let d = 0; d < 9; d++) dst[d] += weight * m[d];
    }
    return invert();
  };
}

// Live edits are usually confined to a few folds. Precompute the reverse
// mapping once so an affected point need not scan a whole garment every frame.
function affectedVertices(weights, n) {
  const count = new Uint32Array(n);
  for (const row of weights) for (const [id] of row) count[id]++;
  const byPoint = Array.from(count, size => new Uint32Array(size));
  const seen = new Uint8Array(weights.length), active = new Uint32Array(weights.length);
  for (let v = 0; v < weights.length; v++) {
    for (const [id] of weights[v]) byPoint[id][--count[id]] = v;
  }
  return ({ base, target, positions }) => {
    seen.fill(0);
    let size = 0;
    for (let i = 0; i < n; i++) {
      const j = 3 * i;
      if (base[j] === positions[j] && base[j+1] === positions[j+1] && base[j+2] === positions[j+2] &&
        base[j] === target[j] && base[j+1] === target[j+1] && base[j+2] === target[j+2]) continue;
      for (const v of byPoint[i]) {
        if (seen[v]) continue;
        seen[v] = 1;
        active[size++] = v;
      }
    }
    return active.subarray(0, size);
  };
}

function bindingMap(patches, compact) {
  const bindings = [], claimed = new Map();
  for (const [patch, definition] of patches.entries()) {
    const n = definition.inverseMass.length;
    for (const { mesh, indices, weights } of definition.bindings) {
      const attr = mesh?.geometry?.attributes?.position;
      if (!mesh?.isMesh || !attr || attr.itemSize !== 3 || attr.normalized ||
          attr.isInterleavedBufferAttribute || !(attr.array instanceof Float32Array) ||
          mesh.geometry.morphAttributes.position?.length && !mesh.geometry.morphTargetsRelative)
        throw Error('Expected float positions with relative morphs');
      if (indices.length !== weights.length) throw Error('Missing cloth bindings');
      if (!claimed.has(attr)) claimed.set(attr, new Set());
      const taken = claimed.get(attr);
      for (const [i, index] of indices.entries()) {
        if (!Number.isInteger(index) || index < 0 || index >= attr.count || taken.has(index))
          throw Error('Invalid or repeated render vertex on ' + mesh.name);
        taken.add(index);
        let total = 0;
        for (const [id, amount] of weights[i]) {
          if (!Number.isInteger(id) || id < 0 || id >= n || !Number.isFinite(amount) || amount < 0)
            throw Error('Invalid cloth weight on ' + mesh.name);
          total += amount;
        }
        // A missing fraction stays sewn to the original surface.
        if (total > 1.00001) throw Error('Excess cloth weight on ' + mesh.name);
      }
      bindings.push({ mesh, indices, weights, patch, changedVertices: compact ? affectedVertices(weights, n) : null });
    }
  }
  return bindings;
}

// Evaluate after the pose and any hair/cloth springs. sample() never sees
// last frame's render displacement. No extra integration clock is required.
export function createClothMotion({ patches }, settings) {
  if (!patches?.length) throw Error('Missing cloth patches');
  const solvers = patches.map(patch => createClothSolver(patch, settings));
  const bindings = bindingMap(patches, settings?.compact);
  const raw = new Vector3(), live = new Vector3();
  const changed = new Map();
  function restore() {
    for (const [attr, backup] of changed) {
      for (let i = 0; i < backup.length; i += 4) {
        attr.setXYZ(backup[i], backup[i+1], backup[i+2], backup[i+3]);
      }
      attr.needsUpdate = true;
    }
    changed.clear();
  }
  function reset() {
    restore();
    for (const s of solvers) s.reset();
  }
  function evaluate(strength) {
    if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw Error('Expected strength in [0,1]');
    restore();
    return patches.map((patch, i) => {
      const base = patch.sample(), target = Float64Array.from(base);
      if (strength) patch.stress?.(target, strength);
      // An optional garment-specific body projection must not affect the
      // uncorrected side of the comparison. Self-contact sees the fitted pose.
      const fitted = patch.project ? target.slice() : target;
      patch.project?.(fitted);
      const result = solvers[i].solve(fitted);
      let correction = result.correction;
      if (patch.project) {
        correction = 0;
        for (let j = 0; j < target.length; j += 3) {
          correction = Math.max(correction, raw.fromArray(target, j).distanceTo(live.fromArray(result.positions, j)));
        }
      }
      if (patch.project && fitted.some((x, j) => x !== target[j])) result.before = solvers[i].measure(target);
      return { name: patch.name, base, target, ...result, selfCorrection: result.correction, correction };
    });
  }
  function offsets(states) {
    return bindings.map(({ mesh, indices, weights, patch, changedVertices }) => {
      const { base, target, positions } = states[patch];
      const inverse = skinInverse(mesh);
      const active = changedVertices?.(states[patch]);
      const ids = active ? active.map(v => indices[v]) : indices;
      const input = new Float32Array(3 * ids.length);
      const contact = new Float32Array(input.length);
      for (let i = 0; i < ids.length; ++i) {
        raw.setScalar(0);
        live.setScalar(0);
        for (const [id, w] of weights[active ? active[i] : i]) {
          const j = id*3;
          raw.x += w*(target[j] - base[j]);
          raw.y += w*(target[j+1] - base[j+1]);
          raw.z += w*(target[j+2] - base[j+2]);
          live.x += w*(positions[j] - base[j]);
          live.y += w*(positions[j+1] - base[j+1]);
          live.z += w*(positions[j+2] - base[j+2]);
        }
        if (!raw.lengthSq() && !live.lengthSq()) continue;
        const local = inverse(ids[i]);
        raw.applyMatrix3(local).toArray(input, 3*i);
        live.applyMatrix3(local).toArray(contact, 3*i);
      }
      return { mesh, indices: ids, input, contact };
    });
  }
  // Re-display exactly the same animation sample when the A/B switch
  // changes. Do not advance either spring history or swept collision state.
  function display(outputs, enabled) {
    restore();
    for (const { mesh, indices, input, contact } of outputs) {
      const attr = mesh.geometry.attributes.position;
      const xyz = enabled ? contact : input;
      for (let i = 0; i < indices.length; ++i) {
        const dx = xyz[3*i], dy = xyz[3*i+1], dz = xyz[3*i+2];
        if (dx === 0 && dy === 0 && dz === 0) continue;
        if (!changed.has(attr)) changed.set(attr, []);
        const j = indices[i], x = attr.getX(j), y = attr.getY(j), z = attr.getZ(j);
        changed.get(attr).push(j,x,y,z);
        attr.setXYZ(j, x+dx, y+dy, z+dz);
      }
      if (changed.has(attr)) attr.needsUpdate = true;
    }
  }
  function update({ strength = 0, enabled = true, apply = true } = {}) {
    const states = evaluate(strength);
    const outputs = states.some(s => s.correction > 0) || strength || !apply ? offsets(states) : [];
    if (apply) display(outputs, enabled);
    return { states, outputs };
  }
  function measure(index, xyz) { return solvers[index].measure(xyz); }
  return { update, display, restore, reset, offsets, measure };
}
