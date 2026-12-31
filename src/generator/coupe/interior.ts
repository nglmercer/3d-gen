import { TorusGeometry } from 'three';
import { add, block, type Car, group, p, panel, profile, rod, sides, steps, trim } from './geometry';

// On Ara's default sports-car rider, the low foot is .271 m below the hip
// and the crown .808 m above it. Keep the shoe soles above the .113 m floor.
const track = .36, hipHeight = .455, seatZ = -.24;

/** Fitting points identify seated hips, independently of the thickness of the cushions. */
function seats({ root, chassis, m, fine, z }: Car) {
  for (const s of sides) {
    const driver = s > 0;
    group(root, driver ? 'Driver' : 'Passenger', p(s * track, hipHeight, seatZ), driver ? 'seat_driver' : 'seat_passenger');
    const base = group(chassis, 'Seat base', p(s * track, hipHeight - .092, seatZ));
    block(base, m.suede, p(0, -.152, .071), .347, .186, .435, .041);
    block(base, m.carbon, p(.174 * s, -.145, .071), .039, .124, .395, .019);
    block(base, m.steel, p(.195 * s, -.146, .115), .012, .023, .095, .005);
    rod(base, m.gunmetal, p(.185 * s, -.145, -.027), p(.202 * s, -.145, -.027), .028, 14);
    block(chassis, m.rubber, p(s * .38, .114, .449), .497, .008, .541, .003);
    block(base, m.leather, p(0, 0, .112), .46, .103, .52, .048);
    for (const edge of sides) {
      for (const y of [-.062, -.231]) block(base, m.carbon, p(.162 * edge, y, .086), .048, .042, .514, .011);
      block(base, m.leather, p(.186 * edge, .04, .116), .102, .103, .469, .049);
    }
    const back = group(base, 'Seat back', p(0, .014, -.151));
    back.rotation.x = -.252;
    block(back, m.carbon, p(0, .297, -.041), .45, .571, .091, .044);
    block(back, m.leather, p(0, .289, 0), .404, .584, .095, .044);
    const padding = profile([[0, .046], [.07, .074], [.16, .078], [.33, .055], [.52, .073], [.565, .048]]);
    const width = profile([[0, .156], [.14, .152], [.31, .134], [.454, .156], [.565, .1]]);
    const insert = (u: number, y: number) => p(u * width(y), y, padding(y) + .019 * (1 - u * u));
    const levels = steps(fine ? 18 : 9, 0, .565);
    panel(back, m.leather, steps(fine ? 10 : 6, -1, 1), levels, insert);
    for (const edge of sides) {
      const bolster = group(back, 'Bolster', p(.175 * edge, .27, .073));
      bolster.rotation.z = edge * .04;
      block(bolster, m.leather, p(), .11, .465, .137, .054);
      rod(back, m.steel, p(.062 * edge, .56, 0), p(.062 * edge, .651, 0), .009);
      if (fine) {
        trim(back, m.thread, levels.map(y => insert(.76 * edge, y)), .0018, 4);
        trim(base, m.thread, [p(.127 * edge, .052, -.042), p(.127 * edge, .052, .328)], .0016, 4);
      }
    }
    block(back, m.leather, p(0, .691, .018), .282, .197, .119, .052);
    block(back, m.leather, p(0, .691, .064), .23, .161, .046, .022);
    if (fine) {
      for (let i = 1; i < 8; i++) {
        trim(back, m.suede, steps(8, -.76, .76).map(u => insert(u, i * .062 + .038)), .0025, 4);
        if (i < 6) rod(base, m.suede, p(-.1, .051, i * .053), p(.1, .051, i * .053), .0024, 5);
      }
      block(chassis, m.black, p(s * .61, .723, z(-.69)), .044, .695, .016).rotation.x = -.095;
      block(chassis, m.steel, p(s * .61, 1.041, z(-.719)), .062, .047, .023, .008);
      block(base, m.carbon, p(-s * .252, .093, .014), .027, .111, .059, .009);
      block(base, m.caliper, p(-s * .252, .152, .014), .021, .014, .047);
    }
  }
}

function steering({ root, chassis, m, fine }: Car) {
  const hub = p(track, .874, .187);
  const rim = group(root, 'Steering wheel', hub, 'steering');
  rim.rotation.x = 28 * Math.PI / 180;
  rod(chassis, m.carbon, hub, p(track, .712, .492), .039, 14, .054);
  add(rim, m.suede, new TorusGeometry(.17, .016, fine ? 10 : 6, fine ? 48 : 24));
  rod(rim, m.gloss, p(0, 0, -.022), p(0, 0, .024), .061, 24);
  rod(rim, m.silver, p(0, 0, -.025), p(0, 0, -.023), .021, 16);
  for (const s of sides) {
    block(rim, m.carbon, p(s * .1, -.009, 0), .14, .043, .027, .012).rotation.z = -.114 * s;
    rod(rim, m.steel, p(.035 * s, -.033, 0), p(.015 * s, -.17, 0), .011);
    if (fine) {
      block(rim, m.steel, p(s * .105, .013, .041), .034, .109, .011, .005);
      for (let i = 0; i < 3; i++) block(rim, m.steel, p(s * (.077 + .016 * i), -.008, -.014), .01, .018, .004);
    }
  }
  block(rim, m.thread, p(0, .17, 0), .014, .033, .033, .006);
}

export function interior(car: Car) {
  const { chassis, m, fine, z } = car;
  seats(car);
  steering(car);
  block(chassis, m.suede, p(0, .401, z(.808)), 1.57, .614, .109, .048);
  block(chassis, m.suede, p(0, .648, z(.614)), 1.44, .194, .398, .089);
  block(chassis, m.leather, p(0, .653, z(.433)), 1.343, .097, .065, .029);
  block(chassis, m.steel, p(0, .608, z(.413)), 1.321, .009, .019);
  block(chassis, m.suede, p(track, .769, z(.436)), .394, .21, .159, .064);
  block(chassis, m.gloss, p(track, .794, z(.36)), .336, .13, .041, .02);
  for (const s of sides) {
    const x = track + .073 * s;
    const at = (theta: number, r: number) => p(x + r * Math.sin(theta), .794 + r * Math.cos(theta), z(.36) - .024);
    trim(chassis, m.screen, steps(fine ? 28 : 12, -2.3, 2.3).map(t => at(t, .049)), .003);
    rod(chassis, m.caliper, at(0, 0), at(s - .74, .04), .0024);
    if (fine) {
      for (const t of steps(10, -2.3, 2.3)) rod(chassis, m.steel, at(t, .039), at(t, .045), .0018, 4);
      block(chassis, m.gunmetal, p(s * .611, .667, z(.409)), .103, .063, .045, .022);
      block(chassis, m.black, p(s * .611, .667, z(.384)), .089, .047, .01);
      for (const v of [-.012, 0, .012]) block(chassis, m.steel, p(s * .611, .667 + v, z(.378)), .087, .003, .015);
    }
  }
  const console = group(chassis, 'Instruments', p(0, .648, z(.365)));
  console.rotation.x = .23;
  block(console, m.carbon, p(0, 0, .077), .294, .235, .154, .024);
  block(console, m.gloss, p(0, .02, 0), .257, .154, .024, .011);
  if (fine) {
    for (let i = 0; i < 4; i++) {
      block(console, m.screen, p(.054 + .009 * i, .065 - .024 * i, -.013), .093 - i * .018, .004, .002);
      block(console, m.steel, p(-.04 - i * .016, 0, -.013), .01, .02 + i * .018, .002);
    }
    for (const s of [-1, 0, 1]) rod(console, m.steel, p(s * .075, -.086, 0), p(s * .075, -.086, -.029), .022, 16);
  }
  block(chassis, m.suede, p(0, .268, -.059), .18, .304, 1.132, .044);
  block(chassis, m.leather, p(0, .411, -.232), .171, .093, .441, .044);
  block(chassis, m.gunmetal, p(0, .408, .195), .158, .041, .337, .02);
  rod(chassis, m.gloss, p(0, .402, .19), p(0, .503, .163), .018);
  block(chassis, m.leather, p(0, .509, .162), .062, .052, .089, .025);
  for (const s of sides) {
    const x = track + s * .152;
    const pedal = group(chassis, 'Pedal', p(x, s > 0 ? .167 : .232, .61));
    pedal.rotation.x = .61;
    rod(chassis, m.carbon, pedal.position, p(x, .277, z(.808)), .012);
    block(pedal, m.steel, p(), .082, .122, .023, .009);
    if (fine) for (const y of [-.032, 0, .032]) block(pedal, m.rubber, p(0, y, -.012), .061, .009, .005);
  }
}
