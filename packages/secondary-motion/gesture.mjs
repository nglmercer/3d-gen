// Avatar Lab and the headless contact probes drive exactly the same VRM 1.0
// normalized skeleton. Pose in metres in the humanoid root's local space.
import { Quaternion, Vector3 } from 'three';

export const motionPeriods = { walk: 1, run: 2 / 3, extreme: 4 };
const rigs = new WeakMap();
const TAU = Math.PI * 2;
const down = new Vector3(0, -1, 0);
const xAxis = new Vector3(1, 0, 0);
const zAxis = new Vector3(0, 0, 1);
const align = offset => new Quaternion().setFromUnitVectors(offset.clone().normalize(), down);
const angle = x => Math.acos(Math.max(-1, Math.min(1, x)));
const smooth = u => u * u * (3 - 2 * u);

function setup(bone) {
  const hips = bone('hips');
  const legs = ['left', 'right'].map((side, index) => {
    const upper = bone(side + 'UpperLeg'), lower = bone(side + 'LowerLeg'), foot = bone(side + 'Foot');
    const a = lower.position.length(), b = foot.position.length();
    return {
      sign: index ? -1 : 1, arm: bone(side + 'UpperArm'), forearm: bone(side + 'LowerArm'),
      upper, lower, foot, a, b, thigh: align(lower.position), shin: align(foot.position),
      neutral: upper.position.clone().add(lower.position).add(foot.position),
      fromHip: new Vector3(), q: new Quaternion(), thighWorld: new Quaternion(), shinWorld: new Quaternion(),
    };
  });
  const length = Math.min(...legs.map(l => l.a + l.b));
  return { hips, origin: hips.position.clone(), legs, length };
}

// Two-link IK with a forward knee. Support travels backwards at a constant
// speed, like a treadmill. The ankle stays at its own bind height on stance.
function plant(rig, leg, weight, forward, lift, toeDown) {
  const { a, b, upper, lower, foot, neutral, fromHip, q, thighWorld, shinWorld } = leg;
  if (a < 1e-5 || b < 1e-5) return;
  const { hips, origin } = rig;
  fromHip.copy(upper.position).applyQuaternion(hips.quaternion).add(hips.position).sub(origin).negate().add(neutral);
  // Bring wide T-pose feet under their hip sockets during locomotion.
  fromHip.x += weight * .66 * (upper.position.x - neutral.x);
  fromHip.z += forward * (a + b);
  fromHip.y += lift * (a + b);
  const distance = Math.max(1e-5, fromHip.length());
  const bend = Math.atan2(-fromHip.z, Math.hypot(fromHip.x, fromHip.y));
  const thighPitch = bend - angle((a * a + distance * distance - b * b) / (2 * a * distance));
  const shinPitch = bend + angle((b * b + distance * distance - a * a) / (2 * b * distance));
  const roll = Math.atan2(fromHip.x, -fromHip.y);
  thighWorld.setFromAxisAngle(zAxis, roll).multiply(q.setFromAxisAngle(xAxis, thighPitch)).multiply(leg.thigh);
  shinWorld.setFromAxisAngle(zAxis, roll).multiply(q.setFromAxisAngle(xAxis, shinPitch)).multiply(leg.shin);
  upper.quaternion.copy(hips.quaternion).invert().multiply(thighWorld);
  lower.quaternion.copy(thighWorld).invert().multiply(shinWorld);
  foot.quaternion.copy(shinWorld).invert().multiply(q.setFromAxisAngle(xAxis, toeDown));
}

function look(bone, face, x, y, z) {
  bone('neck')?.rotation.set((face?.pitch ?? x) * .32, (face?.yaw ?? y) * .32, (face?.roll ?? z) * .32, 'YXZ');
  bone('head')?.rotation.set((face?.pitch ?? x) * .68, (face?.yaw ?? y) * .68, (face?.roll ?? z) * .68, 'YXZ');
}

function gait(rig, bone, seconds, mode, face) {
  const running = mode === 'run';
  const cycle = seconds / motionPeriods[mode];
  const phase = TAU * cycle;
  const weight = smooth(Math.min(1, seconds / .3));
  const duty = running ? .35 : .58;
  const travel = running ? .59 : .64;
  const sway = Math.cos(phase - Math.PI * duty) * weight;
  const swing = Math.cos(phase) * weight;
  const bounce = Math.cos(2 * phase - TAU * duty);
  const drop = running ? .088 + .032 * bounce : .048 - .037 * bounce;
  const yaw = (running ? .14 : .086) * swing;
  const lean = (running ? .19 : .05) * weight;
  const { hips, origin, legs, length } = rig;
  hips.position.set((running ? .017 : .034) * sway, -drop * weight, 0).multiplyScalar(length).add(origin);
  hips.rotation.set(0, -yaw, .033 * sway);
  bone('spine')?.rotation.set(lean + .027 * weight * bounce, 2.15 * yaw, -.062 * sway);
  look(bone, face, -lean * .72, -yaw, .02 * sway);
  for (const leg of legs) {
    const p = (cycle + (leg.sign < 0 ? .5 : 0)) % 1;
    const u = Math.max(0, (p - duty) / (1 - duty));
    // Match stance velocity at both ends of the return arc.
    const z = travel * (.5 - p / duty + smooth(u) / duty);
    const lift = Math.sin(Math.PI * u) ** 2 * (running ? .30 : .105) * (1.34 - .68 * u);
    plant(rig, leg, weight, z * weight, lift * weight, lift * 1.54 * weight);
    // Let the elbows swing outside the hem instead of cutting across a
    // raised pleat when the forearm passes the waist.
    leg.arm?.rotation.set((running ? .27 : .115) * weight + (running ? .59 : .37) * swing * leg.sign,
      0, -leg.sign * (1.26 - (running ? .37 : .10) * weight), 'XYZ');
    leg.forearm?.rotation.set(0, -leg.sign * ((running ? 1.37 : .33) * weight - .14 * swing * leg.sign), 0);
  }
}

function challenge(rig, bone, seconds, face) {
  const t = seconds % motionPeriods.extreme;
  const pulse = (at, width) => Math.abs(t - at) < width ? Math.cos((t - at) * Math.PI / (2 * width)) ** 2 : 0;
  const squat = pulse(.65, .65), left = pulse(1.55, .58), reach = pulse(2.25, .63), right = pulse(3.2, .71);
  const lift = left + right, shift = right - left;
  const twist = .48 * shift - .52 * reach;
  const { hips, origin, length, legs } = rig;
  hips.position.set(.087 * shift, -.22 * squat - .04 * lift - .061 * reach, -.18 * squat)
    .multiplyScalar(length).add(origin);
  hips.rotation.set(0, -.18 * shift + .15 * reach, -.048 * shift);
  bone('spine')?.rotation.set(.68 * squat + .16 * lift + .28 * reach, twist, .31 * reach + .10 * shift);
  look(bone, face, -.34 * squat + .085 * lift, .45 * twist, -.18 * reach);
  for (const leg of legs) {
    const front = leg.sign > 0 ? left : right;
    plant(rig, leg, 0, .32 * front, .36 * front, .31 * front);
    const pitch = -1.08 * squat + (.69 * front - .55 * lift) - .28 * reach;
    const out = (leg.sign > 0 ? .59 : 1.74) * reach;
    leg.arm?.rotation.set(pitch, 0, -leg.sign * (1.26 - out - .37 * lift - .20 * front - .12 * squat), 'XYZ');
    leg.forearm?.rotation.set(0, -leg.sign * (.46 * squat + .82 * lift + .21 * reach), 0);
  }
}

export function poseAvatar(humanoid, seconds, stride = 0, face, mode = 'turn') {
  const bone = key => humanoid.getNormalizedBoneNode(key);
  let rig = rigs.get(humanoid);
  if (seconds > 0 && (mode === 'walk' || mode === 'run' || mode === 'extreme')) {
    if (!rig) rigs.set(humanoid, rig = setup(bone));
    if (mode === 'extreme') challenge(rig, bone, seconds, face);
    else gait(rig, bone, seconds, mode, face);
    return;
  }
  if (rig) {
    rig.hips.position.copy(rig.origin);
    for (const { lower, foot, forearm } of rig.legs) {
      lower.quaternion.identity();
      foot.quaternion.identity();
      forearm?.quaternion.identity();
    }
  }
  const t = seconds * 2.85;
  look(bone, face, .16 * Math.sin(t * 1.7), .59 * Math.sin(t), seconds ? .18 * Math.cos(t * 1.3) : 0);
  bone('hips')?.rotation.set(.08 * Math.sin(t * 1.1), .22 * Math.sin(t), .055 * Math.sin(2 * t));
  bone('spine')?.rotation.set(0, .23 * Math.sin(t * .81), .09 * Math.sin(t));
  bone('leftUpperArm')?.rotation.set(0, 0, -1.26);
  bone('rightUpperArm')?.rotation.set(0, 0, 1.26);
  bone('leftUpperLeg')?.rotation.set(-stride * Math.sin(2 * t), 0, 0);
  bone('rightUpperLeg')?.rotation.set(stride * Math.sin(2 * t), 0, 0);
}
