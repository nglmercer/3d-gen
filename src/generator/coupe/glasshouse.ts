import { type Group, SphereGeometry } from 'three';
import { glassFoot } from './body';
import { add, block, type Car, lerp, p, panel, rod, sides, steps, trim } from './geometry';
import { glassEdge, hinge, latch, rearDeck, type Surfaces } from './surface';

/** A crowned roof and bowed glass share their rail and pillar curves. */
export function glasshouse(car: Car, { deck }: Surfaces, doors: Map<number, Group>) {
  const { chassis, m, fine, z } = car;
  const along = steps(fine ? 16 : 8), across = steps(fine ? 32 : 16, -1, 1);
  const roof = (u: number, v: number) => {
    const camber = 1 - u * u;
    const arc = 4 * v * (1 - v);
    return p(
      u * (.601 + .017 * v + .018 * arc),
      1.215 + .049 * v + .043 * arc + .044 * camber,
      z(lerp(-.802, -.028, v) + lerp(-.079, .071, v) * camber),
    );
  };
  const glass = (u: number, end: number, v: number) => {
    const base = deck(glassEdge * u, glassFoot(end, u));
    const top = roof(u, end > 0 ? 1 : 0);
    return base.lerp(top, v).add(p(.076 * u, .109, end * .056).multiplyScalar(v * (1 - v)));
  };
  panel(chassis, m.body, across, along, roof, true);
  for (const end of sides) {
    const screen = (u: number, v: number) => glass(u, end, v);
    panel(chassis, m.glass, across, along, screen, end < 0);
    for (const v of [0, 1]) {
      const border = v ? across.map(u => screen(.973 * u, v).add(p(0, -.009, 0))) : across.map(u => screen(u, v));
      trim(chassis, m.gloss, border, v ? .012 : .013);
    }
    if (fine && end > 0) for (const s of sides) {
      const origin = s * .47;
      const blade = steps(10, origin - .41, origin + .33).map(u => screen(u, .043 + .03 * (u - origin)).add(p(0, .009, 0)));
      trim(chassis, m.carbon, blade, .007);
      rod(chassis, m.carbon, screen(origin + .28, .005), blade[5], .008);
    }
  }
  panel(chassis, m.carbon, across, [0, 1], (u, v) =>
    glass(u, 1, 0).lerp(p(u * .675, .731, z(.563)), v));

  for (const s of sides) {
    const door = doors.get(s)!;
    const sideWindow = (q: number, t: number, v: number) => {
      const base = deck(s * glassEdge, q);
      return base.lerp(roof(s, t), v).add(p(.076 * s, .109, lerp(-.056, .056, t)).multiplyScalar(v * (1 - v)));
    };
    const segments = [
      [rearDeck, 0], [-1.173, .099], [latch - .05, .221], [latch, .284], [hinge, 1],
    ];
    for (let i = 0; i < segments.length - 1; i++) {
      const [q1, t1] = segments[i], [q2, t2] = segments[i + 1];
      const shape = (u: number, v: number) => sideWindow(lerp(q1, q2, u), lerp(t1, t2, u), v);
      const parent = i === 3 ? door : chassis;
      const material = [m.body, m.glass, m.gloss, m.glass][i];
      panel(parent, material, along, along, shape, s > 0);
      if (i === 0 || i === 2) continue;
      trim(parent, m.gloss, along.map(u => shape(u, 0)), .013);
      trim(parent, m.steel, along.map(u => shape(u, 0).add(p(s * .012, 0, 0))), .0045);
      trim(parent, m.gloss, along.map(v => shape(0, v)), .017);
    }
    for (const end of sides) {
      const pillar = along.map(v => glass(s, end, v));
      trim(chassis, m.body, pillar, end > 0 ? .032 : .026, 10);
      trim(chassis, m.gloss, along.map(v => glass(.946 * s, end, .981 * v)), .012);
      for (const pt of [pillar[0], pillar.at(-1)!]) {
        add(chassis, m.body, new SphereGeometry(.032, fine ? 14 : 8, fine ? 10 : 6), pt);
      }
    }
    trim(chassis, m.body, along.map(t => roof(s, t)), .032, 10);
    trim(chassis, m.gloss, along.map(t => roof(s, t).add(p(s * .005, -.033, 0))), .012);

    // Mirror base, aerodynamic casing, reflective backing and strip indicator move with the door.
    const mirror = (u: number, t: number) => {
      const a = Math.cos(u), b = Math.sin(u);
      const radius = .034 + .966 * Math.cos(t * Math.PI / 2);
      return p(s * (1 + .127 * radius * a), .915 + radius * (.052 * b + .011 * a),
        z(.436) + .127 * Math.sin(t * Math.PI / 2) - .017 * a * radius);
    };
    rod(door, m.gloss, deck(s * .886, .48), p(s * .97, .91, z(.499)), .024, 10, .032);
    const circle = steps(fine ? 24 : 14, 0, Math.PI * 2);
    panel(door, m.body, circle, steps(7), mirror, s < 0);
    add(door, m.body, new SphereGeometry(.0046, 8, 4), p(s, .915, z(.436) + .124));
    panel(door, m.silver, circle, [.001, 1], (u, t) =>
      p(s, .915, z(.436)).lerp(mirror(u, 0), t), s < 0);
    trim(door, m.gloss, circle.map(u => mirror(u, 0)), .009);
    trim(door, m.indicator(s), along.map(t => mirror(0, .11 + .72 * t)), .005);
  }
  rod(chassis, m.carbon, glass(0, 1, .94), p(0, 1.177, z(.046)), .012);
  block(chassis, m.gloss, p(0, 1.159, z(.046)), .272, .084, .039, .018);
  block(chassis, m.steel, p(0, 1.159, z(.026)), .251, .065, .004, .002);
}
