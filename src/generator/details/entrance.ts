import * as T from 'three';
import type { SurfaceBuilder } from '../../three/surface-builder';
import type { Finish } from '../../core/props/surfaces';

/** One street-facing bay with a 1.08 × 2.10 m door. The opening is cut through the wall. */
export function entrance(b: SurfaceBuilder) {
  const pi = Math.PI, spring = 2.22;
  const wall = new T.Shape();
  wall.moveTo(-1.35, 0); wall.lineTo(-.62, 0); wall.lineTo(-.62, spring);
  wall.absarc(0, spring, .62, pi, 0, true);
  wall.lineTo(.62, 0); wall.lineTo(1.35, 0); wall.lineTo(1.35, 3.15); wall.lineTo(-1.35, 3.15);
  b.mesh(new T.ExtrudeGeometry(wall, { depth: .34, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -.2), 'brick');
  b.box([2.74, .055, .41], [0, 3.135, -.005], 'limestone', .007);
  b.box([2.81, .105, .48], [0, 3.21, .015], 'limestone', .012);
  b.box([1.76, .12, .72], [0, .06, .2], 'limestone', .012);
  b.box([1.16, .018, .2], [0, .128, .1], 'brass', .003);

  function arch(inner: number, outer: number, from: number, to: number, z: number, depth: number, finish: Finish) {
    const arc = new T.Shape();
    arc.absarc(0, spring, outer, from, to, false);
    arc.absarc(0, spring, inner, to, from, true);
    arc.closePath();
    b.mesh(new T.ExtrudeGeometry(arc, { depth, bevelThickness: .003, bevelSize: .003, bevelSegments: 1,
      curveSegments: Math.ceil(8 * (to - from)) }).translate(0, 0, z), finish);
  }
  // Segmented voussoirs and a deeper centre keystone.
  for (let i = 0; i < 13; i++) {
    const key = i === 6;
    arch(key ? .584 : .61, key ? .872 : .812, pi * i / 13 + .008, pi * (i + 1) / 13 - .008, .11, key ? .165 : .118, 'limestone');
  }
  arch(.549, .618, 0, pi, -.06, .175, 'graphite');
  arch(.522, .547, 0, pi, .052, .035, 'brass');
  const fan = new T.Shape();
  fan.absarc(0, spring, .545, 0, pi, false);
  b.mesh(new T.ExtrudeGeometry(fan, { depth: .024, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -.01), 'glazing');
  arch(.14, .154, 0, pi, .017, .027, 'brass');
  for (let i = 1; i < 8; i++) {
    const a = i * pi / 8;
    b.box([.383, .017, .03], [.338 * Math.cos(a), spring + .338 * Math.sin(a), .031], 'brass', .002, [0, 0, a]);
  }

  b.box([1.1, 2.1, .085], [0, 1.17, -.045], 'cedar', .008);
  b.box([1.22, .082, .15], [0, spring, .026], 'graphite', .008);
  b.box([1.1, .104, .018], [0, .204, .009], 'brass', .004);
  for (const s of [-1, 1]) {
    b.box([.47, .225, .42], [s * 1.115, .1125, 0], 'limestone', .006);
    b.box([.205, 2.06, .133], [s * .71, 1.15, .148], 'limestone', .008);
    b.box([.266, .19, .23], [s * .71, .215, .141], 'limestone', .008);
    b.box([.268, .097, .206], [s * .71, 2.17, .151], 'limestone', .008);
    b.box([.075, 2.1, .18], [s * .581, 1.17, .02], 'graphite', .006);
    // Recessed panels, narrow dark rebates and raised bevels.
    for (const [y, h] of [[.652, .638], [1.646, .88]]) {
      b.box([.418, h, .015], [s * .249, y, .002], 'graphite', .006);
      b.box([.396, h - .022, .04], [s * .249, y, .021], 'cedar', .018);
      b.box([.335, h - .083, .034], [s * .249, y, .034], 'cedar', .014);
    }
    // Cylindrical lanterns on flared brackets.
    const light = (r1: number, r2: number, h: number, y: number, f: Finish) =>
      b.mesh(new T.CylinderGeometry(r1, r2, h, 12).translate(1.072 * s, y, .313), f);
    b.box([.13, .26, .04], [1.072 * s, 1.73, .155], 'graphite', .013);
    b.box([.046, .044, .19], [1.072 * s, 1.702, .24], 'brass', .008);
    light(.102, .036, .09, 1.757, 'graphite');
    light(.088, .088, .235, 1.917, 'lamp');
    light(.027, .139, .095, 2.078, 'graphite');
    light(.027, .027, .042, 2.137, 'brass');
    for (let i = 0; i < 6; i++) {
      const a = 2 * pi * i / 6;
      b.box([.013, .247, .013], [s * 1.072 + .09 * Math.cos(a), 1.917, .313 + .09 * Math.sin(a)], 'graphite');
    }
  }
  b.box([.375, .092, .023], [0, 1.077, .018], 'brass', .009);
  b.box([.32, .046, .015], [0, 1.077, .032], 'graphite', .006);
  b.box([.318, .035, .017], [0, 1.084, .04], 'brass', .006, [-.24, 0, 0]);
  b.mesh(new T.CylinderGeometry(.052, .052, .035, 24).rotateX(pi / 2).translate(.412, 1.077, .015), 'brass');
  b.mesh(new T.SphereGeometry(.044, 20, 12).translate(.412, 1.077, .064), 'brass');
}
