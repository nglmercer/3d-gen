// Three.js adapter. Use the same joint implementation as a native three-vrm
// player, even for a plain glTF rig. The host owns the pose and the render loop.
import { Vector3 } from 'three';
import {
  VRMSpringBoneManager, VRMSpringBoneJoint, VRMSpringBoneCollider,
  VRMSpringBoneColliderShapeSphere, VRMSpringBoneColliderShapeCapsule,
} from '@pixiv/three-vrm';

const v = xyz => new Vector3().fromArray(xyz);

export function createMotion(objects, extension) {
  const manager = new VRMSpringBoneManager();
  const node = id => {
    const obj = objects[id];
    if (!obj?.isObject3D) throw Error('Missing Three.js node ' + id);
    return obj;
  };
  // Resolve everything first so a failed binding leaves the live scene alone.
  for (const { node: id } of extension.colliders ?? []) node(id);
  for (const spring of extension.springs) {
    if (spring.center !== undefined) node(spring.center);
    spring.joints.forEach((j, i) => {
      if (i && node(j.node).parent !== node(spring.joints[i - 1].node)) throw Error('Unbound chain ' + spring.name);
    });
  }
  const colliders = (extension.colliders ?? []).map(({ node: id, shape }) => {
    const { offset, radius, tail } = shape.sphere ?? shape.capsule;
    const collider = new VRMSpringBoneCollider(tail
      ? new VRMSpringBoneColliderShapeCapsule({ offset: v(offset), tail: v(tail), radius })
      : new VRMSpringBoneColliderShapeSphere({ offset: v(offset), radius }));
    node(id).add(collider);
    return collider;
  });
  const groups = (extension.colliderGroups ?? []).map(({ name, colliders: indices }) =>
    ({ name, colliders: indices.map(i => colliders[i]) }));
  const driven = new Map();
  const automatic = new Map();
  for (const spring of extension.springs) {
    const contacts = (spring.colliderGroups ?? []).map(i => groups[i]);
    for (const [i, { node: id, gravityDir, ...settings }] of spring.joints.slice(0, -1).entries()) {
      const bone = node(id);
      automatic.set(bone, bone.matrixAutoUpdate);
      const joint = new VRMSpringBoneJoint(bone, node(spring.joints[i + 1].node),
        { ...settings, gravityDir: v(gravityDir) }, contacts);
      if (spring.center !== undefined) joint.center = node(spring.center);
      manager.addJoint(joint);
      driven.set(id, bone);
    }
  }
  function sync() {
    for (const bone of driven.values()) bone.updateWorldMatrix(true, true);
    for (const c of colliders) c.updateWorldMatrix(true, false);
  }
  sync();
  manager.setInitState();
  function reset() {
    sync();
    manager.reset();
  }
  function step(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 0.1) throw Error('Expected a small positive time step');
    manager.update(seconds);
  }
  function dispose() {
    reset();
    for (const joint of [...manager.joints]) {
      joint.center = null;
      manager.deleteJoint(joint);
    }
    for (const [bone, value] of automatic) bone.matrixAutoUpdate = value;
    for (const c of colliders) c.removeFromParent();
    driven.clear();
  }
  return { driven, manager, step, reset, dispose };
}

// A single simulation clock for interactive players. Sample the driver at each
// substep. After a hidden tab or a seek, avoid replaying minutes of stale input.
export function fixedClock(motion, poseAt, hz = 60) {
  if (!Number.isInteger(hz) || hz < 20 || hz > 240) throw Error('Expected 20 to 240 Hz');
  let frame;
  return function advance(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw Error('Invalid clock time');
    const target = Math.floor(seconds * hz + 1e-8);
    if (frame == null || target < frame || target - frame > hz / 4) {
      frame = target;
      poseAt(frame / hz);
      motion.reset();
    }
    while (frame < target) {
      poseAt(++frame / hz);
      motion.step(1 / hz);
    }
  };
}
