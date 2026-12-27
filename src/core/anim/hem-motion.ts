import { HEM_RIBS as N, type HemRig } from '../garments/hem-rig';
import { clamp, smoothstep, type Vec3 } from '../math';
import type { RigBone } from '../rig/rig';
import type { Clip, Sample } from './clips/types';
import { qaxis, qconj, qmul, qrot, type Q } from './quat';

const ring = Array.from({ length: N }, (_, i) => {
  const a = i * (2 * Math.PI / N);
  return { x: Math.sin(a), z: Math.cos(a), prev: (i + N - 1) % N, next: (i + 1) % N };
});

/** Project the shortest rotation from the resting thigh onto the forward and
 * side swing axes. Two independent atan2s flip by π when a kick passes level. */
function swing(a: Vec3, b: Vec3) {
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  const length = Math.hypot(x, y, z);
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const scale = length > 1e-12 ? Math.atan2(length, dot) / length : 0;
  return { front: -x * scale, side: z * scale };
}

/**
 * A low resolution support envelope, not a collision solver. Each sector is pushed out by
 * the higher of the two thighs. Neighbours can raise a low sector but never pull it through
 * a moving leg. A damped return keeps the cloth moving briefly after the leg recedes.
 * Everything is baked as regular local rotations, with no player, GPU or format dependency.
 */
export class HemMotion {
  private readonly legs: Vec3[];
  private clip?: Clip;
  private readonly history = new Map<number, number[]>();

  constructor(private readonly hem: HemRig, bones: RigBone[], private readonly rest: Q[]) {
    this.legs = hem.thighs.map((j, i) => {
      const head = bones[j].head;
      const knee = bones.find(b => b.name === (i ? 'RightLeg' : 'LeftLeg'))?.head ?? bones[j].tail;
      return [knee[0] - head[0], knee[1] - head[1], knee[2] - head[2]];
    });
  }

  private support(rot: Q[]) {
    const pelvis = this.rest[this.hem.pelvis];
    const legs = this.hem.thighs.map((j, i) => {
      const leg = this.legs[i];
      const p = qrot(qmul(qmul(pelvis, rot[j]), qconj(this.rest[j])), leg);
      return swing(leg, p);
    });
    let angles = ring.map(({ x, z }) => {
      const weight = 0.27 * clamp(1.4 * x, -1, 1);
      const left = (z * legs[0].front + x * legs[0].side - 0.021) * (0.73 + weight);
      const right = (z * legs[1].front + x * legs[1].side - 0.021) * (0.73 - weight);
      return Math.min(1.18, Math.max(0, left, right) * (z >= 0 ? 1.03 : 0.67));
    });
    for (let pass = 0; pass < 2; pass++) {
      angles = ring.map(({ prev, next }, i) =>
        Math.max(angles[i], 0.35 * angles[i] + 0.325 * (angles[prev] + angles[next])));
    }
    return angles;
  }

  /** Keep free hands outside the skirt while passing the hips. Test the knuckles and
   * fingertips in the moving pelvis frame so character yaw and root motion do not matter.
   * Rotate at the shoulder: this preserves forearm length, wrist pose and all finger curls. */
  clearHands(rot: Q[], pos: Vec3[], world: Q[], bones: RigBone[], stride: boolean, ik?: Sample['ik']) {
    const { pelvis, radius } = this.hem;
    if (!(radius > 0)) return;
    const local = qmul(this.rest[pelvis], qconj(world[pelvis]));
    const point = (i: number): Vec3 => qrot(local, [pos[i][0] - pos[pelvis][0], pos[i][1] - pos[pelvis][1], pos[i][2] - pos[pelvis][2]]);
    for (const side of ['Left', 'Right'] as const) {
      // A wave targets just one hand. Keep its entire IK chain intact.
      if (ik?.[side]) continue;
      const arm = bones.findIndex(b => b.name === side + 'Arm');
      const palm = bones.findIndex(b => b.name === side + 'Hand');
      if (arm < 0 || palm < 0) continue;
      const sign = side === 'Left' ? 1 : -1;
      const shoulder = point(arm);
      const wrist = point(palm);
      const reach = shoulder[1] - wrist[1];
      if (reach < 0.5 * radius) continue;
      const z = clamp(wrist[2] / radius, -1, 1);
      const axis = qrot(qconj(local), [-0.8 * z, 0, sign]);
      let angle = 0;
      // With an articulated puff sleeve, the lowered elbow can touch the
      // overskirt even when all fingers are already outside its footprint.
      if (!stride && bones.some(b => b.name === side + 'Sleeve')) {
        const elbow = bones.findIndex(b => b.name === side + 'ForeArm');
        if (elbow >= 0) {
          const [x, y, depth] = point(elbow);
          const r = Math.hypot(Math.max(0, x * sign), depth);
          const lack = (0.84 * radius - r) * smoothstep(0.93, 0.62, y / radius);
          angle = Math.max(angle, Math.atan2(lack, Math.max(radius, shoulder[1] - y)));
        }
      }
      for (let j = 0; j < bones.length; j++) {
        if (!bones[j].name.startsWith(side + 'Hand')) continue;
        const [x, y, depth] = point(j);
        const low = smoothstep(0.80, 0.02, y / radius);
        // At rest, keep the hand close to the side. Allow extra room for the
        // advancing thigh and glove cuff while a free arm passes the moving hem.
        const clearance = radius * (j === palm ? (stride ? 1.465 : 1.17) : (stride ? 1.27 : 1.12));
        const r = Math.hypot(Math.max(0, x * sign), depth);
        const lack = (clearance - r) * low;
        const h = Math.max(radius, shoulder[1] - y);
        angle = Math.max(angle, Math.atan2(lack, h));
      }
      if (angle > 0) {
        const parent = world[bones[arm].parent];
        const out = qaxis(axis, Math.min(20.5, 1.08 * angle * 180 / Math.PI));
        rot[arm] = qmul(qconj(parent), qmul(out, world[arm]));
      }
    }
  }

  drive(clip: Clip, time: number, rot: Q[], pose: (t: number) => Q[]) {
    const { duration, loop } = clip;
    if (this.clip !== clip) {
      this.history.clear();
      this.clip = clip;
    }
    // Replay a short, fixed window on the clip clock. A jump, an export and a loop give the
    // same result without storing simulation state between frames. Cap memory for long clips.
    const steps = Math.max(1, Math.ceil(duration * 60));
    const dt = duration / steps;
    const at = (tick: number) => {
      const k = loop ? ((tick % steps) + steps) % steps : clamp(tick, 0, steps);
      const known = this.history.get(k);
      if (known) return known;
      const angles = this.support(pose(k * dt));
      if (this.history.size >= 256) this.history.clear();
      this.history.set(k, angles);
      return angles;
    };
    const goal = this.support(rot);
    let angles = goal;
    if (dt > 0 && !clip.vehicleTransition) {
      const tick = Math.floor(time / dt + 1e-9);
      angles = at(tick - 20);
      const speed = Array<number>(N).fill(0);
      const step = (target: number[], h: number) => {
        angles = ring.map(({ prev, next }, i) => {
          const a = angles[i], v = speed[i];
          const acc = 625 * (target[i] - a) - 38 * v + 40 * (angles[prev] + angles[next] - 2 * a);
          const nextAngle = a + h * (v + h * acc);
          const out = clamp(nextAngle, target[i], target[i] + 0.08);
          // Transmit part of the outward impulse; lose energy at impact.
          speed[i] = nextAngle < target[i] ? 0.3 * (out - a) / h : Math.min(0, v + h * acc);
          return out;
        });
      };
      for (let k = tick - 19; k <= tick; k++) step(at(k), dt);
      const tail = time - tick * dt;
      if (tail > 1e-8) step(goal, tail);
    }
    const { first, pelvis } = this.hem;
    const inv = qconj(this.rest[pelvis]);
    ring.forEach(({ x, z }, i) => {
      const turn = qaxis([z, 0, -x], -Math.max(goal[i], angles[i]) * (180 / Math.PI));
      rot[first + i] = qmul(qmul(inv, turn), this.rest[first + i]);
    });
  }
}
