// Segment/triangle narrow phase on actual skinned geometry. A passing spring
// test alone cannot detect the inner pleats passing through the stockings.
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';
import assert from 'node:assert/strict';
import { Box3, Ray, Vector3 } from 'three';

function band(mesh, low, high) {
  const positions = mesh.geometry.attributes.position;
  const indices = mesh.geometry.index.array;
  const points = new Map(), faces = [];
  for (let i = 0; i < indices.length; i += 3) {
    const ids = [indices[i], indices[i + 1], indices[i + 2]];
    if (!ids.some(id => positions.getY(id) > low && positions.getY(id) < high)) continue;
    const v = ids.map(id => {
      if (!points.has(id)) points.set(id, new Vector3());
      return points.get(id);
    });
    faces.push({ v, box: new Box3() });
  }
  assert(faces.length > 0, mesh.material.name + ' has no triangles at thigh height');
  return () => {
    for (const [id, point] of points) {
      mesh.applyBoneTransform(id, point.fromBufferAttribute(positions, id));
      point.applyMatrix4(mesh.matrixWorld);
      assert(Number.isFinite(point.lengthSq()));
    }
    for (const f of faces) f.box.setFromPoints(f.v);
    return faces;
  };
}

// About 24 mm per grid cell. A box test still rejects disjoint faces in a
// shared cell. Try edges in both directions and count a pleat face only once.
function cells(box, visit) {
  const at = x => Math.floor(x * 42);
  for (let x = at(box.min.x); x <= at(box.max.x); x++)
    for (let y = at(box.min.y); y <= at(box.max.y); y++)
      for (let z = at(box.min.z); z <= at(box.max.z); z++) visit(x * 65536 + y * 256 + z);
}
const ray = new Ray(), point = new Vector3();
function crosses(edges, triangle) {
  for (let i = 0; i < 3; i++) {
    ray.origin.copy(edges[i]);
    ray.direction.subVectors(edges[(i + 1) % 3], ray.origin);
    const distance = ray.direction.length();
    if (distance < 1e-10) continue;
    ray.direction.divideScalar(distance);
    if (ray.intersectTriangle(...triangle, false, point) && point.distanceToSquared(ray.origin) < distance ** 2)
      return true;
  }
  return false;
}
function intersections(skirt, stockings) {
  const grid = new Map();
  for (const f of stockings) cells(f.box, key => {
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(f);
  });
  let count = 0;
  for (const cloth of skirt) {
    let hit = false;
    cells(cloth.box, key => {
      if (hit || !grid.has(key)) return;
      for (const leg of grid.get(key)) {
        if (!cloth.box.intersectsBox(leg.box)) continue;
        if (crosses(cloth.v, leg.v) || crosses(leg.v, cloth.v)) {
          hit = true;
          break;
        }
      }
    });
    if (hit) count++;
  }
  return count;
}

export function skirtLegProbe(meshes) {
  // Aster packs the tights in the same material as the boots. Select in
  // bind space so the same triangles are tested even when the leg swings.
  const material = name => meshes.find(mesh => mesh.material.name === name);
  const skirt = band(material('Dress'), 0.76, 1.045);
  const stockings = band(material('Shoes'), 0.69, 1.03);
  return () => intersections(skirt(), stockings());
}

export function checkSkirt(avatar, meshes, stress) {
  const crossings = skirtLegProbe(meshes);
  const { humanoid, scene, springBoneManager } = avatar;
  for (const stride of stress ? [0, 0.18, 0.32] : [0, 0.18]) {
    humanoid.resetNormalizedPose();
    let samples = 0, failures = 0, peak = 0;
    for (let frame = 0; frame < 180; frame++) {
      // Reproduce Avatar Lab's torso motion, then repeat with opposing thighs.
      poseAvatar(humanoid, frame / 60, stride);
      if (frame === 0) {
        avatar.update(0);
        scene.updateMatrixWorld(true);
        springBoneManager.reset();
      }
      avatar.update(1 / 60);
      if (frame % 6) continue;
      scene.updateMatrixWorld(true);
      const hits = crossings();
      samples++;
      if (hits > 0) failures++;
      peak = Math.max(peak, hits);
    }
    console.log({ legSwingRad: stride, samples, framesWithCrossings: failures, maxCrossingFaces: peak });
    assert.equal(failures, 0, 'Stockings crossed the skirt');
  }
}
