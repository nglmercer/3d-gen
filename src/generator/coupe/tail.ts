import { block, type Car, group, lerp, p, panel, rod, sideName, sides, steps, trim } from './geometry';
import { sections, type Surfaces, tail } from './surface';

export function tailDetails(car: Car, { fascia, deck, side }: Surfaces) {
  const { root, chassis, m, fine, z } = car;
  const across = steps(fine ? 48 : 24, -1, 1);
  const up = steps(fine ? 8 : 4);
  const ribbon = (u: number, v: number, offset = 0) => {
    const widen = Math.abs(u) ** 4;
    const t = lerp(.668 - .081 * widen, .864 + .031 * widen, v);
    return fascia(.973 * u, -1, t).add(p(0, 0, -.011 - offset));
  };
  panel(chassis, m.gloss, across, up, ribbon, true);
  trim(chassis, m.lens, across.map(u => ribbon(u, .704)), .023);
  trim(chassis, m.brake, across.map(u => ribbon(u, .704, .023)), .01);
  const valance = (u: number, v: number) =>
    fascia(u * (.985 - .116 * v), -1, v * (.262 + .109 * u * u)).add(p(0, 0, -.019));
  panel(chassis, m.carbon, across, up, valance, true);
  trim(chassis, m.gloss, across.map(u => valance(u, 1)), .016);
  const spoiler = (u: number, t: number) => {
    const pt = deck(.9 * u, tail + .031);
    pt.y += .003 + .043 * t - .017 * u * u;
    pt.z += .089 - .092 * t;
    return pt;
  };
  panel(chassis, m.body, across, up, spoiler, true);
  panel(chassis, m.gloss, across, [0, 1], (u, v) => spoiler(u, 1).lerp(deck(.9 * u, tail), v));
  panel(chassis, m.body, across, [0, 1], (u, v) => spoiler(u, 0).lerp(deck(.9 * u, tail + .15), v));
  trim(chassis, m.body, across.map(u => spoiler(u, 1)), .012);
  trim(chassis, m.brake, sections(-.252, .252, 12, fine).map(u => spoiler(u, .665).add(p(0, 0, -.046))), .007);
  for (const s of sides) {
    const strip = steps(fine ? 20 : 10, .405, .988);
    trim(chassis, m.lens, strip.map(u => ribbon(s * u, .263)), .022);
    trim(chassis, m.brake, strip.map(u => ribbon(s * u, .263, .019)), .009);
    trim(chassis, m.reverse, up.map(t => ribbon(s * (.281 + .109 * t), .263, .008)), .009);
    trim(chassis, m.indicator(s), up.map(t => ribbon(s * .979, .22 + .43 * t, .031)), .009);
    if (fine) {
      for (const u of steps(10, .48, .92)) {
        rod(chassis, m.lens, ribbon(s * u, .22, .013), ribbon(s * (u + .036), .65, .013), .01, 6);
      }
      trim(chassis, m.lens, [ribbon(s * .973, .7, .02), ...up.map(t => side(s, tail + .224 * t, .846).add(p(.003 * s, 0, 0)))], .012);
    }
    // The origin is the gas outlet, facing rearwards. The rim and inner pipe are concentric.
    const origin = p(s * .55, .249, z(tail) + .011);
    const tip = group(root, 'Exhaust ' + sideName(s), origin, 'exhaust');
    tip.userData.ara_side = sideName(s);
    const angles = steps(fine ? 32 : 16, 0, Math.PI * 2);
    const pipe = (a: number, r: number, depth = 0) => p(.101 * r * Math.cos(a), .064 * r * Math.sin(a), depth);
    panel(tip, m.steel, angles, [0, .159], (a, d) => pipe(a, 1, d));
    panel(tip, m.silver, angles, [.864, 1], (a, r) => pipe(a, r));
    panel(tip, m.black, angles, [0, .037], (a, d) => pipe(a, .864, d), true);
    panel(tip, m.black, angles, [.001, .864], (a, r) => pipe(a, r, .037));
    for (const x of [.074, .213, .351]) {
      block(chassis, m.carbon, p(s * x, .182, z(tail) + .124), .019, .124, .314, .008).rotation.x = .135;
    }
  }
  block(chassis, m.carbon, p(0, .444, z(tail) - .009), .448, .138, .027, .013);
  block(chassis, m.steel, p(0, .444, z(tail) - .024), .402, .105, .006);
  for (const s of sides) rod(chassis, m.gloss, p(s * .182, .445, z(tail) - .024), p(s * .182, .445, z(tail) - .031), .007);
  // Raised GT monogram, laid out for an observer behind the car.
  const letter = (x: number, y: number, w: number, h: number) =>
    block(chassis, m.gloss, p(-x, .444 + y, z(tail) - .029), w, h, .004);
  letter(-.068, 0, .01, .062);
  letter(-.041, .028, .064, .009);
  letter(-.041, -.028, .064, .009);
  letter(-.014, -.013, .01, .027);
  letter(-.025, 0, .032, .009);
  letter(.041, .028, .064, .009);
  letter(.041, 0, .01, .062);
}
