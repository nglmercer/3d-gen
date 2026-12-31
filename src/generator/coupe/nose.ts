import { type Car, lerp, p, panel, sides, steps, trim } from './geometry';
import { nose, sections, type Surfaces } from './surface';

/** Bowed intake mesh. Cells follow the same trapezoid as the grille frame. */
function intake({ chassis, fine, m }: Car, { fascia }: Surfaces) {
  const grille = (u: number, v: number, offset = 0) => {
    const span = .584 - .125 * v - .035 * Math.max(0, 1 - 8 * v) - .045 * Math.max(0, v * 7 - 6);
    const h = lerp(.113 - .018 * u * u, .754 - .102 * u * u, v);
    const pt = fascia(u * span, 1, h);
    pt.z += .009 + offset;
    return pt;
  };
  const across = steps(fine ? 28 : 14, -1, 1), up = steps(fine ? 16 : 8);
  panel(chassis, m.black, across, up, grille);
  for (const v of [0, 1]) trim(chassis, m.carbon, across.map(u => grille(u, v, .007)), .013);
  for (const s of sides) trim(chassis, m.carbon, up.map(v => grille(s, v, .007)), .013);
  if (fine) {
    const perimeter = steps(6, 0, 2 * Math.PI);
    for (let i = -12; i <= 12; i++) for (let j = 0; j < 5 - (i & 1); j++) {
      const x = i * .076, y = .111 + .193 * j + .0965 * (i & 1);
      panel(chassis, m.gunmetal, perimeter, [.84, 1], (a, r) =>
        grille(x + r * .0505 * Math.cos(a), y + r * .111 * Math.sin(a), .004), true);
    }
  }
  for (const t of [.34, .64]) trim(chassis, m.carbon, across.map(u => grille(u, t, .012)), .007);
}

export function noseDetails(car: Car, surfaces: Surfaces) {
  const { chassis, m, fine } = car;
  const { deck, side, fascia } = surfaces;
  intake(car, surfaces);
  const across = steps(fine ? 32 : 16), up = steps(fine ? 8 : 4);

  for (const s of sides) {
    // A swept back projector housing, with a separate daylight blade and a turn signal.
    const lamp = (u: number, t: number, h = 0) => {
      const q = nose - .027 - u * u * .192 - (.04 + .167 * Math.sin(u * Math.PI)) * t;
      const x = .467 + .469 * u + .029 * t;
      return deck(s * x, q).add(p(0, .009 + h, .005));
    };
    panel(chassis, m.gloss, across, up, lamp, s < 0);
    for (const t of [0, 1]) trim(chassis, m.carbon, across.map(u => lamp(u, t)), .006);
    trim(chassis, m.head, across.map(u => lamp(.024 + .938 * u, .154, .007)), .011);
    trim(chassis, m.head, up.map(t => lamp(.952, .16 + .633 * t, .007)), .008);
    trim(chassis, m.indicator(s), up.map(t => lamp(.962 - .389 * t, .873, .006)), .006);
    for (let i = 0; i < 3; i++) {
      const mid = .253 + i * .194;
      const arc = steps(fine ? 18 : 10, 0, Math.PI * 2);
      const lens = (angle: number, r: number) =>
        lamp(mid + .078 * r * Math.cos(angle), .552 + .163 * r * Math.sin(angle), .006 + .011 * (1 - r));
      panel(chassis, m.steel, arc, [.01, .8, 1], lens, s > 0);
      trim(chassis, m.head, arc.map(a => lens(a, .89)), .005, 5);
    }
    // Bonnet shut line and hot-air extraction louvres.
    const seam = across.map(t => deck(s * (.592 - .181 * t), .827 + 1.348 * t));
    trim(chassis, m.black, seam, .0028);
    const vent = (u: number, t: number, h = 0) =>
      deck(s * (.256 + .137 * t - .039 * u), 1.025 + (.378 - .071 * t) * u).add(p(0, .007 + h, 0));
    panel(chassis, m.black, up, up, vent, s < 0);
    for (let i = 1; i < (fine ? 8 : 5); i++) {
      const u = i / (fine ? 8 : 5);
      trim(chassis, m.gunmetal, up.map(t => vent(u, t, .004)), .006, 5);
    }

    const scoop = (u: number, v: number, depth = 0) => {
      const x = lerp(.632 - .08 * v, .972 - .044 * v, u);
      const h = lerp(.116 - .036 * u, .688 + .02 * u, v);
      return fascia(s * x, 1, h).add(p(s * .009, 0, .014 + depth));
    };
    panel(chassis, m.black, up, up, scoop, s < 0);
    for (const t of [0, 1]) {
      trim(chassis, m.carbon, up.map(u => scoop(u, t, .007)), .013);
      trim(chassis, m.carbon, up.map(u => scoop(t, u, .007)), .013);
    }
    for (const t of [.21, .46, .71]) {
      panel(chassis, m.carbon, up, [0, 1], (u, v) => scoop(u, t + .079 * v + .082 * u, .021 - .02 * v), s < 0);
      trim(chassis, m.gunmetal, up.map(u => scoop(u, t + .082 * u, .021)), .006);
    }
    // Slotted fender vent in the fixed panel ahead of the door.
    const gill = (u: number, v: number) =>
      side(s, .757 + .115 * u + .062 * v, .256 + .524 * v + .052 * u).add(p(.008 * s, 0, 0));
    panel(chassis, m.gloss, up, up, gill, s > 0);
    for (const u of [.35, .77]) trim(chassis, m.gunmetal, up.map(v => gill(u, v)), .009);
  }
  trim(chassis, m.black, sections(-.411, .411, 24, fine).map(u => deck(u, 2.175)), .0028);
  const blade = (u: number, t: number) => {
    const pt = fascia(u, 1, 0);
    pt.x *= 1.088;
    pt.y += -.047 + .054 * t + .025 * Math.abs(u) ** 3;
    pt.z += .025 * (1 - t) + .022;
    return pt;
  };
  const width = steps(fine ? 44 : 22, -1, 1);
  panel(chassis, m.carbon, width, [0, 1], blade);
  for (const t of [0, 1]) {
    panel(chassis, m.carbon, width, [0, 1], (u, v) => blade(u, t).lerp(fascia(u, 1, .085 * t).add(p(0, 0, -.066)), v));
  }
  trim(chassis, m.gunmetal, width.map(u => blade(u, .15)), .007);
  // Return the blade around each corner, tapering it into the open wheel arch.
  for (const s of sides) {
    const rail = (u: number, t: number) => {
      const start = blade(s, t);
      const pt = side(s, nose - .533 * u, 0);
      const join = side(s, nose, 0);
      pt.x += (start.x - join.x) * (1 - u);
      pt.y = lerp(start.y, .107 + .048 * t, u);
      pt.z += (start.z - join.z) * (1 - u);
      return pt;
    };
    panel(chassis, m.carbon, up, [0, 1], rail, s < 0);
    trim(chassis, m.gunmetal, up.map(u => rail(u, .15)), .007);
    for (const t of [0, 1]) {
      panel(chassis, m.carbon, up, [0, 1], (u, v) =>
        rail(u, t).lerp(side(s, nose - .533 * u, .037 * t).add(p(-s * .056, 0, 0)), v));
    }
    trim(chassis, m.silver, [deck(0, 2.244), deck(.048 * s, 2.204), deck(.007 * s, 2.219)], .005);
  }
}
