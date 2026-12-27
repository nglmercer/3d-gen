import { Matrix3, Vector3, Vector4 } from 'three';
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

// World-space contact corrections need the inverse of the *blended* linear
// skin transform. w=0 removes translation, including the bone pivot.
function skinInverse() {
  const axis = new Vector4(), linear = new Matrix3();
  return (mesh, vertex) => {
    if (!mesh.isSkinnedMesh) linear.setFromMatrix4(mesh.matrixWorld);
    else {
      for (let i = 0; i < 3; ++i) {
        axis.set(0,0,0,0).setComponent(i,1);
        mesh.applyBoneTransform(vertex, axis).applyMatrix4(mesh.matrixWorld);
        linear.elements[3*i] = axis.x;
        linear.elements[3*i+1] = axis.y;
        linear.elements[3*i+2] = axis.z;
      }
    }
    const det = linear.determinant();
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) throw Error('Singular cloth binding on ' + mesh.name);
    return linear.invert();
  };
}

function bindingMap(patches) {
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
      bindings.push({ mesh, indices, weights, patch, attr });
    }
  }
  return bindings;
}

// Evaluate after the pose and any hair/cloth springs. sample() never sees
// last frame's render displacement. No extra integration clock is required.
export function createClothMotion({ patches }, settings) {
  if (!patches?.length) throw Error('Missing cloth patches');
  const solvers = patches.map(patch => createClothSolver(patch, settings));
  const bindings = bindingMap(patches);
  const inverse = skinInverse();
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
      const result = solvers[i].solve(target);
      return { name: patch.name, base, target, ...result };
    });
  }
  function offsets(states) {
    return bindings.map(({ mesh, indices, weights, patch }) => {
      const { base, target, positions } = states[patch];
      const input = new Float32Array(3 * indices.length);
      const contact = new Float32Array(input.length);
      for (let i = 0; i < indices.length; ++i) {
        raw.setScalar(0);
        live.setScalar(0);
        for (const [id, w] of weights[i]) {
          const j = id*3;
          raw.x += w*(target[j] - base[j]);
          raw.y += w*(target[j+1] - base[j+1]);
          raw.z += w*(target[j+2] - base[j+2]);
          live.x += w*(positions[j] - base[j]);
          live.y += w*(positions[j+1] - base[j+1]);
          live.z += w*(positions[j+2] - base[j+2]);
        }
        if (!raw.lengthSq() && !live.lengthSq()) continue;
        const local = inverse(mesh, indices[i]);
        raw.applyMatrix3(local).toArray(input, 3*i);
        live.applyMatrix3(local).toArray(contact, 3*i);
      }
      return { mesh, indices, input, contact };
    });
  }
  function update({ strength = 0, enabled = true, apply = true } = {}) {
    const states = evaluate(strength);
    const outputs = states.some(s => s.correction > 0) || strength || !apply ? offsets(states) : [];
    if (apply) for (const { mesh, indices, input, contact } of outputs) {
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
    return { states, outputs };
  }
  return { update, restore, reset };
}
