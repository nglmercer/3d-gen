// Offline hinge solver. Angular displacement and speed are in radians and radians/s.
// Inputs are uniformly spaced accelerations at a moving attachment. Cycle through
// enough warm-up periods that playback starts at the same state on every loop.
export function stepSpring(angle, speed, dt, drive, { frequency, damping, lower, upper }) {
  speed += dt * (drive - frequency * frequency * angle - 2 * damping * frequency * speed);
  const next = angle + dt * speed;
  angle = Math.max(lower, Math.min(upper, next));
  return [angle, next === angle ? speed : 0];
}

export function response(load, dt, { frequency, damping, lower, upper }) {
  if (
    !(
      dt > 0 &&
      frequency > 0 &&
      damping > 0 &&
      lower <= 0 &&
      upper > 0 &&
      load.length >= 2 &&
      load.every(Number.isFinite)
    )
  )
    throw Error('Invalid spring');
  let angle = 0,
    speed = 0;
  const settings = { frequency, damping, lower, upper };
  const result = [],
    sub = Math.max(1, Math.ceil((dt * frequency) / 0.14)),
    h = dt / sub;
  for (let pass = 0; pass < Math.ceil(11 / (damping * frequency * dt * load.length)) + 1; pass++) {
    if (pass) result.length = 0;
    for (let i = 0; i < load.length; i++) {
      result.push(angle);
      const a = load[i],
        b = load[(i + 1) % load.length];
      for (let j = 0; j < sub; j++) {
        const drive = a + ((b - a) * (j + 0.5)) / sub;
        [angle, speed] = stepSpring(angle, speed, h, drive, settings);
      }
    }
  }
  result.push(result[0]);
  return result;
}

// Wind pressure is only an external stimulus for the additional demonstration.
// Original takes derive their excitation from the actual bone transforms.
export function gust(t) {
  const puff = (from, to) => (t <= from || t >= to ? 0 : Math.sin((Math.PI * (t - from)) / (to - from)) ** 2);
  return puff(0.23, 1.63) + 0.78 * puff(1.65, 2.56) + 0.48 * puff(2.49, 3.43);
}

export function solveHinge(group, path, dt, breeze) {
  const metal = group.name.startsWith('Gem'),
    cloth = group.name.startsWith('Cloth');
  const ribbon = group.name.startsWith('ClothBow');
  const length = group.length;
  const frequency = metal ? Math.sqrt(9.81 / length + 48) : cloth ? (ribbon ? 19 : 17) : 21;
  const damping = metal ? 0.48 : cloth ? 0.65 : 0.56;
  const lower = group.minAngle ?? (cloth ? -0.12 : -0.85) * group.maxAngle,
    upper = group.maxAngle;
  const load = path.map(({ tip, tangent, gravity }, i) => {
    const prev = path[(i + path.length - 1) % path.length],
      next = path[(i + 1) % path.length];
    // Tangential component of the support acceleration at the free end,
    // including the parent's translational and angular acceleration.
    const acc = prev.tip
      .clone()
      .add(next.tip)
      .addScaledVector(tip, -2)
      .multiplyScalar(1 / (dt * dt));
    const inertia = -acc.dot(tangent) * (metal ? 0.78 : cloth ? 0.38 : 0.55);
    const weight = (metal ? 0.9 : cloth ? 0.1 : 0.24) * gravity;
    const wind = gust(i * dt) * (metal ? 2.2 : cloth ? 5.2 : 4.4);
    const incidence = cloth
      ? 0.78 - 0.22 * tangent.z
      : metal
        ? 0.76 - 0.13 * tangent.x
        : 0.43 - 0.55 * tangent.x - 0.29 * tangent.z;
    const pressure = breeze ? wind * incidence : 0;
    // Soft saturation before the hard stops prevents chatter at the limit.
    const raw = (inertia + weight + pressure) / length;
    const limit = frequency * frequency * (raw >= 0 ? upper : -lower);
    return limit > 1e-8 ? limit * Math.tanh(raw / limit) : 0;
  });
  return response(load, dt, { frequency, damping, lower, upper });
}
