import { stripWeights } from './profile.mjs';

// Create a linear chain before binding a procedural rig. Points and stations
// are in the caller's authoring space. The caller maps them to local transforms
// in addJoint, so the same recipe works for both metre and drawing coordinates.
export function addStrip({ parent, joints, points, stations }, addJoint) {
  if (typeof addJoint !== 'function' || !parent || !Array.isArray(joints) || joints.length < 2 ||
      joints.some(n => typeof n !== 'string' || !n.trim() || n === parent) ||
      new Set(joints).size !== joints.length || !Array.isArray(points) || points.length !== joints.length)
    throw Error('Expected a support, unique auxiliary joints and matching points');
  const arc = [0];
  for (const [i, p] of points.entries()) {
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw Error('Invalid strip point');
    if (!i) continue;
    const length = Math.hypot(...p.map((v, k) => v - points[i - 1][k]));
    if (!Number.isFinite(length) || !length) throw Error('Invalid strip segment');
    arc.push(arc[i - 1] + length);
  }
  const coordinates = stations ?? arc;
  const weights = (value, free) => stripWeights(joints, coordinates, value, parent, free);
  weights(0, 0); // Reject an invalid weighting curve before touching the rig.
  joints.forEach((name, i) => addJoint(name, i ? joints[i - 1] : parent, ...points[i]));
  return { joints, weights, length: arc.at(-1) };
}

// A panel may bridge several strips. Keep a common pin and blend repeated
// supports. Reject an overfull influence set rather than dropping a seam.
export function blendWeights(contributions) {
  const sum = new Map();
  let total = 0;
  for (const [factor, weights] of contributions) {
    if (!Number.isFinite(factor) || factor < 0) throw Error('Bad blend factor');
    for (const [key, value] of weights) {
      if (!Number.isFinite(value) || value < 0) throw Error('Bad joint weight');
      const amount = factor * value;
      if (!amount) continue;
      sum.set(key, (sum.get(key) ?? 0) + amount);
      total += amount;
    }
  }
  if (sum.size > 4 || Math.abs(total - 1) > 1e-6) throw Error('Expected at most four influences summing to one');
  return [...sum].map(([key, weight]) => [key, weight / total]);
}
