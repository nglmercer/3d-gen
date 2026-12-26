/**
 * Optional, deliberately small secondary-motion experiment. Consumes a deformed
 * panel and six leg joints (hip, knee, ankle, L then R) at fixed 30 Hz.
 * It never changes the original mesh, animation or facial targets.
 */
import { Vector3 } from 'three';

const columns = 24, rows = 4;
const count = columns * rows;
const vector = () => new Vector3();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class HemProxy {
  constructor(rest, radii) {
    this.radii = [radii.L, radii.R];
    this.at = new Uint32Array(count);
    this.p = Array.from({ length: count }, vector);
    this.target = this.p.map(vector);
    this.velocity = this.p.map(vector);
    this.delta = this.p.map(vector);
    this.joints = Array.from({ length: 6 }, vector);
    this.ab = vector();
    this.ap = vector();
    this.offset = vector();
    this.n = vector();
    this.output = new Float32Array(rest.length);
    this.map = new Uint8Array(rest.length / 3 * 4);
    this.weights = new Float32Array(this.map.length);
    // Bind four rings to cloth vertices in rest space. The top ring stays pinned.
    let low = Infinity, high = -Infinity, back = Infinity, front = -Infinity;
    for (let i = 0; i < rest.length; i += 3) {
      low = Math.min(low, rest[i + 1]); high = Math.max(high, rest[i + 1]);
      back = Math.min(back, rest[i + 2]); front = Math.max(front, rest[i + 2]);
    }
    const closest = new Float64Array(count).fill(Infinity);
    for (let i = 0; i < rest.length; i += 3) {
      const theta = Math.atan2(rest[i], rest[i + 2] - 0.5 * (front + back));
      const u = (1 + theta / (Math.PI * 2)) * columns % columns;
      const v = clamp((high - rest[i + 1]) / (high - low) * (rows - 1), 0, rows - 1);
      const col = Math.floor(u), row = Math.min(Math.floor(v), rows - 2);
      for (let k = 0; k < 4; k++) {
        const a = col + k % 2, b = row + (k >> 1), node = b * columns + a % columns;
        const distance = (a - u) ** 2 + 8 * (b - v) ** 2;
        if (distance < closest[node]) {
          closest[node] = distance;
          this.at[node] = i / 3;
        }
        const dest = (i / 3) * 4 + k;
        this.map[dest] = node;
        this.weights[dest] = (1 - Math.abs(a - u)) * (1 - Math.abs(b - v));
      }
    }
    if (new Set(this.at).size !== count) throw Error('Ambiguous binding');
  }

  // Project each free node out of both tapered thighs and shins.
  project(p, target) {
    for (let s = 0; s < 2; s++) for (let k = 0; k < 2; k++) {
      const a = this.joints[s * 3 + k];
      const ab = this.ab.subVectors(this.joints[s * 3 + k + 1], a);
      const n = this.n.subVectors(p, a);
      const t = clamp(n.dot(ab) / ab.lengthSq(), 0, 1);
      n.addScaledVector(ab, -t);
      const i = Math.min(2, Math.floor(3 * t)), f = 3 * t - i;
      const r = this.radii[s];
      // Tight cloth already lies inside a conservative capsule. Secondary motion must not
      // push it farther in or inflate the fitted shape out to the full leg envelope.
      const offset = this.offset.subVectors(target, a);
      const clearance = offset.addScaledVector(ab, -clamp(offset.dot(ab) / ab.lengthSq(), 0, 1)).length();
      const min = Math.min(clearance, r[3 * k + i] * (1 - f) + r[3 * k + i + 1] * f + 0.003);
      const d = n.length();
      if (d < min && d > 1e-8) p.addScaledVector(n, (min - d) / d);
    }
  }

  step(input, reset = false) {
    const { p, target, delta, velocity } = this;
    for (let i = 0; i < 6; i++) this.joints[i].fromArray(input, this.output.length + i * 3);
    for (let i = 0; i < count; i++) {
      target[i].fromArray(input, this.at[i] * 3);
      if (reset || i < columns) {
        p[i].copy(target[i]);
        velocity[i].set(0, 0, 0);
      }
    }
    // Two damped spring updates per frame. Couple displacements instead of
    // absolute positions so the underlying panel keeps its changing silhouette.
    for (let sub = 0; sub < 2; sub++) {
      for (let i = 0; i < count; i++) delta[i].subVectors(p[i], target[i]);
      for (let i = columns; i < count; i++) {
        const c = i % columns;
        const v = velocity[i].multiplyScalar(0.58).addScaledVector(delta[i], -0.47);
        v.addScaledVector(delta[c ? i - 1 : i + columns - 1], 0.04);
        v.addScaledVector(delta[c < columns - 1 ? i + 1 : i - columns + 1], 0.04);
        v.addScaledVector(delta[i - columns], 0.04);
        this.ap.copy(p[i]);
        p[i].add(v);
        p[i].sub(target[i]).clampLength(0, 0.018).add(target[i]);
        this.project(p[i], target[i]);
        v.subVectors(p[i], this.ap);
      }
    }
    for (let i = 0; i < count; i++) delta[i].subVectors(p[i], target[i]);
    return delta;
  }

  transfer(input) {
    const { output, delta, weights, map } = this;
    for (let i = 0; i < output.length; i += 3) {
      const v = this.ap.fromArray(input, i);
      const j = (i / 3) * 4;
      for (let k = j; k < j + 4; k++) v.addScaledVector(delta[map[k]], weights[k]);
      v.toArray(output, i);
    }
    return output;
  }
}
