import { stepSpring } from '../src/resorte.mjs';

// A short, repeatable wind input over the current animation or paused frame.
// The angles in the imported tracks stay untouched. Only display transforms
// receive this extra acceleration. Stop requesting frames once the air is still.
export function windImpulse(THREE, skeleton, settings) {
  const entries = settings.map(({ name, axis, lower, upper }) => {
    const bone = skeleton.bones.find((b) => b.name === name);
    const type = name.startsWith('Gem') ? 'Gem' : name.startsWith('Hair') ? 'Hair' : 'Cloth';
    if (!bone) throw Error('Falta el hueso ' + name);
    const frequency = type === 'Gem' ? 11 : type === 'Hair' ? 20 : 16;
    const damping = type === 'Gem' ? 0.46 : type === 'Hair' ? 0.59 : 0.64;
    return {
      bone,
      type,
      axis: new THREE.Vector3(...axis),
      sample: bone.quaternion.clone(),
      settings: { frequency, damping, lower, upper },
      angle: 0,
      speed: 0,
    };
  });
  let until = 0,
    previous = 0;
  function reset() {
    until = 0;
    for (const entry of entries) entry.angle = entry.speed = 0;
  }
  function impulse(now) {
    previous = now;
    until = now + 1700;
  }
  function step(now) {
    if (now >= until) {
      reset();
      return false;
    }
    let elapsed = Math.max(0, now - previous);
    previous = now;
    while (elapsed > 0) {
      const amount = Math.min(1000 / 180, elapsed);
      const t = 1700 - (until - now) - elapsed;
      const wind = t < 340 ? Math.sin((Math.PI * Math.max(0, t)) / 340) ** 2 : 0;
      for (const e of entries) {
        const { frequency, upper } = e.settings;
        const load = 0.94 * frequency * frequency * upper * wind;
        [e.angle, e.speed] = stepSpring(e.angle, e.speed, amount * 0.001, load, e.settings);
      }
      elapsed -= amount;
    }
    return true;
  }
  function restore() {
    for (const e of entries) e.bone.quaternion.copy(e.sample);
  }
  function capture() {
    for (const e of entries) e.sample.copy(e.bone.quaternion);
  }
  function show(enabled) {
    for (const { bone, type, axis, sample, settings, angle } of entries) {
      const q = bone.quaternion;
      if (!enabled[type]) {
        q.identity();
        continue;
      }
      if (angle === 0) {
        q.copy(sample);
        continue;
      }
      const current = 2 * Math.atan2(sample.x * axis.x + sample.y * axis.y + sample.z * axis.z, sample.w);
      q.setFromAxisAngle(axis, THREE.MathUtils.clamp(current + angle, settings.lower, settings.upper));
    }
  }
  return { restore, capture, show, impulse, step, reset };
}
